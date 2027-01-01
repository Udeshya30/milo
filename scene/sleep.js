// Use camera time, not face detections. A still face can sleep too.
const quietPeriod=15000;
const standbyAfter=45000;
const rest={asleep:false,standby:false,lastMotion:null,since:0,woke:-Infinity,depth:0};
function easeSleep(t){
  const u=Math.max(0,Math.min(1,t));
  return u*u*(3-2*u);
}
function wake(now){
  rest.lastMotion=now;
  if(!rest.asleep) return;
  rest.depth=easeSleep((now-rest.since)/1050);
  rest.woke=now;
  rest.asleep=rest.standby=false;
  resumeDrawing();
  blinkAt=now+3400;
  report('[Milo] awake');
}
function checkRest(now,regions){
  if(playbackActive(now) || listening || regions.length || touching || frozen || now<manualUntil || reaction || rest.lastMotion===null){
    wake(now);
  }else if(!rest.asleep && now-rest.lastMotion>=quietPeriod){
    rest.asleep=true;
    rest.since=now;
    target={x:0,y:0,mood:'neutral'};
    until=now;
    if(keywordReady) keywordWorker.postMessage('reset');
    report('[Milo] sleeping');
  }else if(rest.asleep && !rest.standby && now-rest.lastMotion>=standbyAfter){
    rest.standby=true;
    report('[Milo] standby');
  }
}
function restPose(now,state=rest){
  const elapsed=now-state.woke;
  if(!state.asleep && elapsed>=540) return;
  const close=state.asleep?easeSleep((now-state.since)/1050):
    state.depth*(1-easeSleep(elapsed/255));
  const pop=state.asleep?0:state.depth*Math.sin(Math.PI*easeSleep(elapsed/540));
  return {close,smile:0,lift:close*(-.115+.035*Math.sin((now-state.since)*.0023))+.077*pop};
}

// Rounded vector strokes keep the drifting Zs sharp at any display density.
function drawSleep(c,w,h,now,state=rest){
  const fade=state.asleep?1:1-easeSleep((now-state.woke)/170);
  if(!fade) return;
  const r=Math.min(w*.166,h*.31);
  for(let i=0;i<3;i++){
    const age=now-state.since-700-i*820;
    if(age<0) continue;
    const t=(age%2460)/2460;
    const size=r*(.11+.13*t);
    c.save();
    c.globalAlpha=fade*easeSleep(t*5)*easeSleep((1-t)*4);
    c.translate(w/2+r*(1.72+.73*t+.065*Math.sin(7*t)),h/2-r*(.16+1.02*t));
    c.rotate(-.14+.12*Math.sin(5*t));
    c.scale(size,size);
    c.strokeStyle=i===1?'#72e5df':'#dafaff';
    c.lineWidth=.22;
    c.lineJoin=c.lineCap='round';
    c.beginPath();
    c.moveTo(-.39,-.46);c.lineTo(.39,-.46);
    c.lineTo(-.39,.46);c.lineTo(.39,.46);
    c.stroke();
    c.restore();
  }
}
