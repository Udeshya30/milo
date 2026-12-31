const canvas=document.querySelector('canvas');
canvas.style.transition='opacity 850ms ease';
const c=canvas.getContext('2d',{alpha:false});
function resize(){
  const scale=Math.min(devicePixelRatio,2,1800/innerWidth);
  const width=panel.hidden?innerWidth:innerWidth-panel.offsetWidth;
  const pixels=Math.round(width*scale),height=Math.round(innerHeight*scale);
  if(canvas.width!==pixels || canvas.height!==height){
    canvas.width=pixels; canvas.height=height;
  }
  if(frozen) freezeButton.click();
  if(rest.standby) resumeDrawing();
  canvas.style.width=width+'px'; canvas.style.height=innerHeight+'px';
}
onresize=resize;
resize();
const clamp=n=>Math.max(-1,Math.min(n,1));
let target={x:0,y:0,mood:'neutral'}, until=0, touching=false, manualUntil=0;
function follow(point,mood,rate=0){
  if(touching || performance.now()<manualUntil) return;
  // Touch coordinates are already in screen space.
  target={x:clamp((screenX(point.x)-.5)*3.3),y:clamp((point.y-.5)*3),mood,point};
  until=performance.now()+Math.max(650,Math.min(1450,1600/(rate||4)));
}
const moods=['neutral','happy','sad','surprise'];
let demo=0,down,holdTimer,dragDistance=0,dragStart=0;
function pointAt(e){
  target.idle=false;
  target.x=clamp(e.clientX/canvas.clientWidth*2-1);
  target.y=clamp(e.clientY/innerHeight*2-1);
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
  if(!e.isPrimary) return;
  wake(performance.now());
  searchStart=-Infinity;
  down=e;
  dragDistance=0;dragStart=e.timeStamp;
  touchReader.start(e.clientX,e.clientY,e.timeStamp);
  canvas.setPointerCapture(e.pointerId);
  holdTimer=setTimeout(()=>{
    down=null;
    requestConfiguration();
  },750);
};
canvas.onpointermove=e=>{
  if(!down || e.pointerId!==down.pointerId) return;
  if(!touching && Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)<12) return;
  clearTimeout(holdTimer);
  dragDistance+=Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY);
  down=e;
  touching=true;
  pointAt(e);
  const kind=touchReader.move(e.clientX,e.clientY,e.timeStamp,canvas.clientHeight);
  if(kind) touchReaction(kind,performance.now());
};
canvas.onpointerup=e=>{
  if(!down || e.pointerId!==down.pointerId) return;
  clearTimeout(holdTimer);
  if(!touching){
    pointAt(e);
    if(touchReader.tap(e.clientX,e.clientY,e.timeStamp,canvas.clientHeight)){
      target.mood='neutral';
      touchReaction('Poke',performance.now());
    }else{
      demo=(demo+1)%moods.length; target.mood=moods[demo];
      tappedMood(target.mood);
    }
  }
  const dizzy=touching && e.timeStamp-dragStart<2500 && dragDistance>canvas.clientHeight*3 && !reaction;
  down=null;
  touching=false;
  const now=performance.now();
  if(dizzy) manualUntil=0;
  until=manualUntil=dizzy && beginLife('Dizzy',now)?now:now+2300;
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  if(down?.pointerId!==e.pointerId) return;
  clearTimeout(holdTimer);down=null;touching=false;
};
let x=0,y=0,last=0,blinkAt=performance.now()+2400,glancing=false;
const weights={happy:0,sad:0,surprise:0};
let fpsStart,fpsCount=0,drawTimer,drawRequest;
function resumeDrawing(){
  clearTimeout(drawTimer);
  cancelAnimationFrame(drawRequest);
  drawRequest=requestAnimationFrame(frame);
}
function frame(now){
  const dt=Math.min(64,now-last);
  if(!panel.hidden) measureDrawing(now);
  if(detector && fpsCount<100){
    if(!fpsCount) fpsStart=now;
    if(++fpsCount===100) report('[Milo] animation '+Math.round(99000/(now-fpsStart))+' fps');
  }
  last=now;
  // Keep sampling the camera while isolating display flicker from gaze changes.
  if(frozen){
    drawRequest=requestAnimationFrame(frame);
    return;
  }
  // Without frames, keep the sleep timer running for touch and sound wake.
  if(!cameraWanted && panel.hidden) checkRest(now,[]);
  if(!rest.asleep && !touching && !search(now) && now>until){
    glancing=panel.hidden && !glancing && until>0 && target.idle===true;
    target={x:glancing?(Math.random()-.5)*.42:0,
      y:glancing?(Math.random()-.5)*.24:0,mood:'neutral',idle:true};
    until=now+(glancing?480:2400+Math.random()*2000);
  }
  x+=(target.x-x)*(1-Math.exp(-dt/88));
  y+=(target.y-y)*(1-Math.exp(-dt/88));
  for(const key in weights) weights[key]+=((target.mood===key?1:0)-weights[key])*(1-Math.exp(-dt/210));
  const blink=blinks ? lidCycle(now-blinkAt,95,55,155) : 0;
  if(now>=blinkAt+305) blinkAt=now+3200+Math.random()*3500;
  if(now>=nextMoodRead){
    refreshMood();
    nextMoodRead=now+2000;
  }
  voiceFrame(now);
  const deliberate=reactionPose(now);
  syncPreviewButton();
  const primary=livingPose(now,deliberate) || deliberate || restPose(now) || dancePose(now,dt,blink) || batteryIdle(now,dt,blink);
  updateDaytime(now);
  const pose=primary || weatherPose(expressMood(daytimeIdle(now,blink),now),now);
  animationVoice(now,pose,blink);
  if(reaction?.preview){
    paintEyes(c,canvas.width,canvas.height,0,0,pose.previewMood||previewNeutral,0,now,pose);
  }else paintEyes(c,canvas.width,canvas.height,x,y,weights,blink,panel.hidden?now:0,pose);
  if(pose?.dance) drawNotes(c,canvas.width,canvas.height,pose);
  if(pose?.previewSleep) drawSleep(c,canvas.width,canvas.height,pose.previewTime,pose.previewSleep);
  else if(rest.asleep || now-rest.woke<170) drawSleep(c,canvas.width,canvas.height,now);
  if(rest.standby || pose?.dim){
    // Leave a dim still frame on the canvas. Only wake or resize redraws it.
    c.fillStyle='rgba(0,0,0,.58)';
    c.fillRect(0,0,canvas.width,canvas.height);
    if(rest.standby) return;
  }
  if(rest.asleep && now-rest.since>1200) drawTimer=setTimeout(resumeDrawing,38);
  else drawRequest=requestAnimationFrame(frame);
}
resumeDrawing();

