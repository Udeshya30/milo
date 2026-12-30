// The preview is populated only while visible.
const panel=document.createElement('aside');
panel.hidden=false;
panel.innerHTML=`
<style>
aside{position:fixed;inset:0 0 0 auto;width:25%;box-sizing:border-box;padding:1.05vw;
background:#0b131d;color:#f6fafc;font:500 min(1.45vw,3.4vh) system-ui;
display:flex;flex-direction:column;justify-content:center;gap:1vh;user-select:none}
aside[hidden]{display:none}
aside *{background:transparent}
aside header,aside footer,aside nav{display:flex;justify-content:space-between;align-items:center}
aside header{font-weight:700}
aside footer{align-items:stretch;flex-direction:column;gap:1.5vh}
aside section{display:flex;gap:.5vw}
aside section button{flex:1;padding:.6em .1em}
aside small{font-size:1em;color:#89a7bf}
aside canvas[hidden]{display:none}
aside canvas{width:100%;max-height:27vh;object-fit:contain;border-radius:8px}
aside button{color:inherit;font:inherit;padding:.45em .85em;border:1px solid #456075;border-radius:2em}
aside output{color:#ccdae6}
</style>
<header>Milo · Debug 13<button>Close</button></header>
<small>Camera off</small>
<section><button id="switch" disabled>Switch camera</button><button id="flip">Flip L/R</button><button id="rotate" hidden>Rotate</button></section>
<canvas width="480" height="270"></canvas>
<nav><span style="color:#62f1cf">□ Face</span><span style="color:#ffbd55">● Motion</span><span>⊕ Gaze</span></nav>
<output>Camera off</output>
<button id="retry" hidden>Retry camera</button>
<section><button id="mic">Starting mic</button></section>
<footer><span>Touch only</span><section><button>Blinks on</button><button id="wink">Wink</button><button id="shh">Shh</button><button>Freeze eyes</button></section></footer>`;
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
function toggleDebug(){
  panel.hidden=!panel.hidden;
  if(panel.hidden){
    pen.clearRect(0,0,preview.width,preview.height);
    if(frozen) freezeButton.click();
  }
  resize();
}
panel.querySelector('header button').onclick=toggleDebug;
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
  const mode=performance.now()-searchStart<3400?'Searching':manual?'Touch':tracked?source:'Idle';
  statusLine.textContent=mode+'  ·  '+target.mood+'  ·  '+Math.round(rate)+' samples/s';
  if(detector) modelLine.textContent=reaction?'Gesture · '+reaction.kind:'Face ready · '+handStatus;
}
