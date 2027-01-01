// Playback is the only source of dance state. Microphone events can only interrupt it.
const dance={tabletUntil:-Infinity,attentionUntil:-Infinity,soundAfter:-Infinity,
  lastPose:-Infinity,phase:0,amount:0,seen:-Infinity,anchor:null,reason:''};
const musicSense=document.getElementById('musicSense');

function playbackActive(now){
  return playing || now<dance.tabletUntil;
}
// A stationary observer and small camera fluctuations should not keep
// restarting the attention timer. A new arrival or crossing still wins.
function watchDuringPlayback(now,person,regions){
  if(!playbackActive(now)) return;
  let reason='';
  if(person){
    const last=dance.anchor;
    if(!last || now-dance.seen>2000 ||
       Math.hypot(person.x-last.x,person.y-last.y)>.09){
      dance.anchor=person;
      reason='Following person';
    }
    dance.seen=now;
  }
  if(regions.some(p=>p.mass>=42 || (p.mass>=22 && (!person ||
    Math.abs(p.x-person.x)>person.rx || Math.abs(p.y-person.y)>person.ry)))){
    reason='Following motion';
  }
  if(reason){
    dance.attentionUntil=now+2400;
    dance.reason=reason;
  }
}
function playbackChanged(now,wasPlaying){
  if(!playbackActive(now)){
    dance.amount=0;
    dance.lastPose=-Infinity;
    dance.anchor=null;
    dance.attentionUntil=-Infinity;
  }else if(!wasPlaying){
    stopCue();
    wake(now);
    // Allow a camera sample and let the mic adapt to the speakers.
    dance.attentionUntil=now+450;
    dance.reason='Starting';
    dance.soundAfter=now+1800;
  }
  if(!panel.hidden) updateMusicStatus(now);
}
window.tabletMusic=active=>{
  const now=performance.now(),wasPlaying=playbackActive(now);
  // Expire a missed update instead of dancing indefinitely after a disconnect.
  dance.tabletUntil=active && !document.hidden && !playing?now+3000:-Infinity;
  playbackChanged(now,wasPlaying);
};
function danceIdle(now){
  return now>=dance.attentionUntil && !touching && !down && !listening &&
    now>=manualUntil && now-searchStart>=3400;
}
function updateMusicStatus(now){
  const source=playing?'Milo player':now<dance.tabletUntil?'Tablet audio':'';
  const state=frozen?'Eyes frozen':now-searchStart<3400?'Searching':
    now<dance.attentionUntil?dance.reason:now-dance.lastPose<350?'Dancing':'Waiting';
  const label=source?source+' · '+state:'Playback idle';
  if(musicSense.textContent!==label) musicSense.textContent=label;
}
function dancePose(now,dt,blink){
  if(!playbackActive(now) || !danceIdle(now)){
    dance.amount=0;
    return;
  }
  dance.lastPose=now;
  dance.amount+=(1-dance.amount)*(1-Math.exp(-dt/360));
  dance.phase+=dt/535;
  return dancingEyes(dance.phase,dance.amount,blink);
}
function dancingEyes(phase,a,blink){
  const beat=535;
  const sway=Math.sin(phase*Math.PI),bounce=Math.cos(phase*Math.PI*2);
  const squeeze=lidCycle((phase%8)*beat,beat*.42,beat*.62,beat*.55);
  return {dance:a,phase,lean:a*.23*sway,lift:-a*.145*bounce,
    stretch:-a*.05*bounce,curious:a*.56*sway,joy:a*.72,smile:.82,
    blush:a*.75,close:Math.max(blink,a*squeeze)};
}

function drawNotes(c,w,h,{dance,phase}){
  const r=Math.min(w*.166,h*.31);
  for(let i=0;i<4;i++){
    const age=(phase/4+i/4)%1,side=i%2?1:-1;
    c.save();
    c.translate(w/2+r*side*(2.63-.52*age*age+.065*Math.sin(age*6)),
      h/2-r*(.27+1.02*age));
    const size=r*(1.1+.18*Math.sin(age*Math.PI));
    c.scale(size,size);
    c.rotate(side*.2+.18*Math.sin(age*6));
    c.globalAlpha=dance*Math.sin(age*Math.PI);
    c.strokeStyle=c.fillStyle=['#77ffde','#ff96bf','#ffda85','#9adfff'][i%4];
    c.lineWidth=.033;c.lineCap='round';
    c.beginPath();c.ellipse(0,0,.073,.049,-.38,0,Math.PI*2);c.fill();
    c.beginPath();c.moveTo(.06,-.02);c.lineTo(.06,-.24);
    c.bezierCurveTo(.07,-.19,.16,-.2,.15,-.12);c.stroke();
    c.restore();
  }
}
