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
const cuePrefs={on:true,volume:65};
try{
  const saved=JSON.parse(localStorage.getItem('milo.voice.v1'));
  if(typeof saved?.on==='boolean') cuePrefs.on=saved.on;
  if([35,65,100].includes(saved?.volume)) cuePrefs.volume=saved.volume;
}catch{}
const cueURLs=new Map();
let cueAudio,echoUntil=-Infinity,previousReaction,otherLaugh=false;
let nextTouchCue=Infinity;
let previousMood='neutral',pendingMood,wasSleeping=false;
let wasDancing=false,wasBlinking=false,wasSearching=false,wasTracking=false;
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
  cueToggle.textContent=cuePrefs.on?'Voice on':'Voice off';
  cueToggle.setAttribute('aria-pressed',String(cuePrefs.on));
  cueVolume.textContent='Volume '+cuePrefs.volume+'%';
  voiceSamples.hidden=!cuePrefs.on;
  cuePreview.disabled=!cuePrefs.on;
  cuePreview.style.opacity=cuePrefs.on?'1':'.45';
}
function stopCue(){
  nextTouchCue=Infinity;
  cueAudio?.pause();
  cueAudio=undefined;
  if(window.nativeReactions && performance.now()<echoUntil) report('cue::0');
  echoUntil=-Infinity;
}
function playCue(name,direct=false){
  const now=performance.now();
  if(!cuePrefs.on || !cueDuration[name] || document.hidden || listening ||
      (!direct && (now<echoUntil || frozen))) return;
  if(cueAudio) cueAudio.pause();
  const volume=cuePrefs.volume/100*(playbackActive(now) ? .75 : 1);
  // Gate recognition during the clip and a short tail for room echo.
  echoUntil=now+cueDuration[name]+220;
  if(keywordReady) keywordWorker?.postMessage('reset');
  if(window.nativeReactions){
    report('cue:'+name+':'+volume);
    return;
  }
  // Expo Go does not include Milo's native short-sound player.
  if(!cueURLs.has(name)){
    const bytes=Uint8Array.from(atob(cueMP3[name]),c=>c.charCodeAt(0));
    cueURLs.set(name,URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'})));
  }
  const clip=cueAudio=new Audio(cueURLs.get(name));
  clip.volume=volume;
  clip.onended=()=>{if(clip===cueAudio) echoUntil=performance.now()+140};
  clip.play().catch(()=>{if(clip===cueAudio) echoUntil=-Infinity});
}
function saveCuePrefs(){
  updateCueControls();
  try{localStorage.setItem('milo.voice.v1',JSON.stringify(cuePrefs))}catch{}
}
cueToggle.onclick=()=>{
  cuePrefs.on=!cuePrefs.on;
  saveCuePrefs();
  if(cuePrefs.on) playCue('hello',true);
  else stopCue();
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

// Give continuous animations one soft sound on entry. Foreground interactions
// take priority and cancel any delayed facial expression.
function animationVoice(now,pose,blink){
  const dancing=!!pose?.dance,blinking=blink>0,searching=now-searchStart<3400;
  const tracking=!!target.point && !target.idle;
  const wink=!!pose?.wink,hearts=pose?.hearts!==undefined;
  let cue;
  if(dancing && !wasDancing) cue='dance';
  else if(searching && !wasSearching) cue='curious';
  else if(tracking && !wasTracking && target.mood==='neutral') cue='curious';
  else if(hearts && !hadHearts) cue='love';
  else if(wink && !wasWinking) cue='wink';
  else if(pose?.feeling && pose.feeling!==idleFeeling &&
          pose.feeling==='happy') cue=pose.feeling;
  else if(pose?.period && pose.period!==idlePeriod) cue=cueMap[pose.period];
  else if(pose?.feeling && pose.feeling!==idleFeeling) cue=pose.feeling;
  else if(pose?.weatherCue && pose.weatherCue!==weatherReaction) cue=pose.weatherCue;
  else if(blinking && !wasBlinking && !dancing) cue='blink';
  wasDancing=dancing;wasBlinking=blinking;wasSearching=searching;
  wasTracking=tracking;wasWinking=wink;hadHearts=hearts;
  if(pose?.period) idlePeriod=pose.period;
  if(pose?.feeling) idleFeeling=pose.feeling;
  weatherReaction=pose?.weatherCue;
  if(cue && !reaction && !touching && !down && !rest.asleep && now>=manualUntil &&
     !pendingMood && panel.hidden) playCue(cue);
}

function voiceFrame(now){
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
    playCue(name,true);
    nextTouchCue=repeatable && cuePrefs.on && !document.hidden && !listening
      ? now+cueDuration[name]+120 : Infinity;
  }else if(waking && !reaction) playCue('wake',true);
  previousReaction=reaction;
  if(target.mood!==previousMood){
    previousMood=target.mood;
    pendingMood=cueMap[target.mood];
  }
  if(reaction || waking || !target.point || target.idle || touching || down ||
     now<manualUntil || now-searchStart<3400 || listening || document.hidden || !cuePrefs.on){
    pendingMood=undefined;
  }else if(pendingMood && now>=echoUntil){
    playCue(pendingMood);
    pendingMood=undefined;
  }
}
