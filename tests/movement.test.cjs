const test=require('node:test');
const assert=require('node:assert/strict');
const read=file=>require('node:fs').readFileSync(file,'utf8');
const {createMovementDetector,watchMovement}=new Function(read('deviceMovement.js')
  .replaceAll('export function','function')+';return {createMovementDetector,watchMovement}')();

function run(base=[0,1,0],dt=50){
  let time=0;
  const detector=createMovementDetector(),events=[];
  function move(x=0,y=0,z=0,duration=dt){
    for(let elapsed=0;elapsed<duration;elapsed+=dt){
      time+=dt;
      const event=detector({x:base[0]+x,y:base[1]+y,z:base[2]+z,timestamp:time/1000});
      if(event) events.push(event);
    }
  }
  move(0,0,0,1000);
  return {events,move};
}
test('stationary jitter, a tap and setting the tablet down do not count as lifts',()=>{
  const {move,events}=run();
  for(let i=0;i<200;i++) move(Math.sin(i)*.009,Math.cos(i)*.014,0);
  move(0,.56,0);move(0,0,0,1000);
  move(0,-.15,0,240);move(0,.17,0,220);move(0,0,0,1000);
  assert.deepEqual(events,[]);
});
test('upward force and duration distinguish a gentle pickup from a quick one',()=>{
  for(const dt of [42,65,100,200]){
    for(const base of [[0,1,0],[1,0,0],[0,0,1],[0,.6,.8]]){
      for(const [force,kind] of [[.055,'Pickup'],[.32,'Fright']]){
        const {move,events}=run(base,dt);
        const delta=base.map(v=>v*force);
        move(...delta,300);move(...delta.map(v=>-v),300);move(0,0,0,1500);
        assert.deepEqual(events.map(e=>e.kind),[kind],dt+' '+base+' '+kind);
      }
    }
  }
});
test('screen-relative sway follows both landscape orientations and depth',()=>{
  for(const [base,delta,expected] of [
    [[0,1,0],[.14,0,0],{side:1}],[[1,0,0],[0,-.14,0],{side:1}],
    [[-1,0,0],[0,-.14,0],{side:-1}],[[0,1,0],[0,0,-.14],{depth:-1}],
    [[0,1,0],[0,0,.14],{depth:1}]]){
    const {move,events}=run(base);
    move(...delta,200);
    assert.deepEqual(events,[{kind:'Sway',...expected}]);
  }
});
test('a single swing stays calm and repeated swings or fast circles give one dizzy reaction',()=>{
  for(const circle of [true,false]){
    const {move,events}=run();
    for(let i=0;i<46;i++){
      if(circle) move(.29*Math.cos(i*.45),0,.29*Math.sin(i*.45));
      else move(Math.floor(i/4)%2?.34:-.34);
      if(i<9) assert.ok(!events.some(e=>e.kind==='Dizzy'));
    }
    assert.equal(events.filter(e=>e.kind==='Dizzy').length,1);
  }
});
test('backgrounding removes the sensor and ignores late callbacks and availability checks',async()=>{
  let handler,removed=0;
  const sensor={isAvailableAsync:async()=>true,setUpdateInterval(){},
    addListener(fn){handler=fn;return {remove(){removed++}}}};
  const events=[];
  const active=watchMovement(sensor,e=>events.push(e.kind));
  const pending=active(true);
  await active(false);await pending;
  assert.equal(handler,undefined);
  await active(true);await active(false);
  assert.equal(removed,1);
  for(let i=0;i<20;i++) handler({timestamp:i*.05,x:0,y:i<15?1:1.4,z:0});
  assert.deepEqual(events,['Ready']);
  await watchMovement(null,e=>events.push(e.kind))(true);
  assert.equal(events.at(-1),'Unavailable');
});

test('a smooth 28 cm pickup still registers when the sensor samples slowly',()=>{
  for(const dt of [50,100,200]){
    for(const seconds of [.42,.65,1.1,1.5]){
      const {move,events}=run([0,1,0],dt);
      for(let ms=dt;ms<seconds*1000;ms+=dt){
        const acceleration=.28*2*Math.PI*Math.sin(2*Math.PI*ms/(seconds*1000))/seconds**2;
        move(0,acceleration/9.81,0);
      }
      move(0,0,0,1000);
      assert.deepEqual(events.map(e=>e.kind),[seconds<1?'Fright':'Pickup'],dt+' ms '+seconds+' s');
    }
  }
});
