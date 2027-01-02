const test=require('node:test');
const assert=require('node:assert/strict');
const read=file=>require('node:fs').readFileSync(file,'utf8');
const {lifeClips,lifePose,createLifeObserver}=new Function(
  read('scene/eyes.js').split('function paintEyes')[0]+read('scene/life.js').split('const life=')[0]+
  ';return {lifeClips,lifePose,createLifeObserver}')();

test('personality animations use available cues, finite poses and bounded durations',()=>{
  const sounds=require('../audio/voiceDurations.json');
  assert.equal(Object.keys(lifeClips).length,12);
  for(const [kind,[duration,sound]] of Object.entries(lifeClips)){
    assert.ok(sounds[sound]);
    for(let t=0;t<duration;t+=17){
      const pose=lifePose(kind,t);
      assert.ok(Object.values(pose).every(v=>typeof v!=='number'||Number.isFinite(v)));
      assert.ok(pose.close>=0 && pose.close<=1,kind+' '+t);
    }
    assert.equal(lifePose(kind,duration),undefined);
  }
});
const face={1:{x:.5},234:{x:.35},454:{x:.65}};
test('a brief dropout is ignored, a sustained return gets peekaboo or excitement',()=>{
  const observe=createLifeObserver();
  for(const t of [0,200,400,900,1350]) assert.equal(observe(t,face,[]),undefined);
  observe(2200,null,[]);
  assert.equal(observe(2800,face,[]),undefined);
  assert.equal(observe(3200,face,[]),'Peekaboo');
  assert.equal(observe(3500,face,[]),undefined);
  observe(9500,face,[]);
  assert.equal(observe(9900,face,[]),'Excited');
});
test('shyness requires sustained frontal presence and motion events need meaningful movement',()=>{
  const observe=createLifeObserver();
  const events=[];
  for(let i=0;i<10000;i+=200) events.push(observe(i,face,[]));
  assert.deepEqual(events.filter(Boolean),['Shy']);
  const motion=createLifeObserver();
  motion(0,null,[]);
  assert.equal(motion(1800,null,[{x:.15,mass:800}]),'Startled');
  assert.equal(motion(2300,null,[{x:.85,mass:150}]),'Confused');
});

test('quiet behavior yields to motion, sleep, standby, playback and touch',()=>{
  const rest={lastMotion:0,asleep:false,standby:false,woke:-Infinity,since:15000};
  const state=new Function('rest',`
    let blinkAt,down,touching,listening,frozen,reaction,manualUntil=0,searchStart=-Infinity;
    const wakeDuration=2100;
    const panel={hidden:true},target={x:0,mood:'neutral'},playCue=()=>{},restPose=()=>({lift:0});
    const playbackActive=()=>rest.music;
    ${read('scene/eyes.js').split('function paintEyes')[0]}
    ${read('scene/life.js')}
    life.sneeze=Infinity;
    return {livingPose,life};
  `)(rest);
  const frame=(now,other)=>state.livingPose(now,other)?.life;
  frame(6850);
  assert.equal(frame(7050),'Lonely');
  rest.lastMotion=7100;
  assert.equal(frame(7150),undefined);
  state.life.seen=14000;
  frame(14000);
  assert.equal(frame(14500),'Bored');
  frame(19300);
  assert.equal(frame(19700),'Yawn');
  assert.equal(rest.lastMotion,7100);
  rest.asleep=true;rest.since=22100;
  assert.equal(frame(28000),'Dream');
  rest.standby=true;
  assert.equal(frame(67000),undefined);
  rest.standby=rest.asleep=false;
  rest.lastMotion=rest.woke=69000;
  assert.equal(frame(69600),undefined);
  assert.equal(frame(69700,true),undefined);
  rest.music=true;
  frame(81200);
  assert.equal(frame(81400),undefined);
});
