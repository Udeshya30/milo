// Use the normal pose functions without sending touch, playback, sensor or
// enrollment events. Camera tracking can keep updating behind the preview.
const previewNeutral={happy:0,sad:0,surprise:0};
const previewPanel=document.getElementById('lifeControls');
const stopPreview=document.getElementById('stopPreview');
let selectedPreview;
function syncPreviewButton(){
  const button=reaction?.preview;
  if(button===selectedPreview) return;
  selectedPreview?.setAttribute('aria-pressed','false');
  selectedPreview=button;
  button?.setAttribute('aria-pressed','true');
  stopPreview.hidden=!button;
}
stopPreview.onclick=()=>{
  if(reaction?.preview){
    stopCue();
    reaction=null;
  }
  syncPreviewButton();
};
function previewGroup(title,id){
  const heading=document.createElement('h2');
  heading.textContent=title;
  const row=document.createElement('section');
  row.id=id;
  previewPanel.append(heading,row);
  return (label,kind=label,options={})=>{
    const button=document.createElement('button');
    button.textContent=label;
    button.setAttribute('aria-pressed','false');
    if(options.id) button.id=options.id;
    button.onclick=()=>{
      if(frozen) freezeButton.click();
      const now=performance.now();
      wake(now);
      life.current=null;
      if(kind==='Wink') wink();
      else reaction={kind,start:now,side:1};
      reaction.preview=button;
      reaction.previewCue=options.cue;
      reaction.previewPose=options.pose;
      if(options.period) reaction.previewPeriod=kind;
      if(options.touch) reaction.last=now+600;
      blinkAt=now+3500;
      syncPreviewButton();
    };
    row.append(button);
  };
}
function previewBase(){
  return {close:0,smile:0,lean:0,lift:0};
}
const movementPreview=previewGroup('Device motion','movementPreviews');
for(const event of [{kind:'Pickup'},{kind:'Fright',side:1},{kind:'Dizzy'},
  {kind:'Sway',side:-1},{kind:'Sway',side:1},{kind:'Sway',depth:1},{kind:'Sway',depth:-1}]){
  movementPreview(movementLabel(event),event.kind,{pose:t=>movementPose(event,t)});
}
const facePreview=previewGroup('Expressions','facePreviews');
for(const kind of ['neutral','happy','sad','surprise']){
  facePreview(kind[0].toUpperCase()+kind.slice(1),kind,{pose:t=>{
    if(t>=2400) return;
    const previewMood={...previewNeutral};
    if(kind!=='neutral') previewMood[kind]=lidCycle(t,270,1660,470);
    return {...previewBase(),previewMood};
  }});
}
facePreview('Blink','Blink',{cue:'blink',pose:t=>t<900 && {...previewBase(),close:lidCycle(t-220,95,55,155)}});
facePreview('Wink','Wink',{id:'wink'});
facePreview('Sigh');
facePreview('Wave','Hello');
facePreview('Shh','Shh',{id:'shh'});

const touchPreview=previewGroup('Touch','touchPreviews');
for(const [label,kind] of [['Head pat','Pet'],['Tickle','Tickle'],['Angry','Poke']]){
  touchPreview(label,kind,{touch:true});
}
const activityPreview=previewGroup('Sleep, music & gaze','activityPreviews');
for(const asleep of [true,false]){
  const state={asleep,since:0,woke:asleep?-Infinity:350,depth:1};
  activityPreview(asleep?'Sleep':'Wake up',asleep?'Sleep':'Wake',{cue:asleep?'sleep':'wake',pose:t=>{
    if(t>=(asleep?5400:wakeDuration+650)) return;
    return {...(restPose(t,state)||previewBase()),previewSleep:state,previewTime:t};
  }});
}
activityPreview('Dance','Dance',{cue:'dance',pose:t=>t<5600 && dancingEyes(t/535,lidCycle(t,360,4760,480),0)});
for(const [label,side] of [['Look left',-1],['Search',0],['Look right',1]]){
  activityPreview(label,label,{cue:'curious',pose:t=>t<3400 && {...previewBase(),
    lookX:side||.72*Math.sin(Math.PI*2*t/1650),lookY:side?0:-.12+.16*Math.sin(Math.PI*2*t/2700),
    lookWeight:lidCycle(t,240,2800,360),startled:side?0:lidCycle(t,100,300,150)}});
}

activityPreview('Listening','Listening',{cue:'curious',pose:t=>t<2400 && {...previewBase(),
  lookX:0,lookY:-.13,lookWeight:1,startled:lidCycle(t,100,450,320)}});
activityPreview('Idle glance','Idle',{cue:'calm',pose:t=>t<1900 && {...previewBase(),
  lookX:.4,lookY:-.18,lookWeight:lidCycle(t-320,170,320,270)}});
activityPreview('Standby','Standby',{cue:'sleep',pose:t=>t<3000 && {...previewBase(),
  close:1,lift:-.115,previewSleep:{asleep:true,since:0},previewTime:3200,dim:true}});

const personalityPreview=previewGroup('Personality','lifePreviews');
for(const [kind,[,cue]] of Object.entries(lifeClips)){
  personalityPreview(kind,kind,{cue,pose:t=>lifePose(kind,t)});
}
const affectionPreview=previewGroup('Affection','affectionPreviews');
affectionPreview('Blush','Blush',{cue:'purr',pose:t=>t<2500 && {...previewBase(),blush:lidCycle(t,350,1500,650)}});
affectionPreview('Hearts','Hearts',{cue:'love',pose:t=>t<3100 && {...previewBase(),hearts:t,blush:lidCycle(t,250,2250,600)}});
affectionPreview('Heart eyes','Owner');
const signPreview=previewGroup('Hand gestures','handPreviews');
for(const kind of ['Thumbs up','Thumbs down','Peace','Hand heart','Open palm','Fist','Point up','I love you','Clap']) signPreview(kind);
const greetingPreview=previewGroup('Face greetings','greetingPreviews');
for(const kind of ['Owner','Friend','Visitor']) greetingPreview(kind);
const powerPreview=previewGroup('Battery','batteryPreviews');
for(const kind of ['Charge','Unplug','Low','Full']){
  powerPreview(kind==='Charge'?'Charging':kind,kind,{id:kind.toLowerCase()+'Preview'});
}
const periodPreview=previewGroup('Time of day','dayPreviews');
const periodLabel=document.createElement('span');
periodLabel.id='localPeriod';
document.getElementById('dayPreviews').previousElementSibling.append(' · ',periodLabel);
for(const kind of ['Morning','Afternoon','Evening','Night']) periodPreview(kind,kind,{period:true});
const skyPreview=previewGroup('Weather','skyPreviews');
for(const [kind,cue] of Object.entries({Sun:'happy',Rain:'calm',Storm:'surprise',Cold:'sigh',Hot:'sigh',Fog:'curious',Moon:'calm'})){
  skyPreview(kind,kind,{cue,pose:t=>t<3200 && weatherEyes(previewBase(),kind,7500+t,t)});
}
skyPreview('Glance','Glance',{cue:'curious',pose:t=>t<1800 && {...previewBase(),weatherLook:lidCycle(t,420,710,670)}});
