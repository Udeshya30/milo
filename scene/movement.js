const motionStatus=document.getElementById('motionStatus');
function movementPose({kind,side=0,depth=0},t){
  if(kind==='Dizzy') return lifePose('Dizzy',t);
  const pulse=(start,length)=>Math.sin(Math.PI*Math.max(0,Math.min(1,(t-start)/length)))**2;
  if(kind==='Pickup' && t<2210){
    const joy=lidCycle(t,320,1260,630);
    const hop=pulse(170,710)+.53*pulse(950,630);
    return {joy,smile:.8*joy,blush:joy,hearts:t,twinkle:t,
      close:lidCycle(t-170,210,255,355),lean:joy*(.09*Math.sin(t/240)-side*.09),
      lift:.27*hop-.1*pulse(0,280),stretch:.083*hop};
  }
  if(kind==='Fright' && t<1860){
    const fear=lidCycle(t,110,760,990);
    const tremble=.065*Math.sin(t/39)*pulse(120,1080);
    return {startled:fear,sweat:(t-150)/1210,smile:0,lean:-.19*side*fear+tremble,
      lift:-.22*pulse(0,480)+.13*pulse(440,650),
      lookX:-.85*side,lookY:.94,lookWeight:fear,
      close:Math.max(lidCycle(t-940,80,48,130),lidCycle(t-1240,80,45,165))};
  }
  if(kind==='Sway' && t<910){
    const drive=lidCycle(t,150,135,500)-.19*pulse(590,320);
    return {lookX:-side,lookY:depth*.85,lookWeight:drive,lean:-.26*side*drive,
      curious:.65*side*drive,lift:-.18*depth*drive,stretch:.105*depth*drive,
      smile:.23*Math.abs(drive),close:0};
  }
}
function movementLabel({kind,side,depth}){
  if(kind==='Sway') return side?(side<0?'Left':'Right'):(depth>0?'Forward':'Back');
  return {Pickup:'Gentle lift',Fright:'Quick lift',Dizzy:'Dizzy',Ready:'Ready',Unavailable:'Unavailable'}[kind];
}
window.tabletMoved=event=>{
  motionStatus.textContent='Device motion · '+movementLabel(event);
  const {kind}=event;
  if(kind==='Ready' || kind==='Unavailable' || document.hidden || frozen || listening ||
     touching || down || reaction?.preview || reaction?.battery || reaction?.last!==undefined) return;
  const now=performance.now();
  if(kind==='Sway' && reaction && (reaction.kind!=='Sway' || now-reaction.start<600)) return;
  if(kind==='Sway' && now<manualUntil) return;
  wake(now);
  life.current=null;
  searchStart=-Infinity;
  reaction={kind,start:now,movement:event};
  blinkAt=now+2900;
};
