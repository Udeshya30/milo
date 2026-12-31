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
#speech{color:#aec6db;font-size:.94em}
aside output{color:#ccdae6}
</style>
<header>Configuration<button>Close</button></header>
<button id="alerts">Telegram · Off</button>
<button id="stopAll" hidden>Stop all monitoring</button>
<h2>Camera & tracking</h2>
<small>Camera off</small>
<section><button id="switch" disabled>Switch camera</button><button id="flip">Flip L/R</button><button id="rotate" hidden>Rotate</button></section>
<canvas width="480" height="270"></canvas>
<nav><span style="color:#62f1cf">□ Face</span><span style="color:#ffbd55">● Motion</span><span>⊕ Gaze</span></nav>
<output>Camera off</output>
<button id="retry" hidden>Retry camera</button>
<h2>Voice & music</h2>
<section><button id="mic">Starting mic</button><button id="listen">Listen</button><button id="nameSound">My-lo</button><button id="choose">Songs</button></section>
<article><span id="input">Waiting for mic</span><small id="db">— dBFS</small></article>
<div id="meter"><div id="level"></div></div>
<div id="speech">Loading speech…</div>
<div id="heard">Last match · —</div>
<div id="track">Songs · Select local audio</div>
<section><button id="previous">Prev</button><button id="play">Play</button><button id="next">Next</button></section>
<h2>Expressions</h2>
<footer><span>Touch only</span><section><button>Blinks on</button><button id="wink">Wink</button><button id="shh">Shh</button><button>Freeze eyes</button></section></footer>
<h2>Access</h2>
<button id="changePass">Change password</button>`;
document.body.append(panel);
const preview=panel.querySelector('canvas');
const pen=preview.getContext('2d');
const statusLine=panel.querySelector('output');
const modelLine=panel.querySelector('footer span');
const blinkButton=panel.querySelector('footer button');
let blinks=true, frozen=false;
let winkSide=-1;
document.getElementById('wink').onclick=()=>{
  if(frozen) freezeButton.click();
  const now=performance.now();
  wake(now);
  reaction={kind:'Wink',start:now,side:winkSide};
  winkSide*=-1;
  blinkAt=now+3500;
};
document.getElementById('shh').onclick=()=>{
  if(frozen) freezeButton.click();
  const now=performance.now();
  wake(now);
  manualUntil=now;
  reactTo('Shh',now);
};
const freezeButton=panel.querySelector('footer button:last-child');
freezeButton.onclick=()=>{
  frozen=!frozen;
  freezeButton.textContent=frozen?'Resume':'Freeze eyes';
};
window.setConfiguration=open=>{
  panel.hidden=!open;
  panel.scrollTop=0;
  if(!open){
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
