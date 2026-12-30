// Playback is paused. Archived cues and handlers live in audio/.
let keywordWorker,micOn=false,keywordReady=false;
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
  if(elapsed>=3400 || elapsed<0) return false;
  target.x=.72*Math.sin(Math.PI*2*elapsed/1650);
  target.y=-.12+.16*Math.sin(Math.PI*2*elapsed/2700);
  target.mood=elapsed<550?'surprise':'neutral';
  return true;
}
micButton.onclick=()=>report(micButton.textContent==='Mic settings'?'mic:settings':'mic:toggle');
window.micStatus=label=>{
  micButton.textContent=label;
  micOn=label==='Mic on';
};
window.pauseKeyword=()=>{
  micOn=false;

  keywordWorker?.postMessage('reset');

};
window.loadKeyword=()=>{
  keywordReady=false;
  keywordWorker?.terminate();
  const source=Uint8Array.from(atob(window.keywordParts.join('')),c=>c.charCodeAt(0));
  window.keywordParts=[];
  const path=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  keywordWorker=new Worker(path);
  URL.revokeObjectURL(path);
  const boot=setTimeout(()=>report('mic:error'),12000);
  keywordWorker.onerror=()=>{keywordReady=false;clearTimeout(boot);report('mic:error')};
  keywordWorker.onmessage=({data})=>{
    if(data==='ready'){keywordReady=true;clearTimeout(boot);report('mic:ready')}
    if(data==='wake' && micOn && !rest.asleep) callMilo();
  };
};
window.soundActivity=()=>{
  if(!micOn || document.hidden) return;
  if(rest.asleep) callMilo();
  else rest.lastMotion=performance.now();
};
window.micAudio=(encoded,rate)=>{
  if(!micOn || !keywordReady || rest.asleep || document.hidden) return;
  let pcm=new Int16Array(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer);
  if(rate!==16000){
    const converted=new Int16Array(Math.round(pcm.length*16000/rate));
    for(let i=0;i<converted.length;i++) converted[i]=pcm[Math.floor(i*rate/16000)];
    pcm=converted;
  }
  keywordWorker.postMessage(pcm.buffer,[pcm.buffer]);
};

