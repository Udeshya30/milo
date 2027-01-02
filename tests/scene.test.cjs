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
  assert.equal(mood({browDownLeft:.8,browDownRight:.7}),'neutral');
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
  const mic=new Function('utterance','createSoundDetector','fromByteArray','File','Paths','AudioModule','getRecordingPermissionsAsync',
    'requestRecordingPermissionsAsync',source+';return microphone')(
    require('../planner/speech.js').utterance,createSoundDetector,bytes=>Buffer.from(bytes).toString('base64'),File,{}, {AudioStream},async()=>({granted:grants>0,canAskAgain:true}),async()=>{grants++;return {granted:true}});
  const active={current:true};
  const interval={current:100},sent=[];
  const web={current:{injectJavaScript:code=>sent.push(code)}};
  const meter={current:true};
  let control=mic(web,active,interval,null,meter);
  control.reset();
  await control.foreground();
  assert.equal(captures,1);
  control.background();
  assert.equal(captures,0);
  await control.foreground();
  assert.equal(captures,1);
  assert.equal(grants,1);
  const controller=new AbortController();
  const recording=control.capture(controller.signal);
  buffer({data:new Int16Array(1600).buffer,sampleRate:16000});
  assert.ok(sent.at(-1).startsWith('window.inputLevel('));
  controller.abort();
  await assert.rejects(recording,/cancelled/);
  await control.message('ready');
  const input=new Int16Array(1600);
  const sample=()=>buffer({data:input.buffer,sampleRate:16000});
  sample();
  assert.ok(sent.some(line=>line.startsWith('window.inputLevel(-90)')));
  assert.ok(sent.at(-1).startsWith('window.micAudio('));
  meter.current=false;
  sent.length=0;
  sample();
  assert.ok(!sent.some(line=>line.startsWith('window.inputLevel(')));
  assert.ok(sent.at(-1).startsWith('window.micAudio('));
  for(const period of [225,500]){
    interval.current=period;
    sent.length=0;
    input.fill(0);sample();
    if(period===225){
      for(let i=0;i<5;i++) sample();
      assert.ok(!sent.some(line=>line.startsWith('window.micAudio(')));
    }
    assert.ok(!sent.includes("window.soundActivity();true;"));
    input[12]=6000;sample();
    if(period===225){
      const burst=Buffer.from(sent.at(-1).split("'")[1],'base64');
      assert.equal(burst.length,4*input.byteLength);
      assert.equal(burst.readInt16LE(3*input.byteLength+24),6000);
    }
    assert.match(sent.at(-2),/^window\.soundActivity\((true)?\);true;$/);
    assert.ok(sent.at(-1).startsWith('window.micAudio('));
  }
  await control.message('toggle');
  assert.equal(captures,0);
  control=mic(web,active,interval);
  await control.foreground();
  assert.equal(captures,0);
  assert.match(sent.at(-1),/Mic off/);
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
  const html=read('index.js').split('html: `')[1].split('`')[0].replace('${scene}',()=>generated('scene')).replace('${audition}',()=>generated('audition'));
  await page.addInitScript(()=>{window.messages=[];window.ReactNativeWebView={postMessage:m=>messages.push(m)}});
  await page.route('https://milo.invalid/',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.goto('https://milo.invalid/');
  assert.equal(await page.evaluate(()=>window.auditionCue('Tickle','laugh')),'laugh');
  await page.evaluate(()=>{window.setConfiguration(true);spokenMode.click();window.nativeReactions=true});
  assert.ok(await page.evaluate(()=>{
    document.getElementById('voiceTest').click();
    if(messages.at(-1)!=='planner:test') return false;
    window.voiceTrace({step:'Mic',stage:'Listening',busy:true,mode:'OpenAI',enabled:true});
    window.voiceTrace({canSend:true});
    const send=document.getElementById('voiceSend');
    if(send.hidden) return false;
    send.click();
    if(messages.at(-1)!=='planner:finishTest') return false;
    window.voiceTrace({step:'AI',transcript:'buy <milk>',stage:'Asking OpenAI…'});
    if(!send.hidden || !document.getElementById('voiceTiming').textContent.includes('Mic')) return false;
    const text=document.getElementById('voiceText');
    if(text.textContent!=='Heard “buy <milk>”' || text.children.length) return false;
    document.getElementById('voiceTest').click();
    if(messages.at(-1)!=='planner:stopTest') return false;
    window.voiceTrace({stage:'Voice failed',error:true,busy:false,result:'No speech heard.'});
    if(document.getElementById('voiceStage').dataset.error!=='true') return false;
    window.setConfiguration(false);
    window.voiceTrace({transcript:'stale'});
    window.setConfiguration(true);
    return !text.textContent && !document.getElementById('voiceResult').textContent;
  }));
  assert.ok(await page.evaluate(()=>{
    for(const line of ['Checking','Ready','Saved','Scheduled','What time','Unable','Retry','Hello']){
      window.assistantReply(line);
      if(!cueAudio || ![chosen,'Alt1','Alt2'].some(p=>cueAudio.src===cueURLs.get(p+line))) return false;
    }
    stopCue();
    for(const intent of ['tasks','reminder','showPlan']){
      runCommand(intent,intent);
      if(messages.at(-1)!=='planner:'+intent) return false;
    }
    return true;
  }));
  assert.equal(await page.evaluate(()=>window.auditionCue('Tickle','laugh')),'PipTickle');
  assert.equal(await page.evaluate(async()=>{
    const ctx=new AudioContext();
    const keys=Object.keys(cueMP3).filter(k=>/^(Pip|Buddy|Alt[12])/.test(k));
    try{
      for(const key of keys){
        const bytes=Uint8Array.from(atob(cueMP3[key]),c=>c.charCodeAt(0));
        const decoded=await ctx.decodeAudioData(bytes.buffer);
        if(decoded.duration<.15 || decoded.duration>cueDuration[key]/1000+.1) throw Error(key);
      }
      return keys.length===lineButtons.size*4 && [...lineButtons.keys()].every(k=>['Pip','Buddy','Alt1','Alt2'].every(prefix=>cueMP3[prefix+k]));
    }finally{await ctx.close()}
  }),true);
  for(const voice of ['Pip','Buddy']){
    await page.evaluate(value=>chooseVoice(value),voice);
    assert.ok(await page.evaluate(()=>{
      for(const kind of lineButtons.keys()){
        let last;
        for(let cycle=0;cycle<4;cycle++){
          const heard=new Set();
          for(let i=0;i<3;i++){
            const key=nextVariation('test:'+kind);
            if(key===last) return false;
            last=key;
            heard.add(key);
          }
          if(heard.size!==3) return false;
        }
      }
      return true;
    }));
    assert.ok(await page.evaluate(()=>{
      for(const [kind,sound] of Object.entries({Yawn:'sigh',Sneeze:'poke',Sigh:'sigh',Huff:'poke',
        Blink:'blink',Wink:'wink',Sleep:'sleep',Dream:'sleep',Stretch:'wake',Standby:'sleep',
        Wake:'wake',Idle:'calm',neutral:'calm'})){
        if(lineButtons.has(kind) || window.auditionCue(kind,sound)!==sound) return false;
        playCue(window.auditionCue(kind,sound),true);
        if(messages.at(-1)!=='cue:'+sound+':0.65') return false;
      }
      return true;
    }));
    for(const kind of ['Hello','Tickle','Poke','Complete','Reminder']){
      await page.evaluate(key=>tryVoice(key),kind);
      await page.waitForFunction(([speaker,key])=>cueAudio?.currentTime>0 &&
        [speaker,'Alt1','Alt2'].some(prefix=>cueAudio.src===cueURLs.get(prefix+key)),
        [voice,kind],{timeout:3500});
    }
  }
  await page.evaluate(()=>{
    window.setConfiguration(true);
    auditionPanel.open=true;
    stopCue();
    messages.length=0;
    playAll.click();
  });
  await page.waitForFunction(()=>window.voiceTour && hint.textContent==='Buddy · Tickle',null,{timeout:5000});
  assert.ok(await page.evaluate(()=>{
    soundsMode.click();
    const events=messages.filter(m=>m.startsWith('cuePlayback:')).map(m=>Number(m.split(':')[1]));
    if(events.map(n=>n>0?'start':'stop').join(' ')!=='start stop start stop') return false;
    window.setConfiguration(false);
    return !window.voiceTour && !cueAudio && window.auditionCue('Pet','purr')==='purr';
  }));
  assert.ok(await page.evaluate(()=>{
    setConfiguration(true);
    spokenMode.click();
    window.nativeVoice=true;
    messages.length=0;
    for(let i=0;i<8;i++) tryVoice('Poke');
    const starts=messages.filter(m=>m.startsWith('voiceClip:'));
    const lastId=cueAudio.voiceId;
    voiceFinished(lastId-1,true);
    if(starts.length!==8 || cueAudio.ended || messages.some(m=>m.startsWith('cuePlayback:'))) return false;
    voiceFinished(lastId,true);
    if(!cueAudio.ended) return false;
    playAll.click();
    voiceFinished(cueAudio.voiceId,true);
    return window.voiceTour;
  }));
  await page.waitForFunction(()=>window.voiceTour && hint.textContent==='Buddy · Tickle',null,{timeout:2500});
  assert.ok(await page.evaluate(()=>{
    tabletMusic(true);
    const stopped=!window.voiceTour && !cueAudio && messages.includes('cue::0');
    tabletMusic(false);
    soundsMode.click();
    window.nativeVoice=false;
    return stopped;
  }));
  await page.reload();
  assert.equal(await page.evaluate(()=>window.auditionCue('Pet','purr')),'purr');
  await page.evaluate(()=>{cueToggle.click();spokenMode.click()});
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>[cuePrefs.on,chosen,window.auditionCue('Pet','purr')]),[false,'Buddy','BuddyPet']);
  await page.evaluate(()=>{soundsMode.click();cueToggle.click()});
  await page.reload();
  assert.ok(await page.evaluate(()=>!identityRequested && !messages.includes('model:identity')));
  // A relaxed evening eye should rise at the center, even at maximum droop.
  assert.ok(await page.evaluate(()=>{
    const sample=document.createElement('canvas');
    sample.width=960;sample.height=540;
    const ctx=sample.getContext('2d',{willReadFrequently:true});
    const r=Math.min(960*.166,540*.31);
    return [0,1696,5089].every(time=>{
      const pose=daytimePose('Evening',time,0);
      paintEyes(ctx,960,540,0,0,{happy:0,sad:0,grumpy:0,surprise:0},0,time,pose);
      const pixels=ctx.getImageData(0,0,960,270).data;
      function top(x){
        for(let y=0;y<270;y++) if(pixels[(y*960+Math.round(x))*4]>110) return y;
        return 270;
      }
      return [-1,1].every(side=>{
        const x=480+r*(side*1.44+pose.lean);
        return top(x)+6<Math.min(top(x-.36*r),top(x+.36*r));
      });
    });
  }),'Evening eyes should have rounded upper edges');

  assert.ok(await page.evaluate(()=>{
    stopCue();
    const previous={...dance},last=rest.lastMotion;
    micOn=true;
    const now=performance.now();
    soundActivity(true);
    const silent=!dancePose(now,64,0) && !window.musicHeard;
    tabletMusic(true);
    const initial=!dancePose(now,64,0);
    const pose=dancePose(now+1400,64,0);
    drawNotes(c,canvas.width,canvas.height,pose);
    const expired=!dancePose(now+3100,64,0);
    tabletMusic(false);
    musicStatus({playing:true,label:'Playing',volume:55,title:'Test'});
    dance.attentionUntil=dance.soundAfter=now;
    soundActivity(false);
    const ordinary=!!dancePose(now,64,0);
    soundActivity(true);
    const looked=Number.isFinite(searchStart) && !dancePose(now+300,64,0);
    const resumed=!!dancePose(now+3500,64,0);
    searchStart=-Infinity;
    dance.attentionUntil=now+2400;
    const person=!dancePose(now+200,64,0) && !!dancePose(now+2500,64,0);
    musicStatus({playing:false,label:'Paused',volume:55,title:'Test'});
    const stopped=!dancePose(now+2600,64,0) && dance.amount===0;
    micOn=false;
    Object.assign(dance,previous);
    rest.lastMotion=last;
    return silent && initial && expired && ordinary && looked && resumed && person && stopped;
  }));
  assert.ok(await page.evaluate(()=>{
    const prefs={clock:true,date:true,battery:true,weather:true,reactions:true};
    const reading={temperature:29,sky:'Sun',day:true,mood:'Sun',at:Date.now()};
    displayWeather({prefs,place:'Device location',reading:null,weatherState:'permission',results:[]});
    const hint=!stat('sky').hidden && stat('degrees').textContent==='Allow location';
    displayWeather({prefs,reading,results:[]});
    const visible=['clockTime','clockDate','sky'].every(id=>{
      const box=stat(id).getBoundingClientRect();
      return box.width>0 && box.left>0 && box.right<innerWidth/2;
    });
    const correct=stat('degrees').textContent==='29°C' && !stat('percent') && hint;
    target.idle=true;
    const glance=weatherPose({smile:0,lean:0},6000).weatherLook;
    target.idle=false;
    displayWeather({prefs:{clock:false,date:false,weather:false,battery:false,reactions:false},results:[]});
    const hidden=['clockTime','clockDate','sky'].every(id=>!stat(id).offsetWidth);
    displayWeather({prefs,results:[]});
    return visible && correct && glance===1 && hidden;
  }));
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
  await page.locator('#recognitionLine').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>messages.includes('model:identity'),null,{timeout:2000});
  await page.evaluate(()=>{needIdentity();panel.scrollTop=0});
  assert.equal(await page.evaluate(()=>messages.filter(m=>m==='model:identity').length),1);
  await page.click('#lifeControls summary');
  assert.equal(await page.locator('#lifePreviews button').count(),12);
  assert.equal(await page.locator('#movementPreviews button').count(),7);
  assert.ok(await page.evaluate(()=>{
    rest.asleep=rest.standby=true;
    tabletMoved({kind:'Pickup',side:0});
    const pickup=reactionPose(reaction.start+490);
    if(rest.asleep || rest.standby || pickup.joy<.9 || pickup.lift<.18) return false;
    tabletMoved({kind:'Fright',side:1});
    const fear=reactionPose(reaction.start+550);
    if(!fear.sweat || fear.startled<.95 || fear.lookX>=0) return false;
    tabletMoved({kind:'Dizzy'});
    const dizzy=reactionPose(reaction.start+770);
    reaction=null;
    return dizzy.spiral===1;
  }));
  await page.click('#lifePreviews button:text-is("Dizzy")');
  await page.evaluate(()=>tabletMoved({kind:'Fright',side:-1}));
  assert.ok(await page.evaluate(()=>reactionPose(reaction.start-4) && reactionPose(reaction.start+750).spiral===1));
  if(process.env.PREVIEW_SHOT){
    await page.waitForTimeout(510);
    await page.screenshot({path:process.env.PREVIEW_SHOT});
  }
  await page.click('#stopPreview');
  assert.equal(await page.evaluate(()=>reaction),null);
  assert.equal(await page.locator('#lifeControls button').count(),71);
  assert.deepEqual(await page.evaluate(()=>{
    const failures=[];
    const before=JSON.stringify([feelings,playing,forecastReading,rest.asleep]);
    for(const button of previewPanel.querySelectorAll('button')){
      button.click();
      const start=reaction.start;
      const sample=reactionPose(start+360);
      if(!sample || !Number.isFinite(sample.close) || button.getAttribute('aria-pressed')!=='true' ||
         previewPanel.querySelectorAll('[aria-pressed=true]').length!==1) failures.push(button.textContent);
      if(sample) paintEyes(c,canvas.width,canvas.height,0,0,sample.previewMood||previewNeutral,0,start+360,sample);
      if(reactionPose(start+7000) || reaction) failures.push('timeout '+button.textContent);
    }
    syncPreviewButton();
    if(before!==JSON.stringify([feelings,playing,forecastReading,rest.asleep])) failures.push('side effects');
    winkSide=-1;
    return failures;
  }),[]);
  const sheet=await page.evaluate(()=>{
    const image=document.createElement('canvas');
    image.width=960;image.height=720;
    const ctx=image.getContext('2d');
    const times=[1180,1100,2110,810,940,880,450,680,720,205,640,675];
    Object.keys(lifeClips).forEach((kind,i)=>{
      ctx.save();ctx.translate(i%3*320,Math.floor(i/3)*180);
      paintEyes(ctx,320,180,0,0,{happy:0,sad:0,surprise:0},0,0,lifePose(kind,times[i]));
      ctx.restore();
    });
    stopCue();
    return image.toDataURL();
  });
  if(process.env.LIFE_SHEET) fs.writeFileSync(process.env.LIFE_SHEET,Buffer.from(sheet.split(',')[1],'base64'));
  await page.click('#lifeControls summary');
  // Android should never let getUserMedia take the recorder's camera.
  assert.ok(await page.evaluate(async()=>{
    recorderMode(true);
    await startCamera();
    const native=!!nativeHandler && messages.some(m=>m.startsWith('[Milo] native front '));
    stopCamera();
    preferNative=false;
    return native;
  }));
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
  // Simulate native acknowledgement and ensure a stale resume cannot reopen a disabled camera.
  assert.deepEqual(await page.evaluate(()=>{
    const requests=[];
    window.ReactNativeWebView={postMessage:m=>requests.push(m)};
    cameraStatus(true,true);
    micStatus('Mic on');
    cameraToggle.click();
    cameraStatus(false,false);
    resumeCamera();
    const stopped=!enabled && !currentVideo && preview.hidden && alertButton.disabled &&
      switchCamera.disabled && !streams.some(stream=>stream.active);
    micButton.click();
    cameraToggle.click();
    delete window.ReactNativeWebView;
    cameraStatus(true,true);
    resumeCamera();
    return [stopped,micOn,cuePrefs.on,requests.filter(m=>/^(camera:|mic:)/.test(m)),alertButton.disabled];
  }),[true,true,true,['camera:off','mic:toggle','camera:on'],false]);
  await page.waitForFunction(()=>streams.length===4 && statusLine.textContent.includes('samples/s'));
  assert.equal(await page.evaluate(()=>streams.filter(s=>s.active).length),1);
  for(const [i,bytes] of [...generated('modules'),...['face','runtime'].map(n=>fs.readFileSync('generated/'+n+'.milodata','base64'))].entries()){
    await page.evaluate(([i,bytes])=>parts[i].push(bytes),[i,bytes]);
  }
  const fallback=!!process.env.MILO_TEST_FALLBACK;
  await page.evaluate(bytes=>{
    handParts.push(bytes);
    finishHands();
  },fallback?'broken':fs.readFileSync('generated/gesture.milodata','base64'));
  await page.evaluate(backup=>{
    window.ReactNativeWebView={postMessage:m=>{
      messages.push(m);
      if(backup && m==='model:handFallback'){
        fallbackParts.push(backup);
        finishFallback();
      }
    }};
    return loadModel();
  },fallback?fs.readFileSync('generated/hand.milodata','base64'):null);
  await page.waitForTimeout(600);
  assert.ok(await page.evaluate(()=>messages.includes('[Milo] background inference ready')));
  assert.ok(await page.evaluate(()=>messages.includes('[Milo] hand model ready')));
  assert.deepEqual(await page.evaluate(()=>[handDetector?.trained,handStatus]),
    fallback?[false,'Landmark rules']:[true,'Gesture AI']);
  if(process.env.VICTORY_FIXTURE && !fallback){
    await page.evaluate(async bytes=>{
      const photo=new Image();
      photo.src='data:image/jpeg;base64,'+bytes;
      await photo.decode();
      const frame=document.createElement('canvas');
      frame.width=320;frame.height=240;
      frame.getContext('2d').drawImage(photo,46,0,228,240);
      window.originalHandDetect=handDetector.detectForVideo;
      handDetector.detectForVideo=(_,t)=>originalHandDetect(frame,t);
    },fs.readFileSync(process.env.VICTORY_FIXTURE,'base64'));
    await page.waitForFunction(()=>{
      const result=handDetector.detectForVideo(canvas,performance.now());
      return result?.signs?.[0]?.categoryName==='Victory' && result.signs[0].score>=.65;
    },null,{timeout:5000});
    console.info('Victory model score',await page.evaluate(()=>{
      const score=handDetector.detectForVideo(canvas,performance.now()).signs[0].score;
      handDetector.detectForVideo=originalHandDetect;
      return score;
    }));
  }
  assert.equal(await page.evaluate(()=>personReady),false);
  await page.evaluate(()=>bodyVisible(canvas,performance.now()));
  assert.equal(await page.evaluate(()=>messages.filter(m=>m==='model:people').length),1);
  await page.evaluate(bytes=>{personParts.push(bytes);finishPeople()},fs.readFileSync('generated/person.milodata','base64'));
  await page.waitForFunction(()=>personReady);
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
  await page.click('#lifeControls summary');
  for(const side of [-1,1]){
    await page.click('#wink');
    assert.deepEqual(await page.evaluate(()=>{
      const pose=reactionPose(reaction.start+310);
      return [pose.side,pose.wink,pose.close];
    }),[side,1,0]);
  }
  for(const kind of ['Owner','Friend','Visitor']){
    await page.click('#greetingPreviews button:text-is("'+kind+'")');
    assert.ok(await page.evaluate(kind=>{
      const pose=reactionPose(reaction.start+(kind==='Friend'?550:1100));
      paintEyes(c,canvas.width,canvas.height,x,y,weights,0,0,pose);
      return reaction.kind===kind && (pose.heart || pose.wink || pose.curious);
    },kind));
  }
  // Exercise both the preview and the full-screen render after closing the panel.
  await page.click('#greetingPreviews button:text-is("Owner")');
  assert.ok(await page.evaluate(()=>{
    const start=reaction.start;
    const hasHearts=elapsed=>{
      const pose=reactionPose(start+elapsed);
      paintEyes(c,canvas.width,canvas.height,1,1,{sad:1,happy:0,grumpy:0,surprise:0},1,0,pose);
      const r=Math.min(canvas.width*.166,canvas.height*.31);
      return [-1,1].every(side=>{
        const size=Math.floor(r*.8);
        const pixels=c.getImageData(canvas.width/2+side*r*1.44-size/2,
          canvas.height/2-size/2,size,size).data;
        let pink=0;
        for(let i=0;i<pixels.length;i+=4){
          if(pixels[i]>190 && pixels[i+1]<155 && pixels[i+2]>45) pink++;
        }
        return pink>size*size*.45;
      });
    };
    const preview=hasHearts(250);
    setConfiguration(false);
    const fullScreen=hasHearts(1100) && hasHearts(4500);
    setConfiguration(true);
    return preview && fullScreen && !reactionPose(start+5500);
  }));
  assert.ok(await page.evaluate(()=>{
    loadGreetings({},'');
    greetingSlots.querySelector('button').click();
    const sample=document.createElement('canvas');
    sample.width=sample.height=128;
    const ctx=sample.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,64,128);
    const points={33:{x:.25,y:.4},263:{x:.75,y:.4},1:{x:.5,y:.6}};
    const now=performance.now();
    for(let i=0;i<3;i++) greetFace(sample,{faceLandmarks:[points]},now+i*400);
    const msg=messages.find(m=>m.startsWith('greetings:'));
    if(!msg) return false;
    const {slot,value}=JSON.parse(msg.slice(10));
    loadGreetings({[slot]:value},'');
    const saved=greetingEnabled && slot==='Owner' && greetingProfiles.Owner.length===3;
    greetFace(sample,null,now+900);
    const missing=matchFeedback.textContent.includes('No face');
    for(let i=0;i<3;i++) greetFace(sample,{faceLandmarks:[points]},now+4000+i*400);
    const inside=matchFeedback.textContent.includes('Owner · 3/3 matched') && reaction?.kind==='Owner';
    reaction=null;
    greetingSlots.querySelector('button').click();
    setConfiguration(false);
    const cancelled=!greetingCapture;
    for(let i=0;i<3;i++) greetFace(sample,{faceLandmarks:[points]},now+3000+i*400);
    const automatic=reaction?.kind==='Owner' && reactionPose(reaction.start+1000).heart===1;
    reaction=null;
    setConfiguration(true);
    loadGreetings({},'');
    return saved && missing && inside && cancelled && automatic && !greetingEnabled;
  }));
  await page.evaluate(()=>loadPersonality(null,false));
  for(const [name,key,time] of [['Thumbs up','joy',500],['Thumbs down','pout',500],
      ['Peace','wink',500],['Hand heart','heart',1200]]){
    await page.click('#handPreviews button:text-is("'+name+'")');
    assert.ok(await page.evaluate(([name,key,time])=>{
      const pose=reactionPose(reaction.start+time);
      paintEyes(c,canvas.width,canvas.height,x,y,weights,0,0,pose);
      return reaction.kind===name && pose[key]>.8;
    },[name,key,time]));
  }
  assert.equal(await page.locator('#affectionScore').textContent(),'15');
  assert.equal(await page.evaluate(()=>messages.some(m=>m.startsWith('memory:'))),false);
  await page.click('#chargePreview');
  assert.deepEqual(await page.evaluate(()=>{
    const start=reaction.start;
    const first=reactionPose(start+500),second=reactionPose(start+970);
    const sparkle=reactionPose(start+1400);
    return [reaction.kind,first.close,first.lift>.2,second.lift>.14,sparkle.bolt,
      sparkle.close,!reactionPose(start+2700)];
  }),['Charge',1,true,true,1,0,true]);
  for(const [button,key] of [['unplug','pout'],['low','tired'],['full','star']]){
    await page.click('#'+button+'Preview');
    assert.ok(await page.evaluate(key=>{
      const pose=reactionPose(reaction.start+1200);
      paintEyes(c,canvas.width,canvas.height,x,y,weights,0,0,pose);
      return pose[key]>.6 && !reactionPose(reaction.start+5000);
    },key));
  }
  for(const [name,key,opacity] of [['Morning','stretch',1],['Afternoon','wink',1],
      ['Evening','lean',.9],['Night','tired',.62]]){
    await page.click('#dayPreviews button:text-is("'+name+'")');
    assert.ok(await page.evaluate(([name,key,opacity])=>{
      const start=reaction.start;
      updateDaytime(start);
      const selected=reaction.previewPeriod===name && Number(canvas.style.opacity)===opacity;
      const pose=reactionPose(start+1000);
      const ended=!reactionPose(start+6001);
      updateDaytime(start);
      return selected && pose[key]>0 && ended && displayPeriod===localPeriod;
    },[name,key,opacity]));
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
    alertsArmed=true;
    recorderMode(true);
    if(!nativeHandler || !alertsArmed) throw Error('Lost monitoring during camera handoff');
    alertsArmed=false;
    await startCamera('environment');
    const bytes=canvas.toDataURL('image/jpeg',.35).split(',')[1];
    nativeFrame(cameraSession-1,bytes);
    nativeFrame(cameraSession,bytes,'test-token');
  });
  await page.waitForFunction(()=>messages.includes('frame:test-token'),null,{timeout:3000});
  assert.ok(await page.evaluate(()=>!!detector && !mirrored && messages.some(m=>m.includes('native back'))));
  await page.click('text=Switch camera');
  assert.ok(await page.evaluate(()=>!mirrored && messages.includes('[Milo] release native') && messages.some(m=>m.includes('native front'))));
  assert.ok(await page.evaluate(()=>{
    const input=document.createElement('canvas');
    input.width=320;input.height=240;
    const ctx=input.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,320,240);
    nativeHandler.draw(input);
    return trackingWidth===320 && pen.getImageData(5,5,1,1).data[0]===255;
  }));
  await page.click('#quality [data-width="192"]');
  assert.equal(await page.evaluate(()=>trackingWidth),192);
  await page.evaluate(()=>{
    window.testFrame=document.createElement('canvas');
    testFrame.width=192;testFrame.height=144;
    const ctx=testFrame.getContext('2d');
    ctx.fillStyle='blue';ctx.fillRect(0,0,96,144);
    ctx.fillStyle='red';ctx.fillRect(96,0,96,144);
    nativeHandler.draw(testFrame);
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
    nativeHandler.draw(testFrame);
    const before=rest.asleep;
    rest.lastMotion=performance.now()-15010;
    nativeHandler.draw(testFrame);
    nativeHandler.draw(testFrame);
    rest.since=performance.now()-3000;
    return [before,rest.asleep,inferences,restPose(performance.now()).close];
  });
  assert.deepEqual(sleeping,[false,true,1,1]);
  await page.waitForTimeout(120);
  if(process.env.SLEEP_SHOT) await page.screenshot({path:process.env.SLEEP_SHOT});
  assert.equal(await page.evaluate(()=>{
    rest.lastMotion=performance.now()-45001;
    nativeHandler.draw(testFrame);
    return rest.standby && preview.hidden && inferences===1;
  }),true);
  await page.waitForTimeout(150);
  const stoppedAt=await page.evaluate(()=>last);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>last),stoppedAt);
  if(process.env.STANDBY_SHOT) await page.screenshot({path:process.env.STANDBY_SHOT});
  const wakeResult=await page.evaluate(()=>{
    const movement=document.createElement('canvas');
    movement.width=192;movement.height=144;
    const ctx=movement.getContext('2d');
    ctx.drawImage(testFrame,0,0);
    ctx.fillStyle='white';ctx.fillRect(26,42,21,38);
    nativeHandler.draw(movement);
    const result=[rest.asleep,inferences,target.x<0,restPose(rest.woke+425).close];
    detector=savedDetector;
    nativeHandler.draw(testFrame);
    return result;
  });
  assert.deepEqual(wakeResult,[false,2,true,.47]);
  assert.ok(await page.evaluate(()=>{
    // A live camera sample with a stationary face must suppress the idle dance.
    const original=detector,prev={...dance};
    detector={detectForVideo:()=>({
      faceLandmarks:[{1:{x:.52,y:.4},10:{y:.3},152:{y:.5},234:{x:.42},454:{x:.61}}],
      faceBlendshapes:[{categories:[]}]
    })};
    tabletMusic(true);
    dance.attentionUntil=-Infinity;
    nativeHandler.draw(testFrame);
    const now=performance.now();
    const watching=dance.attentionUntil>now+2000 && !dancePose(now,50,0);
    tabletMusic(false);
    detector=original;
    Object.assign(dance,prev);
    return watching;
  }));
  await page.waitForFunction(t=>last>t && !rest.standby && !preview.hidden,stoppedAt,{timeout:1500});
  await page.click('text=Flip L/R');
  await page.evaluate(()=>nativeHandler.draw(testFrame));
  assert.ok(await page.evaluate(()=>pen.getImageData(10,10,1,1).data[0]>200));
  await page.click('text=Rotate');
  await page.evaluate(()=>nativeHandler.draw(testFrame));
  assert.equal(await page.evaluate(()=>preview.height),640);
  await page.evaluate(()=>{stopCamera();setConfiguration(false)});
  // A non-speech transient must wake Milo before the keyword worker loads.
  assert.deepEqual(await page.evaluate(()=>{
    stopCue();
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
    // Exercise legacy short commands with hands-free dictation disabled.
    rest.asleep=false;
    setConfiguration(false);
  });
  await page.evaluate(()=>{
    setConfiguration(true);
    inputLevel(-30);
  });
  assert.equal(await page.locator('#db').textContent(),'-30 dBFS');
  await page.evaluate(()=>meterStatus());
  assert.equal(await page.locator('#musicSense').textContent(),'Playback idle');
  await page.evaluate(()=>tabletMusic(true));
  assert.match(await page.locator('#musicSense').textContent(),/Tablet audio/);
  await page.evaluate(()=>tabletMusic(false));
  assert.equal(await page.locator('#musicSense').textContent(),'Playback idle');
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
  assert.ok(await page.evaluate(()=>{
    if(listening) listenButton.click();
    stopCue();
    armVoice(true);
    rest.asleep=rest.standby=true;
    wakeGuard=0;
    wasSleeping=true;
    callAt=-Infinity;
    soundActivity();
    voiceFrame(performance.now());
    if(echoUntil>performance.now()) return false;
    window.quietWakeUntil=0;
    const before=messages.filter(m=>m==='planner:wake').length;
    keywordWorker.onmessage({data:'wake'});
    keywordWorker.onmessage({data:'wake'});
    const once=messages.filter(m=>m==='planner:wake').length===before+1;
    dictating(true);
    inputLevel(-28);
    const t=document.createElement('canvas').getContext('2d');
    drawListening(t,300,150,300,16);
    const visible=t.getImageData(0,0,300,150).data.some(n=>n);
    checkRest(performance.now()+20000,[]);
    const awake=!rest.asleep && !rest.standby;
    dictating(false);
    thinking(true);
    drawListening(t,300,150,400,16);
    thinking(false);
    armVoice(false);
    return awake && once && visible && !listening;
  }));
  await page.evaluate(()=>{if(listening)listenButton.click();callAt=-Infinity;callMilo()});
  await page.waitForFunction(()=>!rest.asleep && Number.isFinite(searchStart),null,{timeout:2500});
  assert.equal(await page.evaluate(()=>search(searchStart+400)&&target.x>.6&&search(searchStart+1200)&&target.x<-.6),true);
  assert.deepEqual(await page.evaluate(()=>{
    pauseKeyword();
    return [micOn,keywordReady,keywordWorker];
  }),[false,false,null]);
  await page.evaluate(()=>micStatus('Mic on'));
  await page.waitForFunction(()=>keywordReady,null,{timeout:5000});
  await page.evaluate(()=>pauseKeyword());
  assert.equal(await page.locator('#cueToggle').textContent(),'Audio on');
  await page.click('#voiceSamples summary');
  assert.equal(await page.locator('#voiceSamples button').count(),20);
  await page.click('#voiceSamples button:text-is("Angry")');
  await page.waitForFunction(()=>cueAudio?.src===cueURLs.get('grumpy') && cueAudio.currentTime>.02,null,{timeout:2500});
  assert.ok(await page.evaluate(()=>{
    const previous=cueAudio;
    tabletMusic(true);
    cuePreview.click();
    const silent=previous.paused && !cueAudio && cuePrefs.on;
    tabletMusic(false);
    return silent;
  }));
  await page.click('#voiceSamples button:text-is("Happy")');
  await page.waitForFunction(()=>cueAudio?.src===cueURLs.get('happy') && cueAudio.currentTime>.02,null,{timeout:2500});
  await page.click('#voiceSamples summary');
  await page.click('#cuePreview');
  await page.waitForFunction(()=>cueAudio && !cueAudio.paused && cueAudio.currentTime>.02,null,{timeout:2500});
  await page.click('#cueToggle');
  assert.ok(await page.evaluate(()=>!cueAudio && !cuePrefs.on));
  await page.click('#cueToggle');
  await page.evaluate(()=>{stopCue();window.nativeReactions=true;messages.length=0});
  // A wake tap must not also cycle through moods or become an angry poke.
  const beforeTap=await page.evaluate(()=>{
    setConfiguration(false);
    reaction=null;
    rest.asleep=rest.standby=true;
    rest.since=performance.now()-35000;
    voiceFrame(performance.now());
    messages.length=0;
    return demo;
  });
  await page.mouse.click(315,230);
  await page.waitForFunction(()=>messages.some(m=>m.startsWith('cue:wake:')),null,{timeout:1500});
  assert.deepEqual(await page.evaluate(()=>[
    demo,rest.asleep,rest.standby,restPose(rest.woke+425).close,
    restPose(rest.woke+820).close,restPose(rest.woke+900).lift>0,
    restPose(rest.woke+1700).close>.8,!restPose(rest.woke+wakeDuration),
    messages.filter(m=>m.startsWith('cue:') && !m.startsWith('cue::')).length
  ]),[beforeTap,false,false,.47,1,true,true,true,1]);
  await page.evaluate(()=>{reaction=null;rest.asleep=rest.standby=true});
  await page.mouse.move(270,110);
  await page.mouse.down();
  await page.mouse.move(310,110);
  await page.waitForTimeout(290);
  await page.mouse.move(420,115);
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(()=>[reaction?.kind,rest.asleep,rest.standby]),['Pet',false,false]);
  await page.mouse.move(360,340);
  await page.mouse.down();
  for(const x of [455,360,455]) await page.mouse.move(x,340);
  await page.mouse.up();
  assert.equal(await page.evaluate(()=>reaction?.kind),'Tickle');
  await page.waitForFunction(()=>messages.some(m=>/^cue:(giggle|laugh):/.test(m)),null,{timeout:1500});
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(()=>messages.filter(m=>/^cue:(giggle|laugh):/.test(m)).length),1);
  assert.ok(await page.evaluate(()=>{
    const saved=feelings;
    feelings={...saved,happiness:0,energy:65};
    const idle=expressMood({smile:0,lift:0},performance.now());
    feelings=saved;
    return !moods.includes('grumpy') && !idle.annoyed && idle.feeling==='calm';
  }));
  for(let i=0;i<3;i++) await page.mouse.click(250,275);
  assert.equal(await page.evaluate(()=>reaction?.kind),'Poke');
  await page.waitForFunction(()=>messages.some(m=>m.startsWith('cue:grumpy:')),null,{timeout:1500});
  assert.ok(await page.evaluate(()=>!reactionPose(reaction.last+2000)));
  assert.ok(await page.evaluate(()=>{
    setConfiguration(true);
    return Number(document.getElementById('affectionScore').textContent)>=24 &&
      messages.filter(m=>m.startsWith('memory:')).length===3;
  }));
  await page.click('#resetMemory');
  assert.ok(await page.evaluate(()=>!messages.includes('memory:reset')));
  await page.click('#resetMemory');
  assert.ok(await page.evaluate(()=>{
    if(!messages.includes('memory:reset')) return false;
    memoryResult(true,true);
    const reset=feelings.affection===15 && moodTitle.textContent==='Calm';
    setConfiguration(false);
    return reset;
  }));
  for(const [i,name] of ['ort','ortLoader','ortWasm','sface'].entries()){
    await page.evaluate(([i,bytes])=>identityChunks[i].push(bytes),
      [i,fs.readFileSync('generated/'+name+'.milodata','base64')]);
  }
  await page.evaluate(()=>startIdentity());
  await page.waitForFunction(()=>sfaceReady || !sface,null,{timeout:30000});
  assert.ok(await page.evaluate(()=>sfaceReady),await page.locator('#recognitionLine').textContent());
  if(process.env.SFACE_FIXTURE){
    await page.evaluate(async bytes=>{
      const image=new Image();
      image.src='data:image/jpeg;base64,'+bytes;
      await image.decode();
      window.testFace=document.createElement('canvas');
      testFace.width=320;testFace.height=240;
      const width=320,height=width*image.height/image.width;
      testFace.getContext('2d').drawImage(image,0,0,width,height);
      setConfiguration(true);
      enabled=true;trackingWidth=320;manualUntil=0;reaction=null;searchStart=-Infinity;
      loadGreetings({},'');
      messages.length=0;
      startGreetingCapture('Owner');
      window.testSamples=setInterval(()=>detector.detectForVideo(testFace,performance.now()),175);
    },fs.readFileSync(process.env.SFACE_FIXTURE,'base64'));
    await page.waitForFunction(()=>messages.some(m=>m.startsWith('greetings:')) || !greetingCapture,null,{timeout:22000});
    assert.ok(await page.evaluate(()=>{
      const msg=messages.find(m=>m.startsWith('greetings:'));
      if(!msg) return false;
      const {value}=JSON.parse(msg.slice(10));
      loadGreetings({Owner:value},'');
      const ctx=testFace.getContext('2d');
      ctx.fillStyle='rgba(30,30,30,.16)';
      ctx.fillRect(0,0,320,240);
      return value.length===1537;
    }),await page.locator('#matchFeedback').textContent());
    await page.waitForFunction(()=>reaction?.kind==='Owner',null,{timeout:8000});
    console.info('SFace test portrait',await page.locator('#recognitionLine').textContent());
    await page.evaluate(()=>{
      clearInterval(testSamples);
      enabled=false;
      loadGreetings({},'');
      setConfiguration(false);
    });
  }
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
  current.event({playing:false,isBuffering:true});
  assert.equal(state.playing,false);
  current.event({playing:true});
  assert.equal(state.playing,true);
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
