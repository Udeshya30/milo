// Compare against the median of three views. Ambiguous matches stay anonymous.
function greetingDistance(a,b){
  // Weight the middle of the face more than hair/background. Allow one pixel
  // of landmark jitter, keeping a contribution from the original alignment.
  function error(offset){
    let sum=0;
    for(let y=2;y<14;y++) for(let x=2;x<14;x++){
      const i=y*16+x;
      sum+=(a[i]-b[i+offset])**2;
    }
    return sum/144;
  }
  const center=error(0);
  let aligned=center;
  for(const offset of [-16,16,-1,1]) aligned=Math.min(aligned,error(offset)+90);
  return .25*center+.75*aligned;
}
function greetingMatch(print,profiles){
  const ranked=Object.entries(profiles).map(([slot,views])=>{
    const scores=views.map(view=>greetingDistance(print,view)).sort((a,b)=>a-b);
    return {slot,score:scores[1]};
  }).sort((a,b)=>a.score-b.score);
  if(!ranked.length || ranked[0].score>=800) return 'Visitor';
  if(ranked[1] && ranked[1].score-ranked[0].score<130) return 'Visitor';
  return ranked[0].slot;
}

function greetingGate(){
  let history=[],last=-Infinity,greeted;
  const check=(match,now,available,progress,maxGap=1500)=>{
    if(now-last>8000) greeted=undefined;
    if(now-last>maxGap) history=[];
    last=now;
    history.push(match);
    if(history.length>8) history.shift();
    const required=match==='Visitor'?5:greeted && greeted!=='Visitor' && greeted!==match?7:3;
    const hits=history.slice(-required-1).filter(value=>value===match).length;
    progress?.(Math.min(hits,required),required);
    if(hits<required || !available || greeted===match || (greeted && match==='Visitor')) return;
    greeted=match;
    return match==='Owner'?'Owner':match==='Visitor'?'Visitor':'Friend';
  };
  check.clearHistory=()=>{history=[]};
  return check;
}
function encodeViews(views){
  return btoa(String.fromCharCode(...views.flat().map(v=>v+128)));
}
function decodeViews(value){
  const bytes=Array.from(atob(value),c=>c.charCodeAt(0)-128);
  return [bytes.slice(0,256),bytes.slice(256,512),bytes.slice(512)];
}

const greetingStatus=document.getElementById('greetingStatus');
const greetingSlots=document.getElementById('greetingSlots');
// Defer the optional recognition model until enrollment is in view or a
// stored embedding needs it. Face tracking and classic matching stay available.
let identityRequested=false;
function needIdentity(){
  if(identityRequested || sfaceReady) return;
  identityRequested=true;
  recognitionLine.textContent='Loading SFace…';
  report('model:identity');
}
if(typeof IntersectionObserver!=='undefined'){
  const observer=new IntersectionObserver(entries=>{
    if(!entries.some(entry=>entry.isIntersecting) || panel.hidden) return;
    observer.disconnect();
    needIdentity();
  },{root:panel,rootMargin:'180px'});
  observer.observe(recognitionLine);
}
let featureProfiles={},classicOnly={},greetingProfiles={},greetingEnabled=false,greetingCapture,greetingTimer;
let lastClearFace=-Infinity;
let greet=greetingGate(),lastGreetingSample=-Infinity;
const matchFeedback=document.getElementById('matchFeedback');
function resetGreetingTest(){
  faceEpoch++;
  greet=greetingGate();
  lastGreetingSample=-Infinity;
  matchFeedback.textContent=greetingEnabled?'Waiting for a clear face…':'No profiles yet. Choose Learn Owner to start.';
}
function sampleGreeting(frame,face,now){
  try{greetFace(frame,face,now)}
  catch{matchFeedback.textContent='Face sample unavailable. Try again.'}
}
function cancelGreeting(){
  faceEpoch++;
  clearTimeout(greetingTimer);
  greetingCapture=null;
  greetingStatus.textContent='';
}
function saveGreeting(slot,value){
  cancelGreeting();
  greetingStatus.textContent='Saving…';
  report('greetings:'+JSON.stringify({slot,value}));
}
function startGreetingCapture(slot){
  needIdentity();
  if(!detector){
    greetingStatus.textContent='Waiting for face tracking. Check the camera preview.';
    return;
  }
  cancelGreeting();
  wake(performance.now());
  greetingCapture={slot,advanced:sfaceReady,vectors:[],views:[],started:performance.now()};
  matchFeedback.textContent='Learning…';
  greetingStatus.textContent='Look straight at Milo and hold still · 0/3';
  greetingTimer=setTimeout(()=>{
    cancelGreeting();
    resetGreetingTest();
    greetingStatus.textContent='Move closer in good light and try again.';
  },sfaceReady?20000:12000);
}
window.loadGreetings=(profiles,message)=>{
  cancelGreeting();
  greetingProfiles={};featureProfiles={};classicOnly={};
  for(const [slot,profile] of Object.entries(profiles)){
    const [classic,features]=profile.split('.');
    greetingProfiles[slot]=decodeViews(classic);
    if(features){
      try{featureProfiles[slot]=decodeFeatures(features)}catch{classicOnly[slot]=greetingProfiles[slot]}
    }else classicOnly[slot]=greetingProfiles[slot];
  }
  greetingEnabled=Object.keys(greetingProfiles).length>0;
  if(Object.keys(featureProfiles).length) needIdentity();
  greetingStatus.textContent=message;
  updateGreetingButtons();
  resetGreetingTest();
};
function updateGreetingButtons(){
  greetingSlots.replaceChildren();
  for(const [slot,label] of [['Owner','Owner'],['Friend1','Friend 1'],['Friend2','Friend 2']]){
    const row=document.createElement('section');
    const add=document.createElement('button');
    const upgrade=sfaceReady && classicOnly[slot];
    add.textContent=(upgrade?'Upgrade ':greetingProfiles[slot]?'Update ':'Learn ')+label;
    if(sfaceReady && featureProfiles[slot]) add.textContent+=' · SFace';
    add.disabled=!!featureProfiles[slot] && !sfaceReady;
    add.onclick=()=>startGreetingCapture(slot);
    row.append(add);
    if(greetingProfiles[slot]){
      const remove=document.createElement('button');
      remove.textContent='Forget '+label;
      remove.onclick=()=>saveGreeting(slot,null);
      row.append(remove);
    }
    greetingSlots.append(row);
  }
}
function greetFace(frame,face,now){
  if(!greetingCapture && !greetingEnabled) return;
  const feedback=text=>{if(!panel.hidden) matchFeedback.textContent=text};
  const points=face?.faceLandmarks[0];
  if(!points){
    feedback(detector?'No face in view.':'Waiting for face tracking…');
    return;
  }
  const stamp=face.sampleTime??now;
  if(stamp-lastGreetingSample<240 || stamp<greetingCapture?.started) return;
  lastGreetingSample=stamp;
  if(now-stamp>1000) return feedback('Camera is catching up…');
  const print=facePrint(frame,points,feedback);
  if(!print) return;
  if(sfaceReady && (greetingCapture?greetingCapture.advanced:Object.keys(featureProfiles).length)){
    if(now-lastClearFace>1500){
      faceEpoch++;
      greet.clearHistory();
    }
    lastClearFace=now;
    identifyFace(frame,points,print,now);
    return;
  }
  if(greetingCapture){
    const {slot,views}=greetingCapture;
    if(panel.hidden) return cancelGreeting();
    const changed=views.some(view=>greetingDistance(view,print)>=800);
    if(changed) views.length=0;
    feedback(changed?'Face moved. Hold still to retry.':'Clear face in view.');
    views.push(print);
    greetingStatus.textContent='Hold still · '+views.length+'/3';
    if(views.length===3) saveGreeting(slot,encodeViews(views));
    return;
  }
  const match=greetingMatch(print,greetingProfiles);
  showMatch(match,now,'Classic');
}
function processEmbedding(job,vector,now){
  if(job.capture){
    if(panel.hidden) return cancelGreeting();
    const {slot,views,vectors}=job.capture;
    const changed=vectors.some(ref=>similarity(ref,vector)<.50);
    if(changed){views.length=0;vectors.length=0}
    vectors.push(vector);views.push(job.print);
    matchFeedback.textContent=changed?'Hold steady and look at Milo.':'SFace · '+faceCost+' ms';
    greetingStatus.textContent='Learning · '+views.length+'/3';
    if(views.length===3) saveGreeting(slot,encodeViews(views)+'.'+encodeFeatures(vectors));
    return;
  }
  const result=embeddingMatch(vector,featureProfiles);
  const legacy=result.slot==='Visitor' && !result.ambiguous?greetingMatch(job.print,classicOnly):'Visitor';
  const match=legacy==='Visitor'?result.slot:legacy;
  recognitionLine.textContent='SFace · '+faceCost+' ms · similarity '+result.score.toFixed(2)+
    (result.ambiguous?' · too close':'');
  showMatch(match,now,legacy==='Visitor'?'SFace':'Classic');
}
function showMatch(match,now,engine){
  const feedback=text=>{if(!panel.hidden) matchFeedback.textContent=engine+' · '+text};
  const available=!frozen && !touching && !down && !reaction && !listening &&
    now>manualUntil && now-searchStart>3400;
  const kind=greet(match,now,available,(hits,required)=>{
    const label=match==='Visitor'?'No clear match':match.replace('Friend','Friend ');
    feedback(label+' · '+hits+'/'+required+(hits===required && match!=='Visitor'?' matched':''));
  },sfaceReady && Object.keys(featureProfiles).length?6000:1500);
  if(kind) reactTo(kind,now);
}
