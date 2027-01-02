// These short poses never own the gaze target or reset the inactivity timer.
const lifeClips={
  Yawn:[2650,'sigh'],Sneeze:[1820,'poke'],Dream:[4100,'sleep'],
  Bored:[2380,'curious'],Shy:[2070,'purr'],Excited:[2150,'delight'],
  Confused:[1900,'curious'],Dizzy:[2400,'surprise'],Peekaboo:[1850,'giggle'],
  Startled:[1030,'surprise'],Lonely:[2480,'sigh'],Stretch:[1720,'wake']
};
function lifePose(kind,t,side=1){
  const duration=lifeClips[kind][0];
  if(t<0 || t>=duration) return;
  const pulse=(start,length)=>Math.sin(Math.PI*Math.max(0,Math.min(1,(t-start)/length)))**2;
  const a=lidCycle(t,Math.min(320,duration*.2),duration-Math.min(320,duration*.2)-410,410);
  const pose={smile:0,lift:0,lean:0,close:0,life:kind};
  switch(kind){
    case 'Yawn':{
      const inhale=pulse(0,2010);
      pose.stretch=.19*inhale;
      pose.lift=.17*inhale-.14*pulse(1580,1070);
      pose.close=lidCycle(t-220,890,520,810);
      pose.lean=.07*Math.sin(t/470)*a;
      break;
    }
    case 'Sneeze':{
      const wind=pulse(0,1050),snap=pulse(805,385);
      pose.lift=.22*wind-.34*snap+.1*pulse(1170,580);
      pose.stretch=.1*wind-.13*snap;
      pose.lean=.034*Math.sin(t/26)*wind;
      pose.close=Math.max(.45*wind,lidCycle(t-800,92,245,335));
      pose.sneeze=(t-920)/650;
      break;
    }
    case 'Dream':
      pose.close=1;
      pose.lift=-.115+.034*Math.sin(t/470);
      pose.lean=.085*a*Math.sin(t/265);
      pose.dream=a*(.72+.28*Math.sin(t/138));
      pose.bubbles=t;
      pose.blush=.45*a;
      break;
    case 'Bored':
      pose.lookX=a*Math.sin(t/355);pose.lookY=-.72*a;
      pose.tired=.8*a;pose.roundLids=true;
      pose.lift=-.105*a;pose.close=lidCycle(t-1240,200,85,375);
      break;
    case 'Shy':
      pose.lookX=.92*side*a;pose.lookY=.88*a;
      pose.lean=side*.16*a;pose.lift=-.18*a;
      pose.close=lidCycle(t-120,195,160,420);
      pose.blush=a;pose.smile=.32*a;
      break;
    case 'Excited':
      pose.lift=.32*pulse(0,600)+.25*pulse(610,510)+.16*pulse(1140,510);
      pose.star=a;pose.twinkle=t;pose.blush=.55*a;pose.smile=.27*a;
      break;
    case 'Confused':
      pose.curious=side*(pulse(0,970)-pulse(920,980));
      pose.lean=.18*pose.curious;pose.lookX=.8*pose.curious;
      pose.lookY=-.34*a;pose.close=lidCycle(t-810,90,55,155);
      break;
    case 'Dizzy':
      pose.spiral=a;pose.spin=t/133;
      pose.lean=.18*a*Math.sin(t/170);pose.lift=.12*a*Math.cos(t/170);
      pose.lookX=.6*a*Math.cos(t/170);pose.lookY=.55*a*Math.sin(t/170);
      break;
    case 'Peekaboo':
      pose.close=lidCycle(t,145,260,175);
      pose.lift=-.21*pose.close+.31*pulse(420,580)+.13*pulse(1010,490);
      pose.startled=pulse(425,620);pose.smile=.8*pulse(850,1000);
      pose.blush=a;pose.twinkle=t;
      break;
    case 'Startled':
      pose.startled=lidCycle(t,95,280,655);
      pose.lift=.29*pulse(0,410)-.09*pulse(410,470);
      pose.close=lidCycle(t-555,88,44,153);
      break;
    case 'Lonely':
      pose.lookX=side*(pulse(0,1180)-pulse(1150,1330));
      pose.lean=.23*pose.lookX;pose.curious=.65*pose.lookX;
      pose.pout=.48*a;pose.lift=-.1*a;
      break;
    case 'Stretch':
      pose.stretch=.19*pulse(0,1420);pose.lift=.22*pulse(0,1420);
      pose.lean=.13*a*Math.sin(t/240);pose.smile=.65*a;
      pose.close=lidCycle(t,350,220,490);pose.joy=pose.close;
      break;
  }
  if(pose.lookX!==undefined) pose.lookWeight=a;
  return pose;
}

// Observe presence transitions, not identity. Ignore short detector dropouts
// and require a stable return before playing peekaboo.
function createLifeObserver(){
  let lastSeen=-Infinity,firstSeen,away,frontal,stillSince,turn,turnAt;
  return (now,points,regions)=>{
    let event;
    if(points){
      if(firstSeen===undefined || now-lastSeen>650){
        away=lastSeen-firstSeen>=340?now-lastSeen:Infinity;
        firstSeen=now;
        frontal=undefined;
      }
      lastSeen=now;
      if(now-firstSeen>=340 && Number.isFinite(away)){
        if(away>=5200) event='Excited';
        else if(away>=850 && away<=3500) event='Peekaboo';
        away=Infinity;
      }
      const left=points[234].x,right=points[454].x;
      const width=Math.abs(right-left);
      if(width>.14 && Math.abs(points[1].x-(left+right)/2)<width*.105){
        frontal??=now;
        if(now-frontal>=5200){event='Shy';frontal=Infinity}
      }else frontal=undefined;
    }
    let largest=0,position=0;
    for(const region of regions){
      if(region.mass>largest){largest=region.mass;position=region.x}
    }
    if(largest<50) stillSince??=now;
    else{
      if(largest>560 && largest<3200 && now-stillSince>1500) event??='Startled';
      stillSince=undefined;
      if(now-lastSeen>1100 && Math.abs(position-.5)>.22){
        const side=Math.sign(position-.5);
        if(side===-turn && now-turnAt<1250) event??='Confused';
        turn=side;turnAt=now;
      }
    }
    return event;
  };
}

const life={current:null,next:0,cooldown:{},seen:-Infinity,idleAt:null,
  sneeze:performance.now()+35000+Math.random()*45000};
function beginLife(kind,now){
  if(now-rest.woke<wakeDuration || !panel.hidden || frozen || down || touching || reaction || listening || rest.asleep ||
     now<manualUntil || now-searchStart<3400 || playbackActive(now) ||
     now<(life.cooldown[kind]||0)) return;
  if(now<life.next && !['Startled','Dizzy','Peekaboo','Excited','Stretch'].includes(kind)) return;
  life.cooldown[kind]=now+({Shy:45000,Startled:18000,Confused:16000,Excited:14000,
    Peekaboo:4000,Dizzy:5500}[kind]||0);
  life.next=now+lifeClips[kind][0]+900;
  life.current={kind,start:now,side:target.x>0?-1:1};
  blinkAt=now+lifeClips[kind][0]+750;
  // Idle poses and motion-only surprises should never start a conversation.
  const verbal=typeof cuePrefs!=='undefined' && cuePrefs.mode==='voice';
  const quiet=verbal && (kind==='Bored' || kind==='Lonely' ||
    (['Confused','Startled','Shy','Excited','Peekaboo'].includes(kind) && !voicePresence.confirmed(now)));
  if(!quiet && kind!=='Stretch') playCue(globalThis.auditionCue?.(kind,lifeClips[kind][1])||lifeClips[kind][1]);
  return true;
}
function livingPose(now,other){
  if(other || !panel.hidden || down || touching || listening || now<manualUntil ||
     now-searchStart<3400 || playbackActive(now)){
    life.current=null;
    return;
  }
  if(rest.asleep){
    life.current=null;
    if(rest.standby) return;
    const t=(now-rest.since-4500)%12500;
    if(t>=0 && t<lifeClips.Dream[0]){
      const pose=lifePose('Dream',t);
      pose.lift=restPose(now).lift;
      return pose;
    }
    return;
  }
  // The waking pose now includes its own stretch.
  if(now-rest.woke<wakeDuration) return;
  const quiet=rest.lastMotion===null?0:now-rest.lastMotion;
  if(life.current){
    const {kind,start,side}=life.current;
    const pose=lifePose(kind,now-start,side);
    if(pose && !(quiet<500 && ['Lonely','Bored','Yawn'].includes(kind))) return pose;
    life.current=null;
  }
  if(target.mood!=='neutral') return;
  if(quiet>=12100 && quiet<12400 && life.yawnAt!==rest.lastMotion){
    if(beginLife('Yawn',now)) life.yawnAt=rest.lastMotion;
  }else if(quiet>=6800 && quiet<7800 && life.idleAt!==rest.lastMotion){
    if(beginLife(now-life.seen<1500?'Bored':'Lonely',now)) life.idleAt=rest.lastMotion;
  }else if(now>=life.sneeze && quiet<4500 && now-rest.woke>4500){
    if(beginLife('Sneeze',now)) life.sneeze=now+90000+Math.random()*150000;
  }
}
