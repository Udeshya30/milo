function classify(categories) {
  const scores = Object.fromEntries(categories.map(c=>[c.categoryName,c.score]));
  const pair = key => ((scores[key+'Left']||0)+(scores[key+'Right']||0))/2;
  if(pair('mouthSmile')>.35) return 'happy';
  if(scores.jawOpen>.34 && (scores.browInnerUp>.27 || pair('eyeWide')>.2)) return 'surprise';
  if(pair('mouthFrown')>.16 || (scores.browInnerUp>.45 && pair('mouthSmile')<.12 && scores.jawOpen<.16)) return 'sad';
  // Lowered brows are common during concentration. Only pokes trigger anger.
  return 'neutral';
}

const report = message=>window.ReactNativeWebView?.postMessage(message);
report('[Milo] live capabilities '+[typeof RTCPeerConnection,typeof HTMLCanvasElement.prototype.captureStream,typeof AudioContext].join(' '));
window.parts = [[],[],[],[]];
let detector,handDetector,handStatus='Loading hands';
window.personParts=[];
let resolvePeople;
const personBytes=new Promise(resolve=>{resolvePeople=resolve});
window.finishPeople=()=>resolvePeople(window.personParts.splice(0));
window.handParts=[];
let resolveHand;
const handBytes=new Promise(resolve=>{resolveHand=resolve});
window.finishHands=()=>{
  resolveHand(window.handParts.splice(0));
};
window.fallbackParts=[];
let resolveFallback;
window.finishFallback=()=>resolveFallback?.(window.fallbackParts.splice(0));
window.loadModel = async ()=>{
  const urls = [];
  function decode(index){
    const binary=atob(window.parts[index].join(''));
    window.parts[index]=[];
    const bytes=new Uint8Array(binary.length);
    for(let i=0;i<bytes.length;i++) bytes[i]=binary.charCodeAt(i);
    return bytes;
  }
  function url(index,type){
    const path=URL.createObjectURL(new Blob([decode(index)],{type}));
    urls.push(path);
    return path;
  }
  try{
    const module=url(0,'text/javascript');
    const files={wasmLoaderPath:url(1,'text/javascript'),wasmBinaryPath:url(3,'application/wasm')};
    const options={
      baseOptions:{modelAssetBuffer:decode(2),delegate:'CPU'},
      runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true
    };
    try{
      detector=await startLandmarkWorker(module,files,options);
      report('[Milo] background inference ready');
    }catch(error){
      report('[Milo] using inline inference '+error.message.slice(0,90));
      const {FaceLandmarker}=await import(module);
      detector=await FaceLandmarker.createFromOptions(files,options);
    }
    modelLine.textContent='Face model ready';
    report('[Milo] model ready');
    // Request the older landmark model only if the gesture worker fails.
    let fallbackStarted=false;
    async function startHands(chunks,trained){
      try{
        if(!chunks.length) throw Error('Missing hand model');
        handDetector=await startLandmarkWorker(module,files,{
          chunks,baseOptions:{delegate:'CPU'},runningMode:'VIDEO',numHands:2,
          minHandDetectionConfidence:.4,minHandPresenceConfidence:.4
        },true,trained,trained?fallback:undefined);
        handStatus=trained?'Gesture AI':'Landmark rules';
        fpsCount=0;
        report('[Milo] hand model ready');
        report('[Milo] '+handStatus);
      }finally{chunks.length=0}
    }
    async function fallback(){
      if(fallbackStarted) return;
      fallbackStarted=true;
      handStatus='Loading landmark rules';
      try{
        const chunks=await new Promise(resolve=>{
          const timeout=setTimeout(()=>resolve([]),18000);
          resolveFallback=parts=>{clearTimeout(timeout);resolve(parts)};
          report('model:handFallback');
        });
        await startHands(chunks,false);
      }catch(error){
        handStatus='Hands unavailable';
        report('[Milo] hand model unavailable '+error.message.slice(0,96));
      }
    }
    try{await startHands(await handBytes,true)}
    catch(error){
      report('[Milo] gesture fallback '+error.message.slice(0,96));
      await fallback();
    }
    // Keep the person network out of ordinary tracking. Only playback and
    // person-filtered alerts need it. Reuse the same model runtime URLs.
    loadPeopleOnDemand=async ()=>{
      loadPeopleOnDemand=null;
      report('model:people');
      try{
        const chunks=await personBytes;
        if(chunks.length) await startPeople(module,files,chunks);
        chunks.length=0;
      }catch{report('[Milo] body model unavailable')}
      finally{if(!handDetector?.trained) urls.forEach(path=>URL.revokeObjectURL(path))}
    };
    if(peopleRequested) loadPeopleOnDemand();

  }catch(error){
    console.error(error);
    modelLine.textContent='Motion only';
    report('[Milo] model unavailable · '+error.name);
    report('Face model unavailable. Milo can still follow movement and touch.');
  }finally{
    // Worker startup can retry after first inference. WebView disposal releases these URLs.
    if(!handDetector?.trained && !loadPeopleOnDemand && !peopleRequested) urls.forEach(path=>URL.revokeObjectURL(path));
    window.parts=[];
  }
};

const retryCamera=document.getElementById('retry');
const switchCamera=document.getElementById('switch');
const cameraLabel=document.getElementById('cameraLabel');
const rotateCamera=document.getElementById('rotate');
const turns={user:0,environment:0};
rotateCamera.onclick=()=>{turns[facing]=(turns[facing]+1)%4};
// Direct video keeps frames inside the tracker. Bind CameraX only for
// Telegram video or when WebView cannot open the device camera.
let preferNative=false, nativeHandler, recorderRequired=false;
window.recorderMode=required=>{
  recorderRequired=required;
  if(enabled && !!nativeHandler!==(preferNative || required)) window.startCamera(facing,true);
};
let facing='user', mirrored=false, currentVideo, cameraSession=0, enabled=false;
// Use one horizontal mapping for pixels, overlays and the pupil target.
const flips={user:false,environment:false};
const screenX=value=>mirrored?1-value:value;
function updateDirection(){
  mirrored=flips[facing];
  cameraLabel.textContent=(facing==='user'?'Front':'Rear')+(mirrored?' · mirrored':' · normal');
}
document.getElementById('flip').onclick=()=>{
  flips[facing]=!flips[facing];
  updateDirection();
  if(target.point && !touching && performance.now()>manualUntil) target.x=-target.x;
};
function releaseCamera(handoff=false){
  voicePresence.reset();
  if(enabled) report('[Milo] camera closed');
  if(broadcast && !handoff){window.endView();liveSignal('failed')}
  snapshotUntil=enrollUntil=0;
  cancelGreeting();
  if(alertsArmed && !handoff){
    alertsArmed=false;
    report('alerts:stop');
  }
  cameraSession++;
  rest.asleep=rest.standby=false;
  preview.hidden=false;
  resumeDrawing();
  rest.lastMotion=null;
  rest.woke=-Infinity;
  reaction=null;
  rotateCamera.hidden=true;
  if(nativeHandler){
    nativeHandler=null;
    report('[Milo] release native');
  }
  if(currentVideo){
    currentVideo.srcObject?.getTracks().forEach(track=>track.stop());
    currentVideo.srcObject=null;
    currentVideo.remove();
    currentVideo=null;
  }
  pen.clearRect(0,0,preview.width,preview.height);
}
const cameraToggle=document.getElementById('cameraToggle');
let cameraWanted=true;
cameraToggle.onclick=()=>report(cameraWanted?'camera:off':'camera:on');
window.cameraStatus=(on,run)=>{
  cameraWanted=on;
  cameraToggle.disabled=false;
  cameraToggle.textContent=on?'Camera on':'Camera off';
  cameraToggle.setAttribute('aria-pressed',String(on));
  alertButton.disabled=!on;
  document.getElementById('flip').disabled=!on;
  document.getElementById('feedHint').textContent=on?
    'Camera off stops tracking and Telegram monitoring.':'Tracking and camera alerts paused. Telegram tasks can stay on.';
  if(on && run) window.resumeCamera();
  else window.stopCamera();
};
window.stopCamera=()=>{
  releaseCamera();
  enabled=recorderRequired=false;
  retryCamera.hidden=true;
  switchCamera.disabled=true;
  preview.hidden=true;
  feedStats.textContent='No frames';
  inferenceStats.textContent='';
  cameraLabel.textContent='Camera off';
  statusLine.textContent='Camera off';
};
window.resumeCamera=()=>{
  if(!enabled) window.startCamera();
};
retryCamera.onclick=()=>window.startCamera();
switchCamera.onclick=()=>window.startCamera(facing==='user'?'environment':'user');
window.startCamera=async (direction=facing,handoff=false)=>{
  if(!cameraWanted) return;
  releaseCamera(handoff);
  enabled=true;
  facing=direction;
  const session=cameraSession;
  const name=facing==='user'?'Front':'Rear';
  switchCamera.disabled=false;
  retryCamera.hidden=true;
  cameraLabel.textContent=name+' camera requested';
  statusLine.textContent='Starting camera';
  report('[Milo] starting '+name);
  const video=currentVideo=document.createElement('video');
  video.style.cssText='position:fixed;top:0;left:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
  document.body.append(video);
  video.autoplay=true;
  video.muted=true;
  video.playsInline=true;
  function fail(reason){
    if(session!==cameraSession) return;
    clearTimeout(timeout);
    releaseCamera();
    enabled=false;
    statusLine.textContent=reason;
    retryCamera.hidden=false;
    report('[Milo] '+reason);
  }
  let timeout;
  function useNative(){
    statusLine.textContent='Starting Android camera';
    updateDirection();
    timeout=setTimeout(()=>fail('Android camera unavailable'),12000);
    let decoding=false;
    const width=trackingWidth;
    // The still-frame fallback temporarily rebinds CameraX to record a clip.
    let recordingUntil=0;
    function watchFeed(){
      clearTimeout(timeout);
      timeout=setTimeout(()=>fail('Feed paused · retry camera'),Math.max(6000,recordingUntil-performance.now()));
    }
    nativeHandler={session,fail,recording(seconds){
      recordingUntil=seconds?performance.now()+(seconds+12)*1000:0;
      watchFeed();
    },watchFeed,draw:sample,frame(bytes,token){
      if(decoding) return;
      decoding=true;
      const image=new Image();
      function done(){
        decoding=false;
        if(token) report('frame:'+token);
      }
      image.onload=()=>{
        try{if(session===cameraSession) sample(image)}
        finally{done()}
      };
      image.onerror=done;
      image.src='data:image/jpeg;base64,'+bytes;
    }};
    report('[Milo] native '+(direction==='user'?'front':'back')+' '+session+' '+width);
  }
  const small=document.createElement('canvas');
  small.width=96; small.height=54;
  const ctx=small.getContext('2d',{willReadFrequently:true});
  const monitor=watchScene();
  const observeLife=createLifeObserver();
  let choose=createAttention();
  let gesture=createGestures(),handUntil=0;
  let stabilize=createGazeFilter();
  let lastPerson, seenAt=-Infinity, previousTime, rate=0;
  let previous, candidate, since, mood='neutral', lastFrame=-1;
  let frameCount=0, faceMs=0, previewMs=0, measured=0;
  const upright=document.createElement('canvas');
  const oriented=upright.getContext('2d');
  if(preferNative || recorderRequired) return useNative();
  timeout=setTimeout(()=>{
    if(session!==cameraSession) return;
    preferNative=true;
    window.startCamera(direction,handoff);
  },4500);
  try{
    const stream=await navigator.mediaDevices.getUserMedia({
      video:{facingMode:{exact:direction},width:{ideal:640},height:{ideal:360}},audio:false
    });
    if(session!==cameraSession){
      stream.getTracks().forEach(track=>track.stop());
      return;
    }
    report('[Milo] stream granted');
    video.srcObject=stream;
    const track=stream.getVideoTracks()[0];
    track.onended=()=>fail('Camera stopped');
    const actual=track.getSettings?.().facingMode;
    if(actual==='environment' || actual==='user') facing=actual;
    updateDirection();
    await video.play();
    report('[Milo] playing '+video.videoWidth+'x'+video.videoHeight);
    if(session!==cameraSession) return;
    if(!actual) cameraLabel.textContent+=' (requested)';
  }catch(error){
    if(session!==cameraSession) return;
    clearTimeout(timeout);
    if(window.ReactNativeWebView && error.name!=='NotReadableError'){
      preferNative=true;
      return window.startCamera(direction,handoff);
    }
    fail('Camera error · '+error.name);
    return;
  }
  function sample(frame=video){
    if(session!==cameraSession) return;
    const now=performance.now();
    const streaming=frame===video;
    if(frame!==video || (video.readyState>=2 && video.currentTime!==lastFrame)){
      if(nativeHandler) nativeHandler.watchFeed();
      else{
        clearTimeout(timeout);
        timeout=setTimeout(()=>fail('Feed paused · retry camera'),6000);
      }
      retryCamera.hidden=true;
      lastFrame=video.currentTime;
      rotateCamera.hidden=false;
      const turn=turns[direction];
      if(turn){
        const w=frame.videoWidth||frame.width,h=frame.videoHeight||frame.height;
        const rw=turn%2?h:w,rh=turn%2?w:h;
        if(upright.width!==rw || upright.height!==rh){upright.width=rw;upright.height=rh}
        oriented.setTransform(1,0,0,1,rw/2,rh/2);
        oriented.rotate(turn*Math.PI/2);
        oriented.drawImage(frame,-w/2,-h/2);
        frame=upright;
      }
      const {width,height}=small;
      ctx.drawImage(frame,0,0,width,height);
      const pixels=ctx.getImageData(0,0,width,height).data;
      const regions=motionRegions(pixels,previous,width,height);
      previous=pixels;
      liveFrame(frame,now);
      const wasAsleep=rest.asleep;
      checkRest(now,regions);
      if(rest.asleep && snapshotUntil<=now && enrollUntil<=now){
        monitor(frame,now,regions,null);
        showSample(frame,null,regions,'Asleep',0);
        if(streaming) setTimeout(sample,rest.standby?500:225);
        return;
      }
      if(wasAsleep){
        choose=createAttention();
        stabilize=createGazeFilter();
        gesture=createGestures();
        lastPerson=candidate=null;
        seenAt=-Infinity;
        mood='neutral';
      }
      let face;
      try{ face=detector?.detectForVideo(frame,now); }
      catch(error){
        console.error(error); detector=null;
        modelLine.textContent='Motion only';
        report('Face tracking paused. Following motion instead.');
      }
      const analyzed=performance.now();
      if(detector && !detector.handlesGreetings) measureModel('face',analyzed-now);
      const landmarks=face?.faceLandmarks[0];
      try{monitor(frame,now,regions,landmarks)}catch{alertButton.textContent='Telegram · Capture failed'}
      if(!detector?.handlesGreetings) sampleGreeting(frame,face,now);
      let person;
      if(landmarks){
        voicePresence.observe(face.sampleTime??now);
        const nose=landmarks[1];
        person={
          x:nose.x,y:nose.y,
          rx:Math.max(.05,Math.abs(landmarks[454].x-landmarks[234].x)*.6),
          ry:Math.max(.08,Math.abs(landmarks[152].y-landmarks[10].y)*.65)
        };
        const cue=classify(face.faceBlendshapes[0].categories);
        if(candidate!==cue){candidate=cue;since=now}
        if(now-since>260 && mood!==cue){
          mood=cue;
        }
        lastPerson=person;
        seenAt=now;
      }else if(now-seenAt<420){
        person=lastPerson;
      }else{
        candidate=null;
        mood='neutral';
      }
      const body=!person && playbackActive(now) && !regions.length && playbackBody(frame,now);
      const focus=person || body || null;
      watchDuringPlayback(now,focus,regions);
      const point=choose(regions,wasAsleep?null:focus,now);
      if(now-searchStart<3400){
        if(focus || regions.length){
          searchStart=-Infinity;
          stabilize=createGazeFilter();
          choose=createAttention();
          const found=focus || choose(regions,null,now);
          if(found) follow(stabilize(found,now),person?'happy':'neutral',rate);
        }
      }else if(point) follow(stabilize(point,now),mood,rate);
      // A moving hand can enter before a face. Stop inference again when idle.
      if(landmarks || regions.length) handUntil=now+2200;
      const scanHands=!rest.asleep && (now<handUntil || !panel.hidden);
      const hand=scanHands && handDetector?.detectForVideo(frame,now);
      const kind=gesture(now,person,regions,face,hand,showHandSign);
      if(kind && reactTo(kind,now)) rememberInteraction(kind);
      const behavior=observeLife(now,landmarks,regions);
      if(landmarks) life.seen=now;
      if(behavior) beginLife(behavior,now);
      if(previousTime){
        const hz=1000/Math.max(1,now-previousTime);
        rate=rate?rate*.8+hz*.2:hz;
      }
      previousTime=now;
      const source=!point?'Hold':point===person?(landmarks?'Face':'Hold'):
        regions.includes(point)?'Motion':'Hold';
      const drawing=performance.now();
      showSample(frame,landmarks?person:null,regions,source,rate);
      if(detector && measured<12){
        faceMs+=analyzed-now;
        previewMs+=performance.now()-drawing;
        if(++measured===12) report('[Milo] face '+Math.round(faceMs/measured)+' ms, preview '+Math.round(previewMs/measured)+' ms, '+rate.toFixed(1)+' samples/s');
      }
      frameCount++;
      if(frameCount===30) report('[Milo] 30 frames received · '+rate.toFixed(1)+' samples/s');
      if(frameCount===1){
        if(!detector && modelLine.textContent==='Touch only') modelLine.textContent='Motion tracking';
        report('[Milo] preview ready');
      }
    }
    if(streaming){
      const interval=panel.hidden && now>handUntil && !broadcast && !alertsArmed && now>searchStart+3400 ? 180 : 105;
      setTimeout(sample,Math.max(34,interval-(performance.now()-now)));
    }
  }
  sample();
};

window.nativeRecording=(session,seconds)=>{
  if(nativeHandler?.session===session) nativeHandler.recording(seconds);
};
window.nativeFrame=(session,bytes,token)=>{
  if(nativeHandler?.session===session) nativeHandler.frame(bytes,token);
};
window.nativeError=session=>{
  if(nativeHandler?.session===session) nativeHandler.fail('Android camera error');
};
