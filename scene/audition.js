// The playback mode and last speaker are independent of mute and volume.
const auditionPanel=document.createElement('details');
auditionPanel.innerHTML=`<summary>Voice options</summary>
  <section></section><small></small><section></section>
  <style>
    #cartoonLines{display:grid;grid-template-columns:repeat(3,1fr);gap:.35em;padding:.5em 0}
    #cartoonLines[hidden]{display:none}
    #cartoonLines b{grid-column:1/-1;color:#93b6c9;padding:.45em 0;font-size:.85em}
    #cartoonLines button[aria-pressed=true],#voiceChoice button[aria-pressed=true]{color:#75f4d5;background:#174747}
  </style>`;
const soundsMode=document.getElementById('soundsMode');
const spokenMode=document.getElementById('spokenMode');
document.getElementById('reactionMode').after(auditionPanel);
soundsMode.onclick=()=>chooseVoice('Original');
spokenMode.onclick=()=>chooseVoice(cuePrefs.speaker);
const [voices,lines]=auditionPanel.querySelectorAll('section');
voices.id='voiceChoice';
lines.id='cartoonLines';
const hint=auditionPanel.querySelector('small');
const lineGroups={
  'Touch and affection':'Pet|Tickle|Poke|Huff|Hearts|Blush',
  'Expressions':'happy|sad|neutral|surprise|Wink|Blink|Shh|Sigh',
  'Gestures':'Hello|Thumbs up|Thumbs down|Peace|Hand heart|Open palm|Fist|Point up|I love you|Clap',
  'Greetings':'Owner|Friend|Visitor',
  'Movement':'Pickup|Fright|Dizzy|Look left|Look right',
  'Personality':'Bored|Shy|Excited|Confused|Peekaboo|Startled|Lonely|Sneeze',
  'Rest and activity':'Sleep|Wake|Yawn|Dream|Stretch|Standby|Dance|Search|Listening|Idle',
  'Assistant':'Ready|Checking|Saved|Scheduled|What time|Unable|Retry',
  'My plan':'Reminder|Progress|Complete',
  'Power':'Charge|Unplug|Low|Full',
  'Time of day':'Morning|Afternoon|Evening|Night',
  'Weather':'Sun|Rain|Storm|Cold|Hot|Fog|Moon|Glance'
};
const lineButtons=new Map();
const playAll=document.createElement('button');
playAll.style.gridColumn='1/-1';
lines.append(playAll);
let chosen,sequence=0;
function endTour(){
  sequence++;
  window.voiceTour=false;
  playAll.textContent='Play all';
  for(const b of lineButtons.values()) b.setAttribute('aria-pressed','false');
}
function chooseVoice(value,save=true){
  if(chosen===value) return;
  endTour();
  stopCue();
  chosen=value;
  const spoken=value!=='Original';
  cuePrefs.mode=spoken?'voice':'sounds';
  if(spoken) cuePrefs.speaker=value;
  soundsMode.setAttribute('aria-pressed',String(!spoken));
  spokenMode.setAttribute('aria-pressed',String(spoken));
  auditionPanel.hidden=!spoken;
  auditionPanel.open=spoken && save;
  for(const b of voices.children) b.setAttribute('aria-pressed',String(b.textContent===chosen));
  hint.textContent='Tap a reaction three times to hear all its lines. Yawns, sneezes and rest use sounds.';
  if(save) saveCuePrefs();
}
function tryVoice(kind,tour=false){
  endTour();
  if(!cuePrefs.on || playbackActive(performance.now()) || listening || document.hidden){
    hint.textContent='Turn audio on, pause music and finish listening first.';
    return;
  }
  const token=sequence;
  const keys=[...lineButtons.keys()];
  const index=keys.indexOf(kind);
  window.voiceTour=tour;
  if(tour) playAll.textContent='Stop · '+(index+1)+' / '+keys.length;
  hint.textContent=chosen+' · '+kind;
  lineButtons.get(kind)?.setAttribute('aria-pressed','true');
  playCue(chosen+kind,true);
  const current=cueAudio;
  if(!current) return;
  current.addEventListener('pause',()=>{
    if(!current.ended && token===sequence) endTour();
  },{once:true});
  current.addEventListener('ended',()=>{
    if(token!==sequence) return;
    if(!tour || !keys[index+1]) return endTour();
    setTimeout(()=>{
      if(token!==sequence) return;
      if(panel.hidden || !auditionPanel.open || current!==cueAudio) return endTour();
      tryVoice(keys[index+1],true);
    },650); // Leave time for a tablet music check between lines.
  },{once:true});
}
window.stopVoiceTour=()=>{
  if(window.voiceTour){endTour();stopCue()}
};
auditionPanel.ontoggle=()=>{if(!auditionPanel.open) window.stopVoiceTour()};
playAll.onclick=()=>{
  if(playAll.textContent!=='Play all'){endTour();stopCue()}
  else tryVoice(lineButtons.keys().next().value,true);
};
for(const value of ['Pip','Buddy']){
  const b=document.createElement('button');
  b.textContent=value;
  b.onclick=()=>{chooseVoice(value);tryVoice('Hello')};
  voices.append(b);
}
for(const [group,kinds] of Object.entries(lineGroups)){
  const heading=document.createElement('b');
  heading.textContent=group;
  lines.append(heading);
  for(const kind of kinds.split('|')){
    if(!cueDuration['Pip'+kind] || !cueDuration['Buddy'+kind]) continue;
    const b=document.createElement('button');
    b.textContent=kind[0].toUpperCase()+kind.slice(1);
    b.onclick=()=>tryVoice(kind);
    lines.append(b);
    lineButtons.set(kind,b);
  }
}
chooseVoice(cuePrefs.mode==='voice'?cuePrefs.speaker:'Original',false);
const spokenSounds={purr:'Pet',giggle:'Tickle',laugh:'Tickle',grumpy:'Poke',
  hello:'Hello',hush:'Shh',love:'Hearts',curious:'Glance',delight:'Excited',
  happy:'happy',sad:'sad',surprise:'surprise',dance:'Dance',Sway:'Fright'};
window.auditionCue=(kind,fallback)=>{
  if(chosen==='Original') return fallback;
  const key=chosen+(spokenSounds[kind]||kind);
  return cueDuration[key]?key:fallback;
};
