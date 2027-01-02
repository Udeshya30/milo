const canvas=document.querySelector('canvas');
canvas.style.transition='opacity 850ms ease';
const c=canvas.getContext('2d',{alpha:false});
function resize(){
  const scale=Math.min(devicePixelRatio,2,1440/innerWidth);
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
let wakeTap=false;
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
  if(!e.isPrimary) return;
  wakeTap=rest.asleep;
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
  if(wakeTap && !touching){
    down=null;
    pointAt(e);
    target.mood='neutral';
    until=manualUntil=rest.woke+wakeDuration;
    return;
  }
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
  const primary=window.capturingTask || voicePending ?
    {lookWeight:1,lookX:0,lookY:-.09,smile:.12,startled:.36} : livingPose(now,deliberate) || deliberate || restPose(now) || dancePose(now,dt,blink) || batteryIdle(now,dt,blink);
  updateDaytime(now);
  const pose=primary || weatherPose(expressMood(daytimeIdle(now,blink),now),now);
  animationVoice(now,pose,blink);
  if(reaction?.preview){
    paintEyes(c,canvas.width,canvas.height,0,0,pose.previewMood||previewNeutral,0,now,pose);
  }else paintEyes(c,canvas.width,canvas.height,x,y,weights,blink,panel.hidden?now:0,pose);
  if(window.capturingTask || voicePending) drawListening(c,canvas.width,canvas.height,now,dt);
  else if(pose?.dance) drawNotes(c,canvas.width,canvas.height,pose);
  if(pose?.previewSleep) drawSleep(c,canvas.width,canvas.height,pose.previewTime,pose.previewSleep);
  else if(rest.asleep || now-rest.woke<430) drawSleep(c,canvas.width,canvas.height,now);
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


window.planReaction=(kind,line)=>{
  if(!['Hello','Hand heart'].includes(kind) || frozen) return;
  const now=performance.now();
  wake(now);
  if(reactTo(kind,now)) reaction.plan=line||(kind==='Hand heart'?'Complete':'Progress');
};

// Replies use bundled recordings. Only a known intent crosses the bridge.
window.assistantReply=line=>{
  const fallback={Checking:'curious',Saved:'happy',Scheduled:'happy','What time':'curious',
    Unable:'sad',Retry:'curious',Ready:'hello',Hello:'hello'};
  if(!Object.prototype.hasOwnProperty.call(fallback,line)) return;
  const now=performance.now();
  wake(now);
  searchStart=-Infinity;
  const sad=line==='Unable'||line==='Retry';
  target={x:0,y:0,mood:sad?'sad':line==='What time'?'surprise':'happy'};
  manualUntil=until=now+1600;
  playCue(window.auditionCue?.(line,fallback[line])||fallback[line],true);
};
window.dictating=value=>{
  window.capturingTask=value;
  voiceStrength=voiceEnergy=0;
  if(value){
    if(listening) finishListening();
    if(keywordReady) keywordWorker.postMessage('reset');
    if(frozen) freezeButton.click();
    stopCue();
    reaction=null;
    searchStart=-Infinity;
    const now=performance.now();
    wake(now);
    rest.woke=-Infinity;
    target={x:0,y:-.1,mood:'surprise'};
    manualUntil=until=now+700;
    report('music:duck');
  }else{
    wakeGuard=performance.now()+900;
    report('music:restore');
  }
  meterStatus();
};

window.thinking=value=>{
  voicePending=window.voiceThinking=value;
  if(!value) wakeGuard=performance.now()+700;
  meterStatus();
};

// A soft, symmetric meter below the eyes, followed by three travelling dots.
function drawListening(ctx,w,h,now,dt){
  const unit=Math.min(w/24,h/13);
  voiceEnergy+=(voiceStrength-voiceEnergy)*(1-Math.exp(-dt/85));
  ctx.save();
  ctx.translate(w/2,h*.875);
  const count=window.capturingTask?4:1;
  for(let i=-count;i<=count;i++){
    const pulse=.5+.5*Math.sin(now/165-i*.93);
    const width=unit*.25;
    const height=width+(count===1?0:unit*(1-Math.abs(i)*.17)*(.22+pulse*.38+voiceEnergy*(.6+pulse*.84)));
    const y=count===1?-pulse*unit*.24:0;
    ctx.strokeStyle=i===0?'#dcfff9':'#65f5dc';
    ctx.globalAlpha=.58+.42*pulse;
    ctx.beginPath();
    ctx.lineCap='round';
    ctx.lineWidth=width;
    ctx.moveTo(i*unit*.48,y-(height-width)/2);
    ctx.lineTo(i*unit*.48,y+(height-width)/2+.01);
    ctx.stroke();
  }
  ctx.restore();
}
