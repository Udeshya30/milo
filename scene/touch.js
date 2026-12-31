// Distances use the short screen edge so gestures feel similar on phones and tablets.
function createTouchReader(){
  let taps=[],origin,anchor,axis,direction,turns,kind;
  function start(x,y,time){
    origin=anchor={x,y,time};
    direction=0;
    turns=[];
    kind=null;
  }
  function move(x,y,time,height){
    taps=[];
    const step=Math.max(16,height*.055);
    const dx=x-anchor.x,dy=y-anchor.y;
    if(!direction){
      if(Math.max(Math.abs(dx),Math.abs(dy))<step) return;
      axis=Math.abs(dx)>Math.abs(dy)?'x':'y';
      direction=Math.sign(axis==='x'?dx:dy);
      anchor={x,y,time};
    }else{
      const travel=(axis==='x'?dx:dy)*direction;
      if(travel<=-step){
        turns=turns.filter(t=>time-t<620);
        if(time-anchor.time<320) turns.push(time);
        direction*=-1;
        anchor={x,y,time};
        if(turns.length>=2) kind='Tickle';
      }else if(travel>0) anchor={x,y,time};
    }
    const elapsed=time-origin.time;
    const distance=Math.abs(x-origin.x);
    if(!kind && origin.y<height*.46 && y<height*.5 && distance>height*.15 &&
      distance>Math.abs(y-origin.y)*1.5 && elapsed>=240 && distance/elapsed<height*.0016){
      kind='Pet';
    }
    return kind;
  }
  function tap(x,y,time,height){
    taps=taps.filter(p=>time-p.time<1050 && Math.hypot(p.x-x,p.y-y)<height*.24);
    taps.push({x,y,time});
    return taps.length>=3;
  }
  return {start,move,tap};
}

const touchReader=createTouchReader();
function touchReaction(kind,now){
  if(frozen || reaction?.kind==='Charge') return;
  if(reaction?.kind!==kind || now-reaction.last>650){
    reaction={kind,start:now};
    rememberInteraction(kind);
  }
  reaction.last=now;
  blinkAt=now+3100;
}
function touchPose(now){
  const {kind,start,last}=reaction;
  const t=now-start;
  if(kind==='Pet'){
    const calm=lidCycle(t,380,last-start+580,530);
    if(t<last-start+1490) return {smile:calm,close:calm,joy:calm,
      lean:.22*x*calm,lift:(.13-.11*y+.035*Math.sin(t/270))*calm,hearts:t,blush:calm};
  }
  if(kind==='Tickle'){
    const laugh=lidCycle(t,155,last-start+850,400);
    const bounce=Math.sin(t*Math.PI/340)**2;
    if(t<last-start+1405) return {smile:laugh,joy:laugh,close:laugh,
      lift:(.33*bounce-.08)*laugh,lean:.08*Math.sin(t*Math.PI/340)*laugh,blush:laugh};
  }
  if(kind==='Poke' && t<last-start+1850){
    const annoyed=lidCycle(t,170,last-start+1050,630);
    // Keep the shake continuous across extra taps, then ease back to center.
    const shake=lidCycle(t,190,last-start+620,520)*Math.sin(t*2*Math.PI/430);
    const angerMark=lidCycle(t-95,145,last-start+960,410);
    return {smile:0,close:lidCycle(t,70,75,165),annoyed,angerMark,
      lift:-.09*annoyed,lean:.135*shake,glare:.24*shake,
      pulse:1+.18*Math.exp(-Math.max(0,t-240)/350)*Math.cos((t-240)/48)
        +.06*Math.sin(t/75)};
  }
}
