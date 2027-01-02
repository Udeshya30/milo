// The preview is populated only while visible.
const panel=document.createElement('aside');
panel.hidden=true;
panel.innerHTML=`
<style>
aside{position:fixed;inset:0 0 0 auto;width:40%;box-sizing:border-box;padding:0 1.7vw 1.7vw;border-left:1px solid #22384a;
background:#0b131d;color:#f6fafc;font:500 min(1.45vw,3.4vh) system-ui;
display:flex;flex-direction:column;gap:1.2vh;overflow-y:auto;touch-action:pan-y;user-select:none}
aside[hidden]{display:none}
aside *{background:transparent;flex-shrink:0;touch-action:pan-y}
aside div{white-space:nowrap;text-overflow:ellipsis;color:#62f1cf}
aside header,aside footer,aside nav,aside article{display:flex;justify-content:space-between;align-items:center}
aside header{font-weight:700;font-size:1.32em;position:sticky;top:0;z-index:1;background:#0b131d;padding:1.6vh 0;border-bottom:1px solid #233546}
aside header button{font-size:.78em;background:#70e6d0;color:#001e21}
aside h2{font:700 .85em system-ui;color:#8aaabd;letter-spacing:.14em;text-transform:uppercase;margin-top:1.4vh}
aside section button,aside button{background:#142537;border-radius:12px;padding:.72em .3em;border:1px solid #2c485c}
aside button:active{background:#235670}
aside .feeling{display:grid;grid-template-columns:6em 1fr 2em;align-items:center;gap:.8em}
aside .feeling b{text-align:right;font-variant-numeric:tabular-nums}
aside .feeling i{background:#25394d;height:.52em;border-radius:1em}
aside .feeling em{display:block;height:100%;border-radius:1em;transition:width .35s ease}
#reactionMode button[aria-pressed=true],#feeds button[aria-pressed=true],#quality button[aria-pressed=true]{background:#15524f;border-color:#67e6c9;color:#cbfff6}
#lifeControls section{display:grid;grid-template-columns:repeat(3,1fr);gap:.42em;overflow:visible}
#lifeControls h2{margin:1.3em 0 .55em}
#lifeControls button{padding:.65em .18em}
#lifeControls button[aria-pressed=true]{background:#15524f;color:#cbfff6;border-color:#67e6c9}
#stopPreview{order:-1;background:#482535;color:#ffcbda;border-color:#97445e}
#stopPreview[hidden]{display:none}
aside #alerts{color:#7df3d2}

aside footer{align-items:stretch;flex-direction:column;gap:1.5vh}
aside section{display:flex;gap:.5vw}
aside section button{flex:1;padding:.43em .1em}
aside small{font-size:1em;color:#89a7bf}
aside canvas[hidden]{display:none}
aside canvas{width:100%;max-height:25vh;object-fit:contain;border-radius:8px}
aside button{color:inherit;font:inherit}
#meter{background:#233546;height:1.35vh;border-radius:1vh}
#level{height:100%;background:linear-gradient(90deg,#38bdc9,#63efb4 70%,#ffbc55);transform-origin:left;transform:scaleX(0);transition:transform 90ms linear}
#voiceSamples{overflow:visible}
#lifeControls summary,#voiceSamples summary{color:#96e8db;padding:.45em 0}
#voiceSamples section{display:grid;grid-template-columns:repeat(3,1fr);gap:.4em;padding:.35em 0}
#voiceSamples button{font-size:.92em}
#musicSense{background:#112537;padding:.55em .7em;border-radius:.6em;color:#b5c9da}
#voiceTrace{display:grid;gap:.45em;padding:.75em;border:1px solid #265265;border-radius:12px;background:#0d202e}
#voiceTrace div,#voiceTrace small{white-space:normal;overflow-wrap:anywhere;line-height:1.35}
#voiceTrace #voiceResult{color:#e6f3fa}
#voiceTrace #voiceStage[data-error=true]{color:#ffac9f}
#voiceTrace button[hidden]{display:none}
#speech{color:#aec6db;font-size:.94em}
aside output{color:#ccdae6}
</style>
<header>Configuration<button>Close</button><button id="stopPreview" hidden>Stop preview</button></header>
<section id="feeds" aria-label="Camera, microphone and reaction sounds">
<button id="cameraToggle" disabled>Camera</button><button id="mic">Starting mic</button><button id="cueToggle">Audio on</button>
</section>
<section id="reactionMode" aria-label="Reaction audio">
<button id="soundsMode">Sounds</button><button id="spokenMode">Voice</button>
</section>
<div id="voiceTrace">
<article><strong>Voice diagnostics</strong><small>Preview only</small></article>
<article><span id="input">Waiting for mic</span><small id="db">— dBFS</small></article>
<div id="meter"><div id="level"></div></div>
<div id="speech">Loading speech…</div>
<div id="heard">Last match · —</div>
<small id="voiceMode">Checking assistant…</small>
<div id="voiceStage" role="status">Tap Test voice and wait for Listening.</div>
<div id="voiceText"></div>
<div id="voiceResult"></div>
<small id="voiceTiming"></small>
<section><button id="armSpeech" hidden>Enable hands-free</button><button id="voiceSend" hidden>Send now</button><button id="voiceTest">Test voice</button><button id="voiceOff" hidden>Disable voice</button><button id="clearTrace">Clear</button></section>
<small>Text appears after a pause. No tasks are saved here.</small>
</div>
<small id="feedHint">Camera off stops tracking and Telegram monitoring.</small>
<small id="motionStatus">Device motion · Checking</small>
<details id="lifeControls"><summary>Animation previews</summary>
<small>Tap to play or replay. Audio controls all reactions.</small></details>
<strong id="musicSense">Playback idle</strong>
<button id="aiSettings">AI settings</button>
<button id="taskSettings">Telegram · Tasks</button>
<button id="alerts">Telegram · Off</button>
<button id="stopAll" hidden>Stop all monitoring</button>
<details id="displaySettings"><summary>Display &amp; weather</summary>
<section id="visibilityButtons"><button data-option="clock">Clock</button><button data-option="date">Date</button><button data-option="battery">Bolt</button></section>
<section><button data-option="weather">Weather</button><button data-option="reactions">Weather reactions</button></section>
<small>Open-Meteo receives your city search or approximate coordinates for weather.</small>
<section><input id="cityName" placeholder="City name" aria-label="City name" maxlength="80" autocomplete="off"><button id="citySearch">Search</button></section>
<div id="cityResults"></div>
<button id="locateWeather">Use device location</button>
<small id="locationLabel"></small><small id="weatherStatus"></small>
<section><button id="weatherRefresh">Refresh</button><button id="clearWeather">Clear location</button></section>
<small>Weather by Open-Meteo · Cities by GeoNames</small>
</details>
<h2>Camera & tracking</h2>
<small id="cameraLabel">Camera off</small>
<section><button id="switch" disabled>Switch camera</button><button id="flip">Flip L/R</button><button id="rotate" hidden>Rotate</button></section>
<canvas width="480" height="270"></canvas>
<nav><span style="color:#62f1cf">□ Face</span><span style="color:#ffbd55">● Motion</span><span>⊕ Gaze</span></nav>
<output>Camera off</output>
<section id="quality"><button data-width="192">Light · 192×144</button><button data-width="320" aria-pressed="true">Detail · 320×240</button></section>
<small id="feedStats">Waiting for frames</small>
<small id="inferenceStats"></small>
<button id="retry" hidden>Retry camera</button>
<h2>Mood · <span id="moodTitle">Calm</span></h2>
${[['Happiness','#ffd06e'],['Energy','#62ebbc'],['Curiosity','#7abfff'],['Affection','#ff8bb6']].map(([label,color])=>{
  const id=label.toLowerCase();
  return '<article class="feeling"><span>'+label+'</span><i><em id="'+id+'Bar" style="background:'+color+'"></em></i><b id="'+id+'Score"></b></article>';
}).join('')}
<small id="memoryNote">Loading memory…</small>
<button id="resetMemory">Reset mood and affection</button>
<h2>Hand gestures</h2>
<small id="handFeedback">Show a hand to the camera</small>
<h2>Face greetings · Experimental</h2>
<small>Learn one consenting person at a time. Samples stay here. Matches can be wrong. Turn off sharing for privacy.</small>
<small id="recognitionLine">Face recognition available on demand</small>
<small id="matchFeedback" style="color:#7df3d2">Checking profiles…</small>
<article id="greetingSlots" style="display:grid;gap:1vh"></article>
<small id="greetingStatus"></small>
<h2>Reaction audio</h2>
<section><button id="cueVolume">Volume 65%</button><button id="cuePreview">Try giggle</button></section>
<details id="voiceSamples"><summary>Preview reactions</summary><section></section></details>
<h2>Voice & music</h2>
<section><button id="listen">Listen</button><button id="nameSound">My-lo</button><button id="choose">Songs</button></section>
<div id="track">Songs · Select local audio</div>
<section><button id="previous">Prev</button><button id="play">Play</button><button id="next">Next</button></section>
<h2>Expressions</h2>
<footer><span>Touch only</span><section><button>Blinks on</button><button>Freeze eyes</button></section></footer>
<h2>Access</h2>
<button id="changePass">Change password</button><small>Milo by Udeshya Kumar</small>`;
document.body.append(panel);
const preview=panel.querySelector('canvas');
const pen=preview.getContext('2d');
const statusLine=panel.querySelector('output');
const modelLine=panel.querySelector('footer span');
const blinkButton=panel.querySelector('footer button');
let blinks=true, frozen=false;
let winkSide=-1;
function wink(){
  if(frozen) freezeButton.click();
  const now=performance.now();
  wake(now);
  reaction={kind:'Wink',start:now,side:winkSide};
  winkSide*=-1;
  blinkAt=now+3500;
}
let trackingWidth=320;
const modelTimes={};
const feedStats=document.getElementById('feedStats');
const inferenceStats=document.getElementById('inferenceStats');
let fpsSince=0,draws=0,drawFps=0,nextStats=0;
function measureModel(name,ms){
  if(!Number.isFinite(ms)) return;
  const now=performance.now(),old=modelTimes[name];
  modelTimes[name]={time:now,ms:old && now-old.time<2000?old.ms*.8+ms*.2:ms};
}
function measureDrawing(now){
  if(!fpsSince || now-fpsSince>2100){fpsSince=now;draws=0}
  if(now-fpsSince>=1000){
    drawFps=Math.round(1000*draws/(now-fpsSince));
    draws=0;fpsSince=now;
  }
  draws++;
}
function updatePerformance(video){
  const now=performance.now();
  if(now<nextStats && !rest.asleep) return;
  nextStats=now+500;
  const duration=name=>{
    const entry=modelTimes[name];
    return entry && !rest.asleep && now-entry.time<1800?Math.round(entry.ms)+' ms':'—';
  };
  feedStats.textContent='Feed '+(video.videoWidth||video.width)+'×'+(video.videoHeight||video.height)+
    ' · Eyes '+(rest.standby?'standby':(drawFps||'…')+' FPS')+' · '+handStatus;
  inferenceStats.textContent='Inference · Face '+duration('face')+' · Hands '+duration('hand');
}
for(const button of document.querySelectorAll('#quality button')){
  button.onclick=()=>{
    const width=Number(button.dataset.width);
    if(width===trackingWidth) return;
    if(alertsArmed || broadcast || snapshotUntil>performance.now()){
      feedStats.textContent='Stop monitoring before switching quality.';
      nextStats=performance.now()+4000;
      return;
    }
    trackingWidth=width;
    for(const option of button.parentNode.children) option.setAttribute('aria-pressed',String(option===button));
    if(enabled && nativeHandler) window.startCamera(facing);
  };
}
const handFeedback=document.getElementById('handFeedback');
function showHandSign(count,sign,stable,score){
  if(panel.hidden) return;
  const via=score==null?' · rules':' · AI '+Math.round(score*100)+'%';
  handFeedback.textContent=sign ? sign+via+(stable?' · recognized':' · hold steady') :
    count ? count+(count===1?' hand':' hands')+' in view · hold a sign' : 'No hands in view';
}
const freezeButton=panel.querySelector('footer button:last-child');
freezeButton.onclick=()=>{
  frozen=!frozen;
  freezeButton.textContent=frozen?'Resume':'Freeze eyes';
};
const armSpeech=document.getElementById('armSpeech');
armSpeech.onclick=()=>report('planner:armVoice');
const voiceSend=document.getElementById('voiceSend');
voiceSend.onclick=()=>report('planner:finishTest');
const voiceTest=document.getElementById('voiceTest');
const voiceOff=document.getElementById('voiceOff');
const voiceStage=document.getElementById('voiceStage');
const voiceText=document.getElementById('voiceText');
const voiceResult=document.getElementById('voiceResult');
const voiceTiming=document.getElementById('voiceTiming');
let traceClock=null;
function clearTrace(){
  voiceSend.hidden=true;
  traceClock=null;
  voiceTiming.textContent='';
  voiceStage.textContent='Tap Test voice and wait for Listening.';
  voiceStage.dataset.error='false';
  voiceText.textContent=voiceResult.textContent='';
  voiceTest.textContent='Test voice';
  voiceTest.dataset.busy='false';
  document.getElementById('clearTrace').disabled=false;
  document.getElementById('heard').textContent='Last match · —';
}
window.voiceTrace=({mode,enabled,stage,transcript,result,error,busy,step,canSend,canArm})=>{
  if(panel.hidden) return;
  if(canSend!==undefined || step || busy===false) voiceSend.hidden=!canSend;
  if(step || busy===false){
    const now=performance.now();
    if(step==='Mic'){
      traceClock=null;
      voiceTiming.textContent='';
    }
    if(traceClock){
      voiceTiming.textContent+=(voiceTiming.textContent?' · ':'')+traceClock.step+' '+((now-traceClock.start)/1000).toFixed(1)+'s';
    }
    traceClock=step?{step,start:now}:null;
  }
  if(canArm!==undefined) armSpeech.hidden=!canArm;
  if(mode!==undefined) document.getElementById('voiceMode').textContent=mode;
  if(enabled!==undefined) voiceOff.hidden=!enabled;
  if(stage!==undefined){
    voiceStage.textContent=stage;
    voiceStage.dataset.error=String(!!error);
  }
  if(transcript!==undefined) voiceText.textContent=transcript?'Heard “'+transcript+'”':'';
  if(result!==undefined) voiceResult.textContent=result;
  if(busy!==undefined){
    voiceTest.textContent=busy?'Cancel':'Test voice';
    voiceTest.dataset.busy=String(busy);
    document.getElementById('clearTrace').disabled=busy;
    voiceOff.disabled=busy;
  }
};
voiceTest.onclick=()=>report(voiceTest.dataset.busy==='true'?'planner:stopTest':'planner:test');
voiceOff.onclick=()=>report('planner:voiceOff');
document.getElementById('clearTrace').onclick=()=>{clearTrace();report('planner:clearTest')};
window.setConfiguration=open=>{
  if(panel.hidden===open) resetGreetingTest();
  panel.hidden=!open;
  life.current=null;
  confirmUntil=0;
  if(open) refreshMood();
  panel.scrollTop=0;
  if(!open){
    clearTrace();
    window.stopVoiceTour?.();
    document.getElementById('cityName').blur();
    cancelGreeting();
    if(reaction?.previewPeriod) reaction=null;
    pen.clearRect(0,0,preview.width,preview.height);
    if(frozen) freezeButton.click();
  }
  resize();
};
function requestConfiguration(){
  if(panel.hidden) report('config:request');
  else{
    window.setConfiguration(false);
    report('config:lock');
  }
}
panel.querySelector('header button').onclick=requestConfiguration;
document.getElementById('changePass').onclick=()=>report('config:change');
document.getElementById('stopAll').onclick=()=>report('alerts:stop');
blinkButton.onclick=()=>{
  blinks=!blinks;
  blinkButton.textContent=blinks?'Blinks on':'Blinks off';
  blinkAt=performance.now()+3500;
};
function showSample(video,face,regions,source,rate){
  if(panel.hidden) return;
  updatePerformance(video);
  if(rest.standby){
    if(!preview.hidden) pen.clearRect(0,0,preview.width,preview.height);
    preview.hidden=true;
    statusLine.textContent='Standby · motion'+(micOn?' + sound':'');
    modelLine.textContent='Tracking paused';
    return;
  }
  preview.hidden=false;
  const w=preview.width,h=Math.round(w*(video.videoHeight||video.height)/(video.videoWidth||video.width));
  if(preview.height!==h) preview.height=h;
  pen.save();
  if(mirrored){
    pen.translate(w,0);
    pen.scale(-1,1);
  }
  pen.drawImage(video,0,0,w,h);
  pen.restore();
  pen.lineWidth=3;
  if(face){
    pen.strokeStyle='#62f1cf';
    pen.strokeRect((screenX(face.x)-face.rx)*w,(face.y-face.ry)*h,2*face.rx*w,2*face.ry*h);
  }
  pen.fillStyle='#ffbd55';
  for(const p of regions){
    pen.beginPath();
    pen.arc(screenX(p.x)*w,p.y*h,5,0,Math.PI*2);
    pen.fill();
  }
  if(!handDetector || rest.asleep) handFeedback.textContent=rest.asleep?'Paused during sleep':handStatus;
  if(rest.asleep){
    statusLine.textContent='Asleep · motion'+(micOn?' + sound':'');
    modelLine.textContent='Face tracking paused';
    return;
  }
  if(!detector && modelLine.textContent.endsWith('paused')) modelLine.textContent='Motion tracking';
  const manual=touching || performance.now()<manualUntil;
  const tracked=!manual && target.point && performance.now()<until;
  const gx=w*(tracked?screenX(target.point.x):.5+x/3.3);
  const gy=h*(tracked?target.point.y:.5+y/3);
  pen.beginPath();
  pen.arc(gx,gy,13,0,2*Math.PI);
  pen.moveTo(gx-20,gy);pen.lineTo(gx+20,gy);
  pen.moveTo(gx,gy-20);pen.lineTo(gx,gy+20);
  pen.lineWidth=5;pen.strokeStyle='#0009';pen.stroke();
  pen.lineWidth=2.5;pen.strokeStyle='#fff';pen.stroke();
  const mode=listening?'Listening':performance.now()-searchStart<3400?'Searching':manual?'Touch':tracked?source:'Idle';
  statusLine.textContent=mode+'  ·  '+target.mood+'  ·  '+Math.round(rate)+' samples/s';
  if(detector) modelLine.textContent=reaction?'Gesture · '+reaction.kind:'Face ready · '+handStatus;
}

document.getElementById('aiSettings').onclick=()=>report('planner:ai');
document.getElementById('taskSettings').onclick=()=>report('planner:settings');
