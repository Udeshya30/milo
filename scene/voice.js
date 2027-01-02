let voiceStrength=0,voiceEnergy=0;
let nameStartsSpeech=false,voicePending=false,wakeGuard=0;
window.armVoice=value=>{
  nameStartsSpeech=!!value;
  if(keywordReady) keywordWorker.postMessage(value?'armed':'legacy');
};
function heardWakeWord(){
  if(!nameStartsSpeech) return beginListening(true);
  const now=performance.now();
  if(window.capturingTask || voicePending || broadcast || now<wakeGuard || now<echoUntil) return;
  wakeGuard=now+1500;
  heardLine.textContent='Milo detected · starting voice';
  wake(now);
  report('planner:wake');
}
let keywordWorker,keywordURL,keywordBoot,micOn=false,keywordReady=false;
function releaseKeyword(){
  clearTimeout(keywordBoot);
  keywordReady=false;
  keywordWorker?.terminate();
  keywordWorker=null;
}
const micButton=document.getElementById('mic');
let searchStart=-Infinity,callAt=-Infinity;
function callMilo(){
  const now=performance.now();
  if(now-callAt<2600 || document.hidden) return;
  callAt=searchStart=now;
  wake(now);
  if(frozen) freezeButton.click();
  reaction=null;
  manualUntil=0;
  blinkAt=now+2900;
  target={x:0,y:-.12,mood:'surprise'};
  until=now+3500;

}
function search(now){
  const elapsed=now-searchStart;
  if(listening && elapsed>=850){
    target.x=0;target.y=-.13;target.mood='surprise';
    return true;
  }
  if(elapsed>=3400 || elapsed<0) return false;
  target.x=.72*Math.sin(Math.PI*2*elapsed/1650);
  target.y=-.12+.16*Math.sin(Math.PI*2*elapsed/2700);
  target.mood=elapsed<550?'surprise':'neutral';
  return true;
}
micButton.onclick=()=>report(micButton.textContent==='Mic settings'?'mic:settings':'mic:toggle');
const inputLine=document.getElementById('input');
const dbLine=document.getElementById('db');
const levelBar=document.getElementById('level');
const speechLine=document.getElementById('speech');
let lastInput=-Infinity,lastProcessed=-Infinity,lastSound=-Infinity,speechError=false;
function meterStatus(){
  if(panel.hidden || document.hidden) return;
  const now=performance.now();
  if(!micOn || now-lastInput>2200){
    levelBar.style.transform='scaleX(0)';
    dbLine.textContent='— dBFS';
    inputLine.textContent=micOn?'No audio frames':micButton.textContent;
  }
  updateMusicStatus(now);
  const text=voicePending?'Processing request…':window.capturingTask?'Recording request…':!micOn?'Speech paused':speechError?'Speech error · retry mic':
    !keywordReady?'Loading speech…':rest.asleep?'Asleep · sound wake':
    listening?'Listening…':now-lastProcessed>2500?'Waiting for speech engine':
    nameStartsSpeech?'Say Milo, Hi Milo or Hello Milo':'Listening for '+nameSound.textContent;
  if(speechLine.textContent!==text) speechLine.textContent=text;
}
setInterval(meterStatus,500);
window.inputLevel=db=>{
  if(window.capturingTask) voiceStrength=Math.min(1,Math.max(0,(db+62)/36));
  if(!micOn) return;
  lastInput=performance.now();
  if(panel.hidden || document.hidden) return;
  inputLine.textContent=lastInput-lastSound<650?'Sound detected':db<=-90?'Silent input':db<-52?'Quiet':'Audio live';
  dbLine.textContent=db+' dBFS';
  levelBar.style.transform='scaleX('+Math.max(0,Math.min(1,(db+80)/75))+')';
};
window.speechFailed=()=>{
  speechError=true;
  keywordReady=false;
  finishListening();
  meterStatus();
};
window.micStatus=label=>{
  micButton.textContent=label;
  micOn=label==='Mic on';
  if(micOn && keywordURL && !keywordWorker) startKeyword();
  micButton.setAttribute('aria-pressed',String(micOn));
  meterStatus();
};
window.pauseKeyword=()=>{
  micOn=false;
  lastInput=lastProcessed=lastSound=-Infinity;
  window.micStatus('Mic paused');
  if(listening){finishListening();manualUntil=until=0;heardLine.textContent="Listening paused"}

  releaseKeyword();
};
window.loadKeyword=()=>{
  const raw=atob(window.keywordParts.join(''));
  window.keywordParts=[];
  const source=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++) source[i]=raw.charCodeAt(i);
  if(keywordURL) URL.revokeObjectURL(keywordURL);
  keywordURL=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  startKeyword();
};
function startKeyword(){
  releaseKeyword();
  const worker=keywordWorker=new Worker(keywordURL);
  const failed=()=>{
    if(worker!==keywordWorker) return;
    releaseKeyword();
    window.speechFailed();
    report('mic:error');
  };
  keywordBoot=setTimeout(failed,12000);
  worker.onerror=failed;
  worker.onmessage=({data})=>{
    if(worker!==keywordWorker) return;
    if(data==='ready'){
      clearTimeout(keywordBoot);
      keywordReady=true;
      speechError=false;
      if(nameSound.textContent==='Mee-lo') worker.postMessage('mee');
      if(nameStartsSpeech) worker.postMessage('armed');
      meterStatus();
      report('mic:ready');
      return;
    }
    if(!micOn || document.hidden) return;
    if(data==='processing'){if(lastProcessed===-Infinity)report('[Milo] speech engine processing');lastProcessed=performance.now();return}
    if(data.partial){
      if(listening) heardLine.textContent='Guess · '+data.partial;
      return;
    }
    if(data==='wake') heardWakeWord();
    if(listening && typeof data==='object') runCommand(data.action,data.phrase);
  };
}
window.soundActivity=standout=>{
  if(performance.now()<echoUntil) return;
  lastSound=performance.now();
  if(!micOn || document.hidden) return;
  if(playbackActive(lastSound)){
    if(standout && lastSound>=dance.soundAfter && danceIdle(lastSound) && !reaction && !frozen){
      dance.soundAfter=lastSound+7500;
      searchStart=lastSound;
      wake(lastSound);
    }
    return;
  }
  if(rest.asleep){
    // The wake-up clip suppresses keyword audio while it plays. Keep this
    // particular sound-triggered wake quiet so we hear the whole name.
    if(nameStartsSpeech) window.quietWakeUntil=lastSound+1400;
    callMilo();
  }
  else rest.lastMotion=performance.now();
};
window.micAudio=(encoded,rate)=>{
  if(!micOn || document.hidden || (!broadcast && (!keywordReady || (rest.asleep && !nameStartsSpeech)))) return;
  if(!broadcast && performance.now()<echoUntil) return;
  const bytes=atob(encoded);
  const buffer=new Uint8Array(bytes.length);
  for(let i=0;i<bytes.length;i++) buffer[i]=bytes.charCodeAt(i);
  let pcm=new Int16Array(buffer.buffer);
  if(broadcast) liveAudio(pcm,rate);
  if(!keywordReady || (rest.asleep && !nameStartsSpeech) || window.capturingTask || voicePending || performance.now()<echoUntil) return;
  if(rate!==16000){
    const converted=new Int16Array(Math.round(pcm.length*16000/rate));
    for(let i=0;i<converted.length;i++) converted[i]=pcm[Math.floor(i*rate/16000)];
    pcm=converted;
  }
  keywordWorker.postMessage(pcm.buffer,[pcm.buffer]);
};


const heardLine=document.getElementById('heard');
const listenButton=document.getElementById('listen');
const playButton=document.getElementById('play');
let listening=false,playing=false,listenTimer,heardName=false;
window.musicStatus=({label,title,playing:active,volume})=>{
  const now=performance.now();
  const wasPlaying=playbackActive(now);
  playing=active;
  // Android also reports Milo's audio. Discard duplicate readings on pause.
  dance.tabletUntil=-Infinity;
  playbackChanged(now,wasPlaying);
  playButton.textContent=active?'Pause':'Play';
  document.getElementById('track').textContent=label+' · '+volume+'% '+title;
};
function finishListening(){
  clearTimeout(listenTimer);
  if(listening) report('music:restore');
  listening=false;
  listenButton.textContent='Listen';
}
function beginListening(fromVoice){
  if(!micOn || !keywordReady){
    heardLine.textContent=micOn?'Speech not ready':'Enable mic first';
    return;
  }
  stopCue();
  clearTimeout(listenTimer);
  if(!fromVoice) keywordWorker.postMessage('listen');
  const now=performance.now();
  wake(now);
  if(frozen) freezeButton.click();
  searchStart=fromVoice?now:-Infinity;
  reaction=null;
  heardName=fromVoice;
  listening=true;
  target={x:0,y:-.13,mood:'surprise'};
  manualUntil=until=now+5500;
  heardLine.textContent=fromVoice?'Milo detected':'Manual listening';
  meterStatus();
  listenButton.textContent='Cancel';
  report('music:duck');
  listenTimer=setTimeout(()=>{
    keywordWorker.postMessage('reset');
    runCommand('','');
  },5500);
}
function runCommand(action,phrase){
  finishListening();
  const now=performance.now();
  wake(now);
  manualUntil=now;
  searchStart=-Infinity;
  heardLine.textContent=phrase?'Heard · '+phrase:'Try again · say Milo';
  if(['ask','tasks','reminder','showPlan'].includes(action)){
    report('planner:'+action);
    return;
  }
  if(!action && heardName){
    window.assistantReply('Hello');
    return;
  }
  if(action==='sleep'){
    playing=false;
    report('music:sleep');
    reaction=null;
    if(frozen) freezeButton.click();
    rest.lastMotion=now-quietPeriod;
    checkRest(now,[]);
    return;
  }
  if(!action){callAt=-Infinity;callMilo();heardLine.textContent='No match · try again';return}
  if(action==='wink') wink();
  if(action==='smile') reactTo('Hello',now);
  if(['play','pause','next','previous','louder','softer'].includes(action)) report('music:'+action);
  const direction=['next','right'].includes(action)?.82:['previous','left'].includes(action)?-.82:0;
  target={x:action?direction:-.26,y:action?0:-.48,mood:!action?'sad':action==='cancel'?'neutral':'happy'};
  manualUntil=until=now+1150;
}
listenButton.onclick=()=>{
  if(!listening) return beginListening(false);
  keywordWorker.postMessage('reset');
  runCommand('cancel','cancel');
};
for(const id of ['previous','next','choose','play']){
  document.getElementById(id).onclick=()=>{
    if(listening) listenButton.click();
    wake(performance.now());
    report('music:'+(id==='play' && playing?'pause':id));
  };
}

const nameSound=document.getElementById('nameSound');
nameSound.onclick=()=>{
  if(!keywordReady || listening) return;
  const alternate=nameSound.textContent==='My-lo';
  nameSound.textContent=alternate?'Mee-lo':'My-lo';
  keywordWorker.postMessage(alternate?'mee':'my');
  heardLine.textContent='Wake word · '+nameSound.textContent;
};
