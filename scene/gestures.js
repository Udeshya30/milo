// Compare coordinates in camera space, before preview mirroring.
function fingerOnLips(face,hand){
  const lips=face?.faceLandmarks?.[0],p=hand?.points;
  if(!p || !lips?.[13] || !lips[14] || !lips[61] || !lips[291]) return false;
  const x=(lips[13].x+lips[14].x)/2,y=(lips[13].y+lips[14].y)/2;
  const width=Math.max(.025,Math.abs(lips[61].x-lips[291].x));
  const height=Math.abs(lips[152].y-lips[10].y);
  const tip=p[8],joint=p[6],base=p[5];
  const length=base.y-tip.y;
  if(length<height*.18 || tip.y>=joint.y || joint.y>=base.y) return false;
  if(Math.abs(tip.x-base.x)>length*.55) return false;
  if(tip.y>y+height*.055 || base.y<y-height*.03 || tip.y<y-height*.48) return false;
  const crossing=tip.x+(base.x-tip.x)*Math.max(0,Math.min(1,(y-tip.y)/length));
  // An open palm or peace sign should not count as a single raised finger.
  return Math.abs(crossing-x)<width*.37 &&
    [12,16,20].every(i=>p[i].y>tip.y+length*.34);
}

// Detect lateral waving motion beside a relatively still face. This uses
// existing motion regions so there is no second model competing for the GPU.
function createGestures(){
  let wave, closedAt, closedSamples=0, lastResult=-Infinity, cooldown=0;
  let lastHand=-Infinity,shhStart,latched=false;
  return (now,person,regions,face,hand)=>{
    if(now<cooldown && !latched) return;
    function emit(kind){
      cooldown=now+2600;
      wave=closedAt=undefined;
      return kind;
    }
    if(now-lastHand>1250){
      latched=false;
      shhStart=undefined;
    }
    if(hand && hand.sampleTime!==lastHand){
      lastHand=hand.sampleTime;
      if(fingerOnLips(face,hand)){
        shhStart??=lastHand;
        if(!latched && lastHand-shhStart>=260){
          latched=true;
          return emit('Shh');
        }
      }else{
        shhStart=undefined;
        latched=false;
      }
    }
    if(now<cooldown || latched) return;
    // The worker can return the same result to multiple camera frames.
    const stamp=face?.sampleTime??now;
    if(face && stamp!==lastResult){
      if(stamp-lastResult>580) closedAt=undefined;
      lastResult=stamp;
      const scores=face.faceBlendshapes[0].categories;
      const eye=side=>scores.find(c=>c.categoryName==='eyeBlink'+side)?.score||0;
      const left=eye('Left'),right=eye('Right');
      if(Math.min(left,right)>.48){
        if(closedAt===undefined){closedAt=stamp;closedSamples=0}
        closedSamples++;
      }else if(Math.max(left,right)<.32 && closedAt!==undefined){
        const duration=stamp-closedAt;
        closedAt=undefined;
        if(closedSamples>=2 && duration>=280 && duration<1900) return emit('Sigh');
      }
    }
    if(!person){wave=undefined;return}
    if(wave && (now-wave.time>380 || now-wave.start>1900 ||
      Math.abs(person.x-wave.center)>.085)) wave=undefined;
    const wavingRegion=regions.filter(p=>p.mass>=14 && p.mass<950 &&
      p.y<Math.min(.8,person.y+.23) && Math.abs(p.x-person.x)>Math.max(.105,person.rx) &&
      (!wave || (p.x-person.x)*wave.side>0 && Math.abs(p.y-wave.y)<.19))
      .sort((a,b)=>b.mass-a.mass)[0];
    if(!wavingRegion) return;
    if(!wave){
      wave={start:now,time:now,side:Math.sign(wavingRegion.x-person.x),center:person.x,
        y:wavingRegion.y,extreme:wavingRegion.x,direction:0,reversals:0};
      return;
    }
    wave.time=now;
    const dx=wavingRegion.x-wave.extreme;
    if(wave.direction*dx>0) wave.extreme=wavingRegion.x;
    else if(Math.abs(dx)>.075){
      if(wave.direction) wave.reversals++;
      wave.direction=Math.sign(dx);
      wave.extreme=wavingRegion.x;
      if(wave.reversals>=2 && now-wave.start>=350) return emit('Hello');
    }
  };
}

let reaction=null;
function reactTo(kind,now){
  if(frozen || touching || now<manualUntil) return;
  reaction={kind,start:now,side:target.x<0?-1:1};
  blinkAt=now+3500;
}
function reactionPose(now){
  if(!reaction) return;
  const t=now-reaction.start;
  const pulse=(start,length)=>Math.sin(Math.PI*Math.max(0,Math.min(1,(t-start)/length)))**2;
  if(reaction.kind==='Shh' && t<2450){
    const hush=lidCycle(t,370,1550,530);
    const nod=pulse(285,620)+.94*pulse(930,600)+.84*pulse(1550,600);
    return {inward:hush,smile:.28*hush,wink:0,
      lift:.09*hush-.43*nod,
      close:Math.min(1,.23*hush+.88*nod)};
  }
  if(reaction.kind==='Wink' && t<920){
    return {lift:.06*pulse(0,920),wink:lidCycle(t-110,130,245,235),
      side:reaction.side,smile:.45*pulse(0,920),close:0};
  }
  if(reaction.kind==='Hello' && t<1400){
    return {lift:.13*pulse(0,490)+.085*pulse(480,490),wink:lidCycle(t-365,120,220,220),
      side:reaction.side,smile:pulse(0,1400),close:0};
  }
  if(reaction.kind==='Sigh' && t<1900){
    return {lift:.075*pulse(0,550)-.12*pulse(390,1470),wink:0,smile:0,
      close:lidCycle(t-250,580,170,730)};
  }
  reaction=null;
}
