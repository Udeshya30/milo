const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const cueDuration=require('../audio/voiceDurations.json');
function start(saved={}){
  const log=[],elements={};
  const document={createElement:()=>({}),getElementById:id=>elements[id]={
    style:{},setAttribute(){},samples:[],querySelector(){return {append:b=>this.samples.push(b)}}
  },addEventListener(){}};
  const storage={getItem:key=>saved[key],setItem:(key,value)=>saved[key]=value};
  const source=fs.readFileSync('scene/reactions.js','utf8');
  const api=new Function('window','document','localStorage','report','cueDuration',`
    let now=0,reaction=null,touching=false,down=null,keywordReady=false,listening=false,frozen=false;
    const panel={hidden:true};let manualUntil=0,searchStart=-Infinity,target={mood:'neutral'},rest={asleep:false};
    const performance={now:()=>now},playbackActive=()=>false;
    ${source}
    return {cueMap,rest,target,tappedMood,voicePresence,animate(t,pose,blink=0){now=t;animationVoice(t,pose,blink)},contact(value){touching=value;down=value?{}:null},frame(t,r){now=t;reaction=r;voiceFrame(now)},get echo(){return echoUntil}};
  `)({nativeReactions:true},document,storage,msg=>log.push(msg),cueDuration);
  return {...api,log,elements};
}
test('all emotions, touch, greetings, battery and gesture cues have bundled clips',()=>{
  const {cueMap}=start();
  for(const name of ['Tickle','Poke','Pet','Wink','Sigh','Hello','Shh','Owner','Friend','Visitor',
    'Thumbs up','Thumbs down','Peace','Hand heart','Open palm','Fist','I love you','Clap','Point up',
    'Charge','Unplug','Full','Low','happy','sad','neutral','surprise']){
    assert.ok(cueDuration[cueMap[name]],name);
  }
  for(const name of Object.keys(cueDuration)){
    const file='modules/milo-viewer/android/src/main/assets/milo/'+name+'.mp3';
    assert.ok(fs.statSync(file).size>1000);
    assert.ok(cueDuration[name]>100 && cueDuration[name]<2000);
  }
});
test('short tickles play once and alternate, then petting hums',()=>{
  const {frame,log}=start();
  const tickle={kind:'Tickle'};
  frame(0,tickle);frame(100,tickle);frame(400,tickle);
  frame(2600,{kind:'Tickle'});frame(4800,{kind:'Pet'});
  assert.deepEqual(log,['cue:giggle:0.65','cue:laugh:0.65','cue:purr:0.65']);
});
test('sleep and wake sound once, mute and volume survive a reload',()=>{
  const saved={};
  const {frame,rest,log,elements}=start(saved);
  rest.asleep=true;frame(100);frame(5000);
  rest.asleep=false;frame(9100);frame(9600);
  assert.deepEqual(log,['cue:sleep:0.65','cue:wake:0.65']);
  elements.cueVolume.onclick();
  elements.cueToggle.onclick();
  const next=start(saved);
  next.frame(0,{kind:'Poke'});
  assert.deepEqual(next.log,[]);
  next.elements.cueToggle.onclick();
  assert.deepEqual(next.log,['cue:hello:1']);
});
test('each facial change plays once, with no repeats during a sustained smile',()=>{
  const {frame,target,log}=start();
  target.point={x:.5,y:.5};
  target.mood='happy';frame(0);frame(3500);
  target.mood='sad';frame(3700);
  target.mood='surprise';frame(6000);
  assert.deepEqual(log,['cue:happy:0.65','cue:sad:0.65','cue:surprise:0.65']);
});

test('preview menu plays every installed voice and follows mute',()=>{
  const {elements,log}=start();
  const {voiceSamples,cueToggle}=elements;
  for(const sample of voiceSamples.samples) sample.onclick();
  assert.deepEqual(log.map(line=>line.split(':')[1]).sort(),Object.keys(cueDuration).sort());
  cueToggle.onclick();
  assert.equal(voiceSamples.hidden,true);
});

test('continuous tickles alternate laughs without restarting the animation or overlapping',()=>{
  const {frame,log,contact}=start();
  const tickle={kind:'Tickle'};
  contact(true);
  for(let t=0;t<=3700;t+=20){
    tickle.last=t;
    frame(t,tickle);
  }
  assert.deepEqual(log.map(x=>x.split(':')[1]),['giggle','laugh','giggle','laugh']);
  contact(false);
  frame(5100,tickle);
  assert.equal(log.length,4);
});

test('petting repeats only on fresh movement and mute cancels the next hum',()=>{
  const {frame,log,contact,elements}=start();
  const pet={kind:'Pet',last:0};
  contact(true);
  frame(0,pet);
  pet.last=1700;
  frame(1700,pet);
  assert.equal(log.length,1);
  frame(2050,pet);
  assert.equal(log.length,1);
  pet.last=2100;
  frame(2100,pet);
  assert.deepEqual(log,['cue:purr:0.65','cue:purr:0.65']);
  elements.cueToggle.onclick();
  pet.last=4400;
  frame(4400,pet);
  assert.equal(log.filter(m=>m.startsWith('cue:purr')).length,2);
});

test('tapping through expressions works without a tracked face',()=>{
  const {log,tappedMood}=start();
  for(const mood of ['happy','sad','surprise','neutral']) tappedMood(mood);
  assert.deepEqual(log.map(m=>m.split(':')[1]),['happy','sad','surprise','calm']);
});

test('ambient reactions play once on entry and repeated frames do not retrigger them',()=>{
  const {animate,log}=start();
  for(const [i,pose] of [{dance:1},{wink:.6},{hearts:30},{weatherCue:'surprise'},
    {period:'Evening'},{feeling:'calm'}].entries()){
    animate(i*5000,pose);
    animate(i*5000+2600,pose);
  }
  animate(31000,null,.5);
  animate(31100,null,.7);
  assert.deepEqual(log.map(m=>m.split(':')[1]),['dance','wink','love','surprise','purr','calm','blink']);
});

test('when a new facial expression arrives mid-clip it plays when the channel clears',()=>{
  const {frame,target,log}=start();
  target.point={x:.5,y:.5};
  target.mood='happy';frame(0);
  target.mood='sad';frame(400);
  assert.deepEqual(log,['cue:happy:0.65']);
  frame(1250);
  assert.deepEqual(log,['cue:happy:0.65','cue:sad:0.65']);
});

test('repeated pokes give one angry hum, then happiness has its own sound',()=>{
  const {frame,animate,log}=start();
  const poke={kind:'Poke',last:0};
  frame(0,poke);
  poke.last=350;
  frame(350,poke);
  frame(2500,null);
  animate(2500,{feeling:'calm'});
  animate(4500,{feeling:'happy'});
  animate(5700,{feeling:'happy'});
  assert.deepEqual(log,['cue:grumpy:0.65','cue:happy:0.65']);
});

test('device and local playback stop current cues, silence previews and restore the saved voice level',()=>{
  const messages=[];
  const document={hidden:false,createElement:()=>({}),getElementById:()=>({
    style:{},setAttribute(){},querySelector(){return {append(){}}}
  }),addEventListener(){}};
  const read=name=>fs.readFileSync('scene/'+name+'.js','utf8');
  const check=new Function('window','document','report','cueDuration',`
    const performance={now:()=>100},panel={hidden:true},keywordReady=false,listening=false,frozen=false;
    let playing=false;
    function wake(){}
    ${read('reactions')}
    ${read('dance')}
    playCue('giggle',true);
    window.tabletMusic(true);
    playCue('purr',true);
    cuePreview.onclick();
    window.tabletMusic(false);
    playCue('happy',true);
    playing=true;
    playbackChanged(100,false);
    playCue('dance');
    playCue('giggle',true);
    playing=false;
    playbackChanged(100,true);
    playCue('wink',true);
  `);
  check({nativeReactions:true},document,m=>messages.push(m),cueDuration);
  assert.deepEqual(messages,['cue:giggle:0.65','cue::0','cue:happy:0.65','cue::0','cue:wink:0.65']);
});

test('voice mode ignores idle affection, raw motion and unconfirmed faces',()=>{
  const {animate,frame,target,voicePresence,log}=start({'milo.voice.v1':'{"mode":"voice"}'});
  target.point={x:.6,y:.3};
  animate(100,{hearts:1,feeling:'love'});
  animate(13000,{});
  animate(25000,{hearts:1});
  target.mood='happy';
  frame(25500);
  target.mood='neutral';
  frame(26000);
  for(const stamp of [27000,27000,27000,27300]) voicePresence.observe(stamp);
  animate(27400,{});
  assert.deepEqual(log,[]);
  voicePresence.observe(27500);
  animate(27510,{});
  assert.deepEqual(log,['cue:curious:0.65']);
  for(const stamp of [36000,36300,36600]) voicePresence.observe(stamp);
  animate(36700,{});
  animate(100000,{hearts:5,feeling:'love'});
  assert.equal(log.length,1);
  frame(102000,{kind:'Hand heart'});
  assert.equal(log.at(-1),'cue:love:0.65');
});
test('stale face results cannot authorize speech after a camera reset',()=>{
  const {voicePresence:p}=start();
  for(const stamp of [0,120,240])p.observe(stamp);
  assert.equal(p.confirmed(250),false);
  p.observe(490);
  assert.equal(p.confirmed(500),true);
  assert.equal(p.confirmed(1600),false);
  p.reset();
  p.observe(1700);
  assert.equal(p.confirmed(1700),false);
});
