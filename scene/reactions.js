// Only ongoing petting and tickling repeat. All other reactions play once.
const cueMap={
  Pickup:'delight',Fright:'surprise',Dizzy:'surprise',
  Pet:'purr',Poke:'grumpy',Tickle:'giggle',Hello:'hello',Wink:'wink',Shh:'hush',Sigh:'sigh',
  'Thumbs up':'happy','Thumbs down':'sad','Open palm':'hello','Hand heart':'love',
  'I love you':'love',Clap:'delight',Fist:'curious',Peace:'happy','Point up':'surprise',
  Owner:'love',Friend:'hello',Visitor:'curious',Charge:'delight',Unplug:'sad',Full:'laugh',Low:'sleep',
  Morning:'hello',Afternoon:'happy',Evening:'purr',Night:'sleep',
  neutral:'calm',happy:'happy',surprise:'surprise',sad:'sad'
};
const cuePrefs={on:true,volume:65,mode:'sounds',speaker:'Pip'};
try{
  const saved=JSON.parse(localStorage.getItem('milo.voice.v1'));
  if(saved?.mode==='voice') cuePrefs.mode='voice';
  if(saved?.speaker==='Buddy') cuePrefs.speaker='Buddy';
  if(typeof saved?.on==='boolean') cuePrefs.on=saved.on;
  if([35,65,100].includes(saved?.volume)) cuePrefs.volume=saved.volume;
}catch{}
// Pick only after playback checks so muted or suppressed cues don't use a turn.
// Shuffle each reaction separately and avoid a repeat at the bag boundary.
const cueBags=new Map();
function nextVariation(key){
  let bag=cueBags.get(key);
  if(!bag){
    bag={remaining:[],last:-1};
    cueBags.set(key,bag);
  }
  if(!bag.remaining.length) bag.remaining=[0,1,2];
  const choices=bag.remaining.filter(n=>n!==bag.last);
  const pick=choices[Math.floor(Math.random()*choices.length)];
  bag.remaining.splice(bag.remaining.indexOf(pick),1);
  bag.last=pick;
  return pick;
}
const cueURLs=new Map();
let cueAudio,echoUntil=-Infinity,previousReaction,otherLaugh=false;
let nextTouchCue=Infinity;
let previousMood='neutral',pendingMood,wasSleeping=false;
let wasDancing=false,wasBlinking=false,wasSearching=false,wasTracking=false;
let nextIdleSpeech=0;
let idlePeriod,idleFeeling,weatherReaction,wasWinking=false,hadHearts=false;
const cueToggle=document.getElementById('cueToggle');
const cueVolume=document.getElementById('cueVolume');
const cuePreview=document.getElementById('cuePreview');
const voiceSamples=document.getElementById('voiceSamples');
const sampleNames={giggle:'Tickle 1',laugh:'Tickle 2',purr:'Pet',happy:'Happy',love:'Love',
  hello:'Hello',surprise:'Surprise',grumpy:'Angry',sad:'Sad',hush:'Shh',sleep:'Sleep',
  wink:'Wink',curious:'Curious',delight:'Excited',calm:'Calm',blink:'Blink',sigh:'Sigh',
  dance:'Dance',poke:'Huff',wake:'Wake'};
for(const [name,label] of Object.entries(sampleNames)){
  const button=document.createElement('button');
  button.textContent=label;
  button.onclick=()=>playCue(name,true);
  voiceSamples.querySelector('section').append(button);
}
function updateCueControls(){
  cueToggle.textContent=cuePrefs.on?'Audio on':'Audio off';
  cueToggle.setAttribute('aria-pressed',String(cuePrefs.on));
  cueVolume.textContent='Volume '+cuePrefs.volume+'%';
  voiceSamples.hidden=!cuePrefs.on;
  cuePreview.disabled=!cuePrefs.on;
  cuePreview.style.opacity=cuePrefs.on?'1':'.45';
}
let finishCueAudio,voiceClipId=0;
// Keep preview sequencing tied to the actual end of the Android clip.
// Late completions from interrupted lines must not advance a new tour.
window.voiceFinished=(id,ended)=>{
  const clip=cueAudio;
  if(clip?.voiceId!==id || clip.paused) return;
  clip.paused=true;
  clip.ended=ended;
  echoUntil=ended?performance.now()+140:-Infinity;
  clip.dispatchEvent(new Event(ended?'ended':'pause'));
};
function pauseCueAudio(){
  if(!cueAudio) return;
  cueAudio.pause();
  // pause events are asynchronous, so finish before replacing the clip.
  finishCueAudio?.();
}
function stopCue(){
  nextTouchCue=Infinity;
  pauseCueAudio();
  cueAudio=undefined;
  if(window.nativeReactions && performance.now()<echoUntil) report('cue::0');
  echoUntil=-Infinity;
}
function playCue(name,direct=false){
  name=window.auditionCue?.(name,name)??name;
  const now=performance.now();
  if(window.capturingTask || playbackActive(now) || !cuePrefs.on || !cueDuration[name] || document.hidden || listening ||
      (!direct && (now<echoUntil || frozen))) return;
  pauseCueAudio();
  const volume=cuePrefs.volume/100;
  const spoken=/^(Pip|Buddy)/.test(name);
  let rate=1;
  if(spoken){
    const kind=name.replace(/^(Pip|Buddy)/,'');
    const variant=nextVariation('speech:'+kind);
    if(variant && cueDuration['Alt'+variant+kind]){
      // Both characters use the same extra recordings with different pitch.
      rate=name.startsWith('Pip')?1.16:1;
      name='Alt'+variant+kind;
    }
  }else if(!window.nativeReactions){
    rate=[1,.95,1.06][nextVariation(name)];
  }
  const duration=cueDuration[name]/rate;
  // Gate recognition during the clip and a short tail for room echo.
  echoUntil=now+duration+220;
  if(keywordReady) keywordWorker?.postMessage('reset');
  if(window.nativeReactions && !spoken){
    report('cue:'+name+':'+volume);
    return duration;
  }
  if(window.nativeVoice && spoken){
    const clip=cueAudio=new EventTarget();
    clip.voiceId=++voiceClipId;
    clip.pause=()=>{
      if(clip.paused) return;
      report('cue::0');
      window.voiceFinished(clip.voiceId,false);
    };
    report('voiceClip:'+clip.voiceId+':'+name+':'+volume+':'+rate);
    return duration;
  }
  // Expo Go and older clients use the browser player.
  if(!cueURLs.has(name)){
    if(cueURLs.size>=24){
      const oldest=cueURLs.keys().next().value;
      URL.revokeObjectURL(cueURLs.get(oldest));
      cueURLs.delete(oldest);
    }
    const bytes=Uint8Array.from(atob(cueMP3[name]),c=>c.charCodeAt(0));
    cueURLs.set(name,URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'})));
  }
  const clip=cueAudio=new Audio(cueURLs.get(name));
  clip.volume=volume;
  clip.preservesPitch=false;
  clip.playbackRate=rate;
  // Notify the tablet before play(), including previews and alternate lines.
  report('cuePlayback:'+Math.ceil(duration));
  function finish(){
    if(finishCueAudio!==finish) return;
    finishCueAudio=undefined;
    report('cuePlayback:0');
    echoUntil=clip.ended?performance.now()+140:-Infinity;
  }
  finishCueAudio=clip.onended=clip.onpause=clip.onerror=finish;
  clip.play().catch(finish);
  return duration;
}
function saveCuePrefs(){
  updateCueControls();
  try{localStorage.setItem('milo.voice.v1',JSON.stringify(cuePrefs))}catch{}
}
cueToggle.onclick=()=>{
  cuePrefs.on=!cuePrefs.on;
  saveCuePrefs();
  if(cuePrefs.on) playCue('hello',true);
  else{window.stopVoiceTour?.();stopCue()}
};
cueVolume.onclick=()=>{
  cuePrefs.volume=cuePrefs.volume===35?65:cuePrefs.volume===65?100:35;
  saveCuePrefs();
  playCue('wink',true);
};
cuePreview.onclick=()=>playCue('giggle',true);
updateCueControls();
document.addEventListener('visibilitychange',()=>{if(document.hidden) stopCue()});

// A quick tap selects an expression even when the camera has no target.
function tappedMood(mood){
  previousMood=mood;
  pendingMood=undefined;
  playCue(cueMap[mood],true);
}

// Gaze can follow any moving object. Speech requires fresh, distinct face
// samples. A held worker result must not count as multiple detections.
function createVoicePresence(){
  let first=0,last=-Infinity,count=0,arrived=false,pending=false;
  function reset(){last=-Infinity;count=0;pending=arrived=false}
  function observe(stamp){
    if(stamp<=last) return;
    if(stamp-last>6500) arrived=false;
    if(stamp-last>1150){count=0;first=stamp;pending=false}
    last=stamp;
    count++;
    if(!arrived && count>=3 && last-first>=450) pending=arrived=true;
  }
  function confirmed(now){return count>=3 && last-first>=450 && now-last<950}
  function arrival(now){
    const ready=pending && confirmed(now);
    pending=false;
    return ready;
  }
  return {observe,confirmed,arrival,reset};
}
const voicePresence=createVoicePresence();

// Give continuous animations one soft sound on entry. Foreground interactions
// take priority and cancel any delayed facial expression.
function animationVoice(now,pose,blink){
  const dancing=!!pose?.dance,blinking=blink>0,searching=now-searchStart<3400;
  const tracking=!!target.point && !target.idle;
  const wink=!!pose?.wink,hearts=pose?.hearts!==undefined;
  let cue;
  if(dancing && !wasDancing) cue='dance';
  else if(searching && !wasSearching) cue=window.auditionCue?.('Search','curious')||'curious';
  else if(tracking && !wasTracking && target.mood==='neutral') cue='curious';
  else if(hearts && !hadHearts) cue='love';
  else if(wink && !wasWinking) cue='wink';
  else if(pose?.feeling && pose.feeling!==idleFeeling &&
          pose.feeling==='happy') cue=pose.feeling;
  else if(pose?.period && pose.period!==idlePeriod) cue=window.auditionCue?.(pose.period,cueMap[pose.period])||cueMap[pose.period];
  else if(pose?.feeling && pose.feeling!==idleFeeling) cue=pose.feeling;
  else if(pose?.weatherCue && pose.weatherCue!==weatherReaction) cue=window.auditionCue?.(pose.weatherKind,pose.weatherCue)||pose.weatherCue;
  else if(blinking && !wasBlinking && !dancing) cue='blink';
  wasDancing=dancing;wasBlinking=blinking;wasSearching=searching;
  wasTracking=tracking;wasWinking=wink;hadHearts=hearts;
  if(pose?.period) idlePeriod=pose.period;
  if(pose?.feeling) idleFeeling=pose.feeling;
  weatherReaction=pose?.weatherCue;
  // Idle hearts, stored moods, search animations and raw motion are visual
  // states, not invitations to speak. Never queue an old arrival for later.
  const arrival=voicePresence.arrival(now);
  if(cuePrefs.mode==='voice' && cue!=='blink'){
    if(!arrival || now<nextIdleSpeech || target.mood!=='neutral' || !tracking) return;
    cue='curious';
    nextIdleSpeech=now+60000;
  }
  if(cue && !reaction && !touching && !down && !rest.asleep && now>=manualUntil &&
     !pendingMood && panel.hidden) playCue(cue);
}

function voiceFrame(now){
  if(window.voiceTour){wasSleeping=rest.asleep;return}
  const waking=wasSleeping && !rest.asleep;
  if(rest.asleep && !wasSleeping) playCue('sleep',true);
  wasSleeping=rest.asleep;
  if(rest.asleep) return;
  const repeatable=reaction?.kind==='Tickle' || reaction?.kind==='Pet';
  // The eye animation lingers after release. Only fresh movement can start
  // another clip, and a long frame never creates a backlog of repeats.
  const repeat=repeatable && touching && down && now-reaction.last<300 &&
    now>=nextTouchCue && now>=echoUntil && (window.nativeReactions || !cueAudio || cueAudio.ended);
  if(reaction && (reaction!==previousReaction || repeat)){
    let name=reaction.previewCue || cueMap[reaction.kind];
    if(reaction.kind==='Tickle'){
      name=otherLaugh?'laugh':'giggle';
      otherLaugh=!otherLaugh;
    }
    // Let the poke settle quietly even when it lowered the saved mood.
    if(reaction.kind==='Poke') idleFeeling='calm';
    if(window.auditionCue){
      const kind=reaction.plan||reaction.kind;
      name=window.auditionCue(kind,name);
    }
    const duration=playCue(name,true);
    nextTouchCue=repeatable && duration ? now+duration+120 : Infinity;
  }else if(waking && !reaction && !(now<window.quietWakeUntil)) playCue('wake',true);
  previousReaction=reaction;
  if(target.mood!==previousMood){
    previousMood=target.mood;
    pendingMood=cueMap[target.mood];
  }
  if(cuePrefs.mode==='voice' && (!voicePresence.confirmed(now) || target.mood==='neutral')){
    pendingMood=undefined;
  }
  if(reaction || waking || !target.point || target.idle || touching || down ||
     now<manualUntil || now-searchStart<3400 || listening || document.hidden || !cuePrefs.on){
    pendingMood=undefined;
  }else if(pendingMood && now>=echoUntil){
    playCue(pendingMood);
    pendingMood=undefined;
  }
}
