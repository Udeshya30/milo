// Use camera time, not face detections. A still face can sleep too.
const wakeDuration=2100;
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
  if(playbackActive(now) || listening || window.capturingTask || window.voiceThinking || regions.length || touching || frozen || now<manualUntil || reaction || rest.lastMotion===null){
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
  if(!state.asleep && elapsed>=wakeDuration) return;
  // Keep the same breathing phase across the first waking frame.
  const breath=Math.sin((now-state.since)*.00185);
  const drift=-.14+.082*breath;
  if(state.asleep){
    const close=easeSleep((now-state.since)/1050);
    return {close,smile:0,lift:close*drift,lean:.038*close*breath,stretch:.04*close*breath};
  }
  // Peek, squeeze shut with the stretch, then open and blink away the sleep.
  const depth=state.depth;
  const peek=lidCycle(elapsed-70,350,115,235);
  const stretch=lidCycle(elapsed-440,480,100,620);
  const open=easeSleep((elapsed-850)/680);
  const flutter=lidCycle(elapsed-1570,115,45,245);
  const drowsy=depth*(1-easeSleep((elapsed-900)/1200));
  const settle=lidCycle(elapsed-1230,370,65,430);
  return {
    close:depth*((1-.53*peek)*(1-open)+.89*flutter),
    smile:.28*depth*settle,
    lift:depth*(drift*(1-open)+.32*stretch-.048*settle),
    lean:depth*(.038*breath*(1-open)-.09*peek+.045*stretch),
    stretch:depth*(.04*breath*(1-open)+.13*stretch),
    tired:.48*drowsy*peek+.42*drowsy*open,roundLids:true,
    curious:.48*depth*peek
  };
}

// Rounded vector strokes keep the drifting Zs sharp at any display density.
function drawSleep(c,w,h,now,state=rest){
  const fade=state.asleep?1:1-easeSleep((now-state.woke)/430);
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
