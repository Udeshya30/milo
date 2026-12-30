const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright-core');
const read=file=>fs.readFileSync(file,'utf8');
const {classify,motionRegions,createAttention,createGazeFilter}=new Function(
  read('scene/attention.js')+read('scene/tracking.js').split('const report')[0]+
  ';return {classify,motionRegions,createAttention,createGazeFilter}')();
test('expression cues',()=>{
  const mood=values=>classify(Object.entries(values).map(([categoryName,score])=>({categoryName,score})));
  assert.equal(mood({}),'neutral');
  assert.equal(mood({mouthSmileLeft:.8,mouthSmileRight:.7}),'happy');
  assert.equal(mood({mouthFrownLeft:.4,mouthFrownRight:.4}),'sad');
  assert.equal(mood({jawOpen:.8,browInnerUp:.7}),'surprise');
  assert.equal(mood({browDownLeft:.8,browDownRight:.7}),'grumpy');
});
function pixels(...boxes){
  const frame=new Uint8Array(96*54*4);
  for(const [x,y,w,h] of boxes){
    for(let row=y;row<y+h;row++) frame.fill(255,(row*96+x)*4,(row*96+x+w)*4);
  }
  return frame;
}
const face={x:.5,y:.5,rx:.1,ry:.18};
test('separate motion on opposite sides and ignore exposure shifts',()=>{
  const regions=motionRegions(pixels([4,10,8,10],[80,20,12,12]),pixels(),96,54);
  assert.equal(regions.length,2);
  assert.ok(createAttention()(regions,face,0).x>.8);
  assert.deepEqual(motionRegions(pixels([0,0,96,54]),pixels(),96,54),[]);
});
test('close motion on either side survives the exposure filter',()=>{
  for(const left of [true,false]){
    const regions=motionRegions(pixels([left?0:46,0,50,54]),pixels(),96,54);
    assert.equal(regions.length,1);
    assert.equal(regions[0].x<.5,left);
  }
});
test('follow a crossing even as a stronger distraction appears',()=>{
  const choose=createAttention();
  let previous=pixels();
  for(let x=0;x<=84;x+=4){
    const frame=pixels([x,10,8,34],...(x===12?[[70,2,20,24]]:[]));
    const point=choose(motionRegions(frame,previous,96,54),null,x*25);
    assert.ok(Math.abs(point.x*96-x-4)<10);
    previous=frame;
  }
  assert.equal(choose([],null,3000),null);
});
test('a wave attracts attention away from a face and pauses briefly',()=>{
  const choose=createAttention();
  const hand={x:.82,y:.2,mass:24};
  assert.equal(choose([{x:.52,y:.45,mass:90}],face,0),face);
  assert.equal(choose([hand],face,100),face);
  assert.equal(choose([hand],face,200),hand);
  assert.equal(choose([],face,600),hand);
  assert.equal(choose([],face,950),face);
});
test('a phone entering beside a face draws a glance immediately',()=>{
  const regions=motionRegions(pixels([8,16,10,16]),pixels(),96,54);
  assert.ok(createAttention()(regions,face,100).x<.2);
});
test('ignore tiny changes and isolated jumps but follow a sustained turn',()=>{
  const filter=createGazeFilter();
  const start=filter({x:.3,y:.4},0);
  assert.equal(filter({x:.31,y:.395},105),start);
  assert.equal(filter({x:.85,y:.4},210),start);
  assert.equal(filter({x:.3,y:.4},315),start);
  assert.equal(filter({x:.8,y:.4},420),start);
  assert.ok(filter({x:.81,y:.4},525).x>.6);
});
const createGestures=new Function(read('scene/gestures.js')+';return createGestures')();
test('wave requires repeated reversals beside the face, with a cooldown',()=>{
  const detect=createGestures();
  const path=[.65,.76,.86,.74,.65,.76,.85];
  const wave=t=>path.map((x,i)=>detect(t+i*120,face,[{x,y:.36,mass:85}])).filter(Boolean);
  assert.deepEqual(wave(0),['Hello']);
  assert.deepEqual(wave(1100),[]);
  assert.deepEqual(wave(4000),['Hello']);
  for(const x of [.65,.76,.87,.98]) assert.equal(detect(8000+x*1000,face,[{x,y:.4,mass:120}]),undefined);
});
test('a deliberate blink gives one sigh, short blinks and duplicate frames do not',()=>{
  const detect=createGestures();
  const blink=(stamp,score,now=stamp)=>detect(now,face,[],{sampleTime:stamp,faceBlendshapes:[
    {categories:['Left','Right'].map(side=>({categoryName:'eyeBlink'+side,score}))}
  ]});
  blink(0,.9);blink(0,.9,180);
  assert.equal(blink(310,.1),undefined);
  blink(500,.86);blink(720,.9);
  assert.equal(blink(960,.02),'Sigh');
  assert.equal(blink(1020,.02),undefined);
});
test('Shh requires sustained upright finger at lips and rearms on release',()=>{
  const detect=createGestures();
  const coords={10:{y:.2},152:{y:.8},13:{x:.5,y:.59},14:{x:.5,y:.61},61:{x:.42},291:{x:.58}};
  const faceData={faceLandmarks:[coords],faceBlendshapes:[{categories:[]}]};
  const check=(time,x=.5,palm=false)=>{
    const points=Array.from({length:21},()=>({x,y:.8}));
    points[8]={x,y:.49};points[6]={x,y:.66};
    if(palm) points[12]={x,y:.5};
    return detect(time,face,[],faceData,{sampleTime:time,points});
  };
  assert.equal(check(0,.8),undefined);
  assert.equal(check(400,.5,true),undefined);
  assert.equal(check(800),undefined);
  assert.equal(check(1200),'Shh');
  for(let t=1600;t<=4400;t+=400) assert.equal(check(t),undefined);
  check(4800,.75);check(5200);
  assert.equal(check(5600),'Shh');
});
const createSoundDetector=new Function(read('scene/soundWake.js').replace('export function','function')+';return createSoundDetector')();
test('sound detector adapts to steady hum, detects quiet speech and short claps',()=>{
  for(const rate of [16000,48000]){
    const detect=createSoundDetector();
    const hum=Int16Array.from({length:rate/10},(_,i)=>200+95*Math.sin(2*Math.PI*i*80/rate));
    for(let i=0;i<40;i++) assert.equal(detect(hum,rate),false);
    const clap=hum.slice();
    clap[40]=6500;
    assert.equal(detect(clap,rate),true);
    assert.equal(detect(hum,rate),false);
    assert.equal(detect(hum.map(n=>n*4),rate),true);
  }
});
test('mic autostarts, pauses, resumes and respects explicit off after reload',async()=>{
  let captures=0,off=false,grants=0,buffer;
  class File{
    get exists(){return off}
    create(){off=true}
    delete(){off=false}
  }
  class AudioStream{
    addListener(event,callback){buffer=callback;return {remove(){}}}
    async start(){captures++}
    stop(){captures--}
    release(){}
  }
  const source=read('Microphone.js').replace(/^import .*$/gm,'').replace('export function','function');
  const mic=new Function('createSoundDetector','fromByteArray','File','Paths','AudioModule','getRecordingPermissionsAsync',
    'requestRecordingPermissionsAsync',source+';return microphone')(
    createSoundDetector,bytes=>Buffer.from(bytes).toString('base64'),File,{}, {AudioStream},async()=>({granted:grants>0,canAskAgain:true}),async()=>{grants++;return {granted:true}});
  const active={current:true};
  const interval={current:100},sent=[];
  const web={current:{injectJavaScript:code=>sent.push(code)}};
  let control=mic(web,active,interval);
  control.reset();
  await control.foreground();
  assert.equal(captures,1);
  control.background();
  assert.equal(captures,0);
  await control.foreground();
  assert.equal(captures,1);
  assert.equal(grants,1);
  await control.message('ready');
  const input=new Int16Array(1600);
  const sample=()=>buffer({data:input.buffer,sampleRate:16000});
  sample();
  assert.ok(sent.some(line=>line.startsWith('window.inputLevel(-90)')));
  assert.ok(sent.at(-1).startsWith('window.micAudio('));
  for(const period of [225,500]){
    interval.current=period;
    sent.length=0;
    input.fill(0);sample();
    assert.ok(!sent.includes("window.soundActivity();true;"));
    input[12]=6000;sample();
    assert.equal(sent.at(-2),'window.soundActivity();true;');
    assert.ok(sent.at(-1).startsWith('window.micAudio('));
  }
  await control.message('toggle');
  assert.equal(captures,0);
  control=mic(web,active,interval);
  await control.foreground();
  assert.equal(captures,0);
  await control.message('toggle');
  assert.equal(captures,1);
  control.background();
});
test('camera, model, gaze and touch',async t=>{
  const cache=require("node:os").homedir()+"/Library/Caches/ms-playwright";
  const local=fs.existsSync(cache) ? fs.readdirSync(cache).filter(n=>n.startsWith("chromium_headless_shell-")).map(n=>cache+"/"+n+"/chrome-headless-shell-mac-"+process.arch+"/chrome-headless-shell").find(p=>fs.existsSync(p)) : undefined;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || local,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,250))});
  const generated=name=>JSON.parse(read('generated/'+name+'.js').slice(15).trim().slice(0,-1));
  const html=read('index.js').split('html: `')[1].split('`')[0].replace('${scene}',()=>generated('scene'));
  await page.addInitScript(()=>{window.messages=[];window.ReactNativeWebView={postMessage:m=>messages.push(m)}});
  await page.route('https://milo.invalid/',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.goto('https://milo.invalid/');
  const film=await page.evaluate(()=>{
    const sheet=document.createElement('canvas');
    sheet.width=960;sheet.height=400;
    const ctx=sheet.getContext('2d');
    const neutral={happy:0,sad:0,surprise:0,grumpy:0};
    const samples=[];
    reaction={kind:'Hello',side:-1,start:0};
    for(const [row,times] of [[0,[0,55,120,215]],[1,[400,450,600,830]]]){
      times.forEach((t,col)=>{
        ctx.save();
        ctx.translate(col*240,row*200);
        const pose=row?reactionPose(t):null;
        paintEyes(ctx,240,200,0,0,neutral,lidCycle(t,95,55,155),0,pose);
        ctx.restore();
        const heights=[];
        for(const side of [0,1]){
          const pixels=ctx.getImageData(col*240+side*120,row*200,120,200).data;
          let top=200,bottom=0;
          for(let i=0;i<pixels.length;i+=4){
            if(pixels[i+2]>100){
              const y=Math.floor(i/480);
              top=Math.min(top,y);bottom=Math.max(bottom,y);
            }
          }
          heights.push(bottom-top+1);
        }
        samples.push(heights);
      });
    }
    reaction=null;
    return {samples,image:sheet.toDataURL()};
  });
  const shut=h=>h>0 && h<25;
  assert.ok(film.samples[0].every(h=>h>75));
  assert.ok(film.samples[2].every(shut));
  for(const i of [1,3]) assert.ok(film.samples[i].every(h=>h>30 && h<65));
  assert.ok(shut(film.samples[6][0]) && film.samples[6][1]>45);
  if(process.env.LID_SHEET) fs.writeFileSync(process.env.LID_SHEET,Buffer.from(film.image.split(',')[1],'base64'));
  // Chromium fake cameras lack facing metadata. Preserve the other constraints.
  await page.evaluate(()=>{
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.streams=[];
    navigator.mediaDevices.getUserMedia=async options=>{
      const direction=options.video.facingMode.exact;
      delete options.video.facingMode;
      const stream=await get(options);
      streams.push(stream);
      stream.getVideoTracks()[0].getSettings=()=>({facingMode:direction});
      return stream;
    };
  });
  assert.ok(await page.evaluate(()=>panel.hidden && canvas.clientWidth===innerWidth));
  await page.mouse.move(300,220);
  await page.mouse.down();
  await page.waitForFunction(()=>messages.includes('config:request'),null,{timeout:2500});
  await page.mouse.up();
  assert.equal(await page.isVisible('aside'),false);
  await page.evaluate(()=>setConfiguration(true));
  // Camera startup must also work without a native message bridge.
  await page.evaluate(async ()=>{
    const get=navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia=async ()=>{throw new DOMException('Busy','NotReadableError')};
    await startCamera();
    navigator.mediaDevices.getUserMedia=get;
  });
  assert.ok(await page.isVisible('text=Retry camera'));
  assert.match(await page.locator('output').textContent(),/NotReadableError/);
  await page.evaluate(()=>{messages.length=0;delete window.ReactNativeWebView});
  await page.click('text=Retry camera');
  await page.waitForFunction(()=>document.querySelector('output').textContent.includes('samples/s'));
  await page.click('text=Switch camera');
  await page.waitForSelector('text=Rear · normal');
  assert.deepEqual(await page.evaluate(()=>{
    follow({x:.1,y:.5},'neutral');
    return [streams[0].getTracks()[0].readyState,target.x<0,mirrored];
  }),['ended',true,false]);
  await page.click('text=Switch camera');
  await page.waitForSelector('text=Front · normal');
  await page.evaluate(()=>{stopCamera();resumeCamera();resumeCamera()});
  await page.waitForFunction(()=>streams.length===4 && statusLine.textContent.includes('samples/s'));
  assert.equal(await page.evaluate(()=>streams.filter(s=>s.active).length),1);
  for(const [i,bytes] of [...generated('modules'),...['face','runtime'].map(n=>fs.readFileSync('generated/'+n+'.milodata','base64'))].entries()){
    await page.evaluate(([i,bytes])=>parts[i].push(bytes),[i,bytes]);
  }
  await page.evaluate(bytes=>{personParts.push(bytes);finishPeople()},fs.readFileSync('generated/person.milodata','base64'));
  await page.evaluate(bytes=>{
    handParts.push(bytes);
    finishHands();
  },fs.readFileSync('generated/hand.milodata','base64'));
  await page.evaluate(()=>{
    window.ReactNativeWebView={postMessage:m=>messages.push(m)};
    return loadModel();
  });
  await page.waitForTimeout(600);
  assert.ok(await page.evaluate(()=>messages.includes('[Milo] background inference ready')));
  assert.ok(await page.evaluate(()=>messages.includes('[Milo] hand model ready')));
  assert.ok(await page.evaluate(()=>personReady));
  await page.evaluate(()=>bodyVisible(canvas,performance.now()));
  await page.waitForFunction(()=>!personBusy);
  assert.ok(await page.evaluate(()=>personReady));
  if(process.env.PERSON_FIXTURE){
    await page.evaluate(async bytes=>{
      const image=new Image();
      image.src='data:image/jpeg;base64,'+bytes;
      await image.decode();
      const frame=document.createElement('canvas');
      frame.width=192;frame.height=144;
      frame.getContext('2d').drawImage(image,0,0,192,144);
      lastBodyCheck=-Infinity;
      bodyVisible(frame,performance.now());
    },fs.readFileSync(process.env.PERSON_FIXTURE,'base64'));
    await page.waitForFunction(()=>!personBusy);
    assert.ok(await page.evaluate(()=>bodyBoxes.length>0));
  }
  await page.waitForFunction(()=>!!handDetector?.detectForVideo(canvas,performance.now()),null,{timeout:4000});
  await page.evaluate(()=>messages.length=0);
  assert.ok(await page.evaluate(()=>!!detector));
  assert.ok(await page.evaluate(()=>{follow({x:.1,y:.3},'sad');return target.x<0&&target.y<0}));
  assert.ok(await page.evaluate(()=>{follow({x:.9,y:.7},'neutral');return target.x>0&&target.y>0}));
  await page.mouse.click(480,270);
  assert.equal(await page.evaluate(()=>target.mood),'happy');
  assert.deepEqual(await page.evaluate(()=>[panel.hidden,panel.offsetWidth,canvas.clientWidth,blinks]),[false,384,576,true]);
  assert.ok(await page.isVisible('text=Configuration'));
  await page.click('#alerts');
  assert.ok(await page.evaluate(()=>messages.includes('alerts:open')));
  assert.ok(await page.evaluate(()=>{
    const sample=document.createElement('canvas');
    sample.width=192;sample.height=144;
    motionPhoto(sample);
    return messages.pop().startsWith('alerts:photo:/9j/');
  }));
  await page.click('text=Freeze eyes');
  const still=await page.evaluate(()=>canvas.toDataURL());
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(snapshot=>canvas.toDataURL()===snapshot,still));
  await page.click('text=Resume');
  if(process.env.DEBUG_SHOT) await page.screenshot({path:process.env.DEBUG_SHOT});
  await page.click('text=Close');
  await page.mouse.move(300,220);
  await page.mouse.down();
  await page.waitForFunction(()=>messages.includes('config:request'),null,{timeout:2500});
  assert.equal(await page.isVisible('aside'),false);
  assert.ok(await page.evaluate(()=>messages.includes('config:lock')));
  await page.evaluate(()=>setConfiguration(true));
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('output').textContent.includes('samples/s'));
  assert.equal(await page.evaluate(()=>target.mood),'happy');
  assert.ok((await page.locator('aside nav').textContent()).includes('⊕ Gaze'));
  await page.click('text=Blinks on');
  assert.equal(await page.evaluate(()=>blinks),false);
  await page.click('text=Blinks off');
  assert.equal(await page.evaluate(()=>blinks),true);
  for(const side of [-1,1]){
    await page.click('text=Wink');
    assert.deepEqual(await page.evaluate(()=>{
      const pose=reactionPose(reaction.start+310);
      return [pose.side,pose.wink,pose.close];
    }),[side,1,0]);
  }
  await page.click('#shh');
  assert.ok(await page.evaluate(()=>reaction.kind==='Shh' &&
    [595,1230,1850].every(t=>reactionPose(reaction.start+t).lift<-.25) &&
    [920,1540].every(t=>reactionPose(reaction.start+t).lift>0)));
  if(process.env.SHH_SHOT){
    await page.waitForTimeout(440);
    await page.screenshot({path:process.env.SHH_SHOT});
  }
  assert.ok(await page.evaluate(()=>pen.getImageData(0,0,480,270).data.some((v,i)=>i%4!==3 && v>0)));
  await page.click('text=Close');
  assert.equal(await page.evaluate(()=>panel.hidden && canvas.clientWidth===innerWidth),true);
  // Run the same decoded JPEG path used on tablets without WebView video.
  await page.evaluate(async ()=>{
    setConfiguration(true);
    window.ReactNativeWebView={postMessage:m=>messages.push(m)};
    preferNative=true;
    await startCamera('environment');
    const bytes=canvas.toDataURL('image/jpeg',.35).split(',')[1];
    nativeFrame(cameraSession-1,bytes);
    nativeFrame(cameraSession,bytes);
  });
  await page.waitForFunction(()=>messages.includes('[Milo] preview ready'),null,{timeout:3000});
  assert.ok(await page.evaluate(()=>!!detector && !mirrored && messages.some(m=>m.includes('native back'))));
  await page.click('text=Switch camera');
  assert.ok(await page.evaluate(()=>!mirrored && messages.includes('[Milo] release native') && messages.some(m=>m.includes('native front'))));
  // Exercise live RGBA transport with a synthetic red-left, blue-right frame.
  await page.evaluate(()=>{
    const bytes=new Uint8Array(192*144*4);
    for(let i=0;i<bytes.length;i+=4){
      bytes[i+3]=255;
      bytes[i+((i/4)%192<96?0:2)]=255;
    }
    window.testFrame=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
    previewFrame(cameraSession,testFrame);
  });
  assert.equal(await page.isVisible('text=Rotate'),true);
  assert.equal(await page.evaluate(()=>preview.height),360);
  assert.ok(await page.evaluate(()=>pen.getImageData(10,10,1,1).data[2]>200));
  // Freeze the input pixels, advance only the inactivity timer, and verify
  // that even a stationary face stops consuming inference calls.
  const sleeping=await page.evaluate(()=>{
    window.savedDetector=detector;
    window.inferences=0;
    detector={detectForVideo(){
      inferences++;
      return {faceLandmarks:[{1:{x:.82,y:.4},10:{y:.3},152:{y:.5},234:{x:.72},454:{x:.91}}],
        faceBlendshapes:[{categories:[]}]};
    }};
    reaction=null;manualUntil=0;
    rest.lastMotion=performance.now()-14500;
    previewFrame(cameraSession,testFrame);
    const before=rest.asleep;
    rest.lastMotion=performance.now()-15010;
    previewFrame(cameraSession,testFrame);
    previewFrame(cameraSession,testFrame);
    rest.since=performance.now()-3000;
    return [before,rest.asleep,inferences,restPose(performance.now()).close];
  });
  assert.deepEqual(sleeping,[false,true,1,1]);
  await page.waitForTimeout(120);
  if(process.env.SLEEP_SHOT) await page.screenshot({path:process.env.SLEEP_SHOT});
  assert.equal(await page.evaluate(()=>{
    rest.lastMotion=performance.now()-45001;
    previewFrame(cameraSession,testFrame);
    return rest.standby && preview.hidden && inferences===1;
  }),true);
  await page.waitForTimeout(150);
  const stoppedAt=await page.evaluate(()=>last);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>last),stoppedAt);
  if(process.env.STANDBY_SHOT) await page.screenshot({path:process.env.STANDBY_SHOT});
  const wakeResult=await page.evaluate(()=>{
    const bytes=Uint8Array.from(atob(testFrame),s=>s.charCodeAt(0));
    for(let row=42;row<80;row++) bytes.fill(255,4*(row*192+145),4*(row*192+166));
    const movement=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
    previewFrame(cameraSession,movement);
    const result=[rest.asleep,inferences,target.x<0,restPose(performance.now()+300).close];
    detector=savedDetector;
    previewFrame(cameraSession,testFrame);
    return result;
  });
  assert.deepEqual(wakeResult,[false,2,true,0]);
  await page.waitForFunction(t=>last>t && !rest.standby && !preview.hidden,stoppedAt,{timeout:1500});
  await page.click('text=Flip L/R');
  await page.evaluate(()=>previewFrame(cameraSession,testFrame));
  assert.ok(await page.evaluate(()=>pen.getImageData(10,10,1,1).data[0]>200));
  await page.click('text=Rotate');
  await page.evaluate(()=>previewFrame(cameraSession,testFrame));
  assert.equal(await page.evaluate(()=>preview.height),640);
  await page.evaluate(()=>{stopCamera();setConfiguration(false)});
  // A non-speech transient must wake Milo before the keyword worker loads.
  assert.deepEqual(await page.evaluate(()=>{
    rest.asleep=rest.standby=true;
    rest.since=0;
    micStatus('Mic off');
    soundActivity();
    const stayed=rest.asleep;
    micStatus('Mic on');
    soundActivity();
    const resumed=!rest.standby;
    const woke=!rest.asleep && Number.isFinite(searchStart);
    pauseKeyword();
    callAt=searchStart=-Infinity;
    return [stayed,resumed,woke];
  }),[true,true,true]);
  await page.evaluate(bytes=>{
    window.keywordParts=[bytes];
    loadKeyword();
  },fs.readFileSync('generated/keyword.milodata','base64'));
  await page.waitForFunction(()=>messages.includes('mic:ready'),null,{timeout:6000});
  await page.evaluate(()=>{
    micStatus('Mic on');
    // Keyword detection is active only when awake.
    rest.asleep=false;
    setConfiguration(false);
  });
  await page.evaluate(()=>{
    setConfiguration(true);
    inputLevel(-30);
  });
  assert.equal(await page.locator('#db').textContent(),'-30 dBFS');
  assert.ok(await page.evaluate(()=>levelBar.style.transform!=='scaleX(0)'));
  await page.evaluate(()=>{lastInput=-Infinity;meterStatus()});
  assert.equal(await page.locator('#input').textContent(),'No audio frames');
  await page.evaluate(()=>listenButton.click());
  assert.ok(await page.evaluate(()=>listening && messages.includes('music:duck')));
  if(process.env.NEXT_FIXTURE){
    const wav=fs.readFileSync(process.env.NEXT_FIXTURE);
    const pcm=Buffer.concat([Buffer.alloc(8000),wav.subarray(wav.indexOf('data')+8),Buffer.alloc(144000)]);
    await page.evaluate(bytes=>micAudio(bytes,16000),pcm.toString('base64'));
    await page.waitForFunction(()=>!listening);
    assert.match(await page.locator('#heard').textContent(),/next/);
    assert.ok(await page.evaluate(()=>messages.includes('music:next')));
  }else await page.evaluate(()=>listenButton.click());
  await page.evaluate(()=>{manualUntil=0;callAt=-Infinity});
  if(process.env.WAKE_FIXTURE){
    await page.evaluate(()=>{messages.length=0;searchStart=-Infinity});
    if(process.env.MEELO) await page.evaluate(()=>nameSound.click());
    const wav=fs.readFileSync(process.env.WAKE_FIXTURE);
    const pcm=Buffer.concat([Buffer.alloc(16000),wav.subarray(wav.indexOf('data')+8),Buffer.alloc(24000)]);
    await page.evaluate(samples=>{
      for(const part of samples) micAudio(part,16000);
    },Array.from({length:Math.ceil(pcm.length/3200)},(_,i)=>pcm.subarray(i*3200,(i+1)*3200).toString('base64')));
    await page.waitForFunction(()=>messages.includes('music:duck'),null,{timeout:3000});
    if(process.env.EXPECT_NEXT){
      await page.waitForFunction(()=>!listening);
      assert.match(await page.locator('#heard').textContent(),/next/);
      assert.ok(await page.evaluate(()=>messages.includes('music:next')));
    }
  }
  await page.evaluate(()=>{if(listening)listenButton.click();callAt=-Infinity;callMilo()});
  await page.waitForFunction(()=>!rest.asleep && Number.isFinite(searchStart),null,{timeout:2500});
  assert.equal(await page.evaluate(()=>search(searchStart+400)&&target.x>.6&&search(searchStart+1200)&&target.x<-.6),true);
  assert.equal(await page.evaluate(()=>{pauseKeyword();return micOn}),false);
  assert.equal(await page.locator('#sound').count(),0);
  assert.doesNotMatch(html,/new Audio\(|data:audio|soundClips/);
  assert.deepEqual(errors,[]);
  if(process.env.PREVIEW){
    await page.evaluate(()=>{manualUntil=until=Infinity;target={x:.16,y:0,mood:'neutral'};blinkAt=Infinity});
    await page.waitForTimeout(850);
    await page.screenshot({path:process.env.PREVIEW});
  }
});

test('local queue selection, volume, duck, wrap, auto advance and pause',async()=>{
  const source=read('Music.js').replace(/^import .*$/gm,'').replace('export function','function');
  let current,state;
  const create=({uri})=>current={uri,addListener(_,fn){this.event=fn;return {remove(){}}},
    play(){this.event({playing:true})},pause(){this.paused=true},remove(){this.removed=true}};
  const pick=async()=>({assets:['one','two'].map(name=>({name,uri:name}))});
  const web={current:{injectJavaScript(code){state=JSON.parse(code.slice('window.musicStatus('.length,-7))}}};
  const queue=new Function('createAudioPlayer','getDocumentAsync',source+';return music')(create,pick)(web,{current:true});
  await queue.command('play');
  assert.equal(state.label,'Choose songs first');
  await queue.command('choose');
  await queue.command('play');
  assert.equal(state.title,'one');
  await queue.command('duck');
  assert.ok(current.volume<.1);
  await queue.command('restore');
  await queue.command('louder');
  assert.equal(state.volume,65);
  await queue.command('previous');
  assert.equal(current.uri,'two');
  await queue.command('next');
  current.event({didJustFinish:true});
  assert.equal(current.uri,'two');
  queue.pause();
  assert.equal(state.playing,false);
  queue.dispose();
  assert.ok(current.removed);
});
