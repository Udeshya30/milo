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

// Measure in image-height units so horizontal and vertical distances agree.
function handSign(face,hand){
  const hands=hand.hands || (hand.points?[hand.points]:[]);
  const aspect=hand.aspect||1;
  const dist=(a,b)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
  const palm=p=>Math.max(dist(p[0],p[9]),dist(p[5],p[17]));
  if(hands.length===2){
    const [a,b]=hands[0][5].x<hands[1][5].x?hands:[hands[1],hands[0]];
    const size=(palm(a)+palm(b))/2;
    // Index tips meet above the thumbs, with the knuckles forming two lobes.
    if(size>.025 && dist(a[8],b[8])<.62*size && dist(a[4],b[4])<.62*size &&
       Math.min(a[4].y,b[4].y)-Math.max(a[8].y,b[8].y)>.4*size &&
       (a[8].x-a[5].x)*aspect>.24*size && (b[5].x-b[8].x)*aspect>.24*size &&
       (b[0].x-a[0].x)*aspect>size) return 'Hand heart';
  }
  for(const p of hands){
    if(fingerOnLips(face,{points:p})) return 'Shh';
    const size=palm(p);
    if(size<.025) continue;
    const straight=i=>dist(p[i],p[0])>dist(p[i-2],p[0])+.17*size &&
      dist(p[i],p[i-3])>.55*size;
    const extended=[8,12,16,20].map(straight);
    if(extended[0] && extended[1] && !extended[2] && !extended[3] &&
       p[8].y<p[6].y && p[12].y<p[10].y &&
       dist(p[8],p[12])>Math.max(.37*size,1.25*dist(p[6],p[10]))) return 'Peace';
    if(extended.some(Boolean)) continue;
    const dy=p[4].y-p[2].y;
    const direction=Math.sign(dy);
    if(Math.abs(dy)>.52*size && Math.abs(dy)>1.25*Math.abs(p[4].x-p[2].x)*aspect &&
       (p[4].y-p[3].y)*direction>.15*size &&
       [5,8,12,16,20].every(i=>(p[4].y-p[i].y)*direction>.2*size)){
      return dy<0?'Thumbs up':'Thumbs down';
    }
  }
}

const trainedLabels={Thumb_Up:'Thumbs up',Thumb_Down:'Thumbs down',Victory:'Peace',
  Open_Palm:'Open palm',Closed_Fist:'Fist',Pointing_Up:'Point up',ILoveYou:'I love you'};
function classifyHand(face,hand){
  const rule=handSign(face,hand);
  if(rule==='Hand heart' || rule==='Shh') return {name:rule};
  let best;
  for(const sign of hand.signs||[]){
    const name=trainedLabels[sign?.categoryName];
    if(name && sign.score>=.65 && (!best || sign.score>best.score)) best={name,score:sign.score};
  }
  return best||{name:rule};
}

// A clap requires two palms moving together and apart in a short interval.
function clapDetector(){
  let apart,contact;
  return hand=>{
    const now=hand.sampleTime;
    if(now-apart>1350 || now-contact>720) apart=contact=undefined;
    if(hand.hands?.length!==2) return false;
    const [a,b]=hand.hands;
    const size=p=>Math.hypot((p[0].x-p[9].x)*hand.aspect,p[0].y-p[9].y);
    const span=(size(a)+size(b))/2;
    if(span<.04 || Math.abs(a[9].y-b[9].y)>span*.85) return false;
    const gap=Math.abs(a[9].x-b[9].x)*hand.aspect/span;
    if(gap>1.8){
      if(contact!==undefined){apart=contact=undefined;return true}
      apart=now;
    }else if(gap<.72 && apart!==undefined && contact===undefined) contact=now;
    return false;
  };
}

function createGestures(){
  const clap=clapDetector();
  let wave, closedAt, closedSamples=0, lastResult=-Infinity, cooldown=0;
  let lastHand=-Infinity,held,heldSince,latched=false;
  return (now,person,regions,face,hand,feedback)=>{
    function emit(kind){
      cooldown=now+2600;
      wave=closedAt=undefined;
      return kind;
    }
    if(now-lastHand>1250){
      latched=false;
      held=undefined;
    }
    if(hand && hand.sampleTime!==lastHand){
      lastHand=hand.sampleTime;
      const {name:sign,score}=classifyHand(face,hand);
      if(clap(hand) && now>=cooldown && sign!=='Hand heart'){
        feedback?.(2,'Clap',true);
        return emit('Clap');
      }
      if(sign!==held){
        held=sign;
        heldSince=lastHand;
        latched=false;
      }
      const stable=lastHand-heldSince>=(held==='Open palm'?700:260);
      feedback?.(hand.hands?.length || (hand.points?1:0),held,stable,score);
      if(held && !latched && now>=cooldown && stable){
        latched=true;
        return emit(held);
      }
    }
    if(now<cooldown || (held && (held!=='Open palm' || latched))) return;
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
function batteryReaction(kind){
  if(frozen) return;
  const now=performance.now();
  wake(now);
  reaction={kind,start:now,battery:true};
  blinkAt=now+3500;
}
function reactTo(kind,now){
  if(reaction?.battery || reaction?.preview || reaction?.movement ||
     (['Owner','Visitor','Friend','Hand heart'].includes(reaction?.kind) &&
       !['Thumbs up','Thumbs down','Peace','Hand heart','Shh','I love you','Point up','Fist','Clap','Open palm'].includes(kind))) return;
  if(frozen || touching || now<manualUntil) return;
  reaction={kind,start:now,side:target.x<0?-1:1};
  blinkAt=now+3500;
  return true;
}
function reactionPose(now){
  if(!reaction) return;
  // A pointer event may be newer than the timestamp of this animation frame.
  const t=Math.max(0,now-reaction.start);
  if(reaction.movement){
    const pose=movementPose(reaction.movement,t);
    if(!pose) reaction=null;
    return pose;
  }
  if(reaction.previewPose){
    const pose=reaction.previewPose(t);
    if(!pose) reaction=null;
    return pose;
  }
  const pulse=(start,length)=>Math.sin(Math.PI*Math.max(0,Math.min(1,(t-start)/length)))**2;
  if(reaction.previewPeriod && t<6000) return daytimePose(reaction.previewPeriod,t,0);
  if((['Owner','Hand heart','I love you'].includes(reaction.kind)) && t<5400){
    const joy=lidCycle(t,200,4500,700);
    const heart=lidCycle(t,220,4400,580);
    return {joy,heart,blush:joy,hearts:t,lean:.06*joy*Math.sin(t/310),
      smile:joy*(1-.95*heart),close:0,
      lift:.21*pulse(100,605)+.14*pulse(730,520)+.06*pulse(1340,1200)};
  }
  if((reaction.kind==='Visitor' || reaction.kind==='Fist') && t<1950){
    const curious=lidCycle(t,375,920,655);
    return {smile:.12*curious,close:0,curious:reaction.side*curious,
      lean:reaction.side*.12*curious,lift:.07*curious};
  }
  if(reaction.kind==='Charge' && t<2700){
    const joy=lidCycle(t,320,1650,730);
    const hop=pulse(260,490)+.68*pulse(750,440);
    const sparkle=lidCycle(t-910,300,800,540);
    const opening=restPose(now);
    return {joy,bolt:sparkle,twinkle:t,smile:joy*(1-.66*sparkle),
      lift:(opening?.lift||0)-.07*pulse(0,260)+.25*hop+.07*pulse(1110,1100),
      close:Math.max(opening?.close||0,lidCycle(t-205,180,515,280))};
  }
  if(reaction.kind==='Unplug' && t<2350){
    const pout=lidCycle(t,350,1210,790);
    return {pout,smile:0,lift:.065*pulse(0,300)-.18*pout-.08*pulse(450,800),
      close:Math.max(restPose(now)?.close||0,lidCycle(t-370,195,185,365))};
  }
  if(reaction.kind==='Full' && t<3100){
    const joy=lidCycle(t,310,1990,800);
    const star=lidCycle(t-630,310,1170,610);
    const hop=pulse(210,530)+.81*pulse(790,500)+.61*pulse(1340,460);
    return {joy,star,twinkle:t,smile:joy*(1-.82*star),
      lift:.29*hop-.055*pulse(0,210),lean:.08*joy*Math.sin(t/160),
      close:Math.max(restPose(now)?.close||0,lidCycle(t-110,205,165,315))};
  }
  if(reaction.kind==='Low' && t<4600){
    return tiredPose(now,lidCycle(t,580,3240,780),0);
  }
  if((reaction.kind==='Thumbs up' || reaction.kind==='Clap') && t<2050){
    const joy=lidCycle(t,220,1220,610);
    return {joy,smile:joy,blush:joy,lean:0,twinkle:t,
      lift:.26*pulse(110,585)+.19*pulse(745,560),close:lidCycle(t-90,170,565,380)};
  }
  if(reaction.kind==='Thumbs down' && t<2250){
    const pout=lidCycle(t,370,1170,710);
    return {pout,smile:0,lift:-.19*pout,lean:.11*pout*Math.sin(t/177),
      close:lidCycle(t-720,170,85,280)};
  }
  if(reaction.kind==='Peace' && t<1750){
    const grin=pulse(0,1750);
    return {side:reaction.side,wink:lidCycle(t-195,145,430,250),close:0,
      lean:reaction.side*.13*grin,lift:.14*grin,smile:.76*grin,twinkle:t};
  }
  if(reaction.kind==='Point up' && t<1800){
    const up=lidCycle(t,260,1030,510);
    return {up,lift:.09*up,smile:.18*up,close:0};
  }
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
  if((['Hello','Friend','Open palm'].includes(reaction.kind)) && t<1400){
    return {lift:.13*pulse(0,490)+.085*pulse(480,490),wink:lidCycle(t-365,120,220,220),
      side:reaction.side,smile:pulse(0,1400),close:0};
  }
  if(reaction.kind==='Sigh' && t<1900){
    return {lift:.075*pulse(0,550)-.12*pulse(390,1470),wink:0,smile:0,
      close:lidCycle(t-250,580,170,730)};
  }
  if(reaction.last!==undefined){
    const pose=touchPose(now);
    if(pose) return pose;
  }
  reaction=null;
}

// Fatigue only changes the resting expression. Normal tracking and sleep stay active.
let fatigue=0;
function tiredPose(now,amount,blink){
  const droop=amount*(.84+.16*Math.sin(now/780));
  return {smile:0,lift:-.13*droop,close:blink,tired:droop};
}
function batteryIdle(now,dt,blink){
  const tired=window.lowBattery && !touching && now>manualUntil && target.mood==='neutral';
  fatigue+=((tired?1:0)-fatigue)*(1-Math.exp(-dt/420));
  if(fatigue>.01) return tiredPose(now,fatigue,blink);
}
