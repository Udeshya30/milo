// Only the four scores and the time of the last change persist.
function createPersonality(){
  const base={happiness:55,energy:65,curiosity:45,affection:15};
  const changes={
    Pet:[14,3,-4,6],Tickle:[13,-6,14,3],Poke:[-22,-3,6,0],
    'Open palm':[7,4,13,2],'I love you':[18,6,2,8],Clap:[9,5,8,2],
    Hello:[7,4,13,2],Peace:[8,4,10,2],'Thumbs up':[12,6,6,3],
    'Thumbs down':[-13,-2,0,0],'Hand heart':[18,6,2,8],Shh:[0,-6,-12,0]
  };
  const names=Object.keys(base);
  let saved,last=new Map();
  function load(record){
    saved=record;
    last.clear();
  }
  function read(now){
    if(!saved) return {...base};
    const minutes=Math.max(0,now-saved.at)/60000;
    const values={...base};
    for(const key of names){
      const decay=key==='affection'?1:Math.exp(-minutes/(key==='curiosity'?5:20));
      values[key]+=(saved[key]-base[key])*decay;
    }
    return values;
  }
  function learn(kind,now){
    if(!Object.hasOwn(changes,kind)) return;
    const gap=now-(last.get(kind)??-Infinity);
    if(gap>=0 && gap<(kind==='Pet'||kind==='Tickle'||kind==='Poke'?1400:8000)) return;
    last.set(kind,now);
    const values=read(now);
    names.forEach((key,i)=>values[key]=Math.max(0,Math.min(100,values[key]+changes[kind][i])));
    saved={...values,at:now};
    return saved;
  }
  return {read,load,learn,names};
}

function moodName({happiness,energy,curiosity,affection}){
  if(happiness<40) return 'Grumpy';
  if(energy<38) return 'Tired';
  if(happiness>=80 && energy>=60) return 'Excited';
  if(curiosity>=65) return 'Curious';
  if(happiness>=65) return 'Happy';
  if(affection>=50) return 'Affectionate';
  return 'Calm';
}

const personality=createPersonality();
let feelings=personality.read(Date.now()),memoryReady=false,nextMoodRead=0;
const moodTitle=document.getElementById('moodTitle');
const memoryNote=document.getElementById('memoryNote');
const resetMemory=document.getElementById('resetMemory');
let confirmUntil=0;
function refreshMood(){
  feelings=personality.read(Date.now());
  if(panel.hidden) return;
  moodTitle.textContent=moodName(feelings);
  for(const key of personality.names){
    const score=Math.round(feelings[key]);
    document.getElementById(key+'Score').textContent=score;
    document.getElementById(key+'Bar').style.width=score+'%';
  }
  if(Date.now()>confirmUntil) resetMemory.textContent='Reset mood and affection';
}
window.loadPersonality=(record,error)=>{
  if(!error){
    personality.load(record);
    memoryReady=true;
  }
  memoryNote.textContent=error?'Memory unavailable. Try reopening Milo.':'Saved on this device';
  refreshMood();
};
window.memoryResult=(ok,reset)=>{
  if(ok && reset){
    personality.load(null);
    memoryReady=true;
    refreshMood();
  }
  memoryNote.textContent=ok?(reset?'Mood and affection reset':'Saved on this device'):'Could not save memory. Try again.';
};
resetMemory.onclick=()=>{
  if(Date.now()>confirmUntil){
    confirmUntil=Date.now()+4000;
    resetMemory.textContent='Tap again to confirm reset';
    return;
  }
  confirmUntil=0;
  resetMemory.textContent='Reset mood and affection';
  report('memory:reset');
};
function rememberInteraction(kind){
  if(!memoryReady) return;
  const record=personality.learn(kind,Date.now());
  if(!record) return;
  refreshMood();
  report('memory:'+JSON.stringify(record));
}

// Only layer mood on idle animation. Leave tracking, sleep and deliberate reactions intact.
const feelingSounds={Calm:'calm',Happy:'happy',Grumpy:'calm',Curious:'curious',
  Tired:'sigh',Excited:'delight',Affectionate:'love'};
function expressMood(pose,now){
  if(!pose) return;
  pose.feeling=feelingSounds[moodName(feelings)];
  const happy=Math.max(0,(feelings.happiness-55)/45);
  const grumpy=Math.max(0,(55-feelings.happiness)/55);
  const affection=Math.max(0,(feelings.affection-15)/85);
  const curious=(feelings.curiosity-45)/55;
  const energy=(feelings.energy-65)/65;
  const bounce=Math.sin(now/330)**2;
  pose.smile=Math.min(1,(pose.smile+.5*happy+.2*affection)*(1-grumpy));
  pose.lift+=energy*.13+happy*.1*bounce;
  pose.lean=(pose.lean||0)+.12*curious*Math.sin(now/750);
  pose.tired=Math.min(.88,(pose.tired||0)+Math.max(0,-energy)*.4);
  if(affection>.12 && grumpy<.15){
    pose.blush=affection*(.47+.2*Math.sin(now/550));
    if(feelings.affection>=50 && now%12000<2100){
      pose.hearts=now%12000;
      pose.blush*=Math.sin(Math.PI*pose.hearts/2100);
    }
  }
  return pose;
}
