const test=require('node:test');
const assert=require('node:assert/strict');
const read=path=>require('node:fs').readFileSync(path,'utf8');
const detector=new Function(read('scene/soundWake.js').replace('export function','function')+';return createSoundDetector')();

test('speaker peaks settle and a louder transient stands out only once',()=>{
  const events=[];
  const process=detector((rms,strong)=>events.push(strong));
  for(const level of [400,600,500,800,500,3200,3000,400]){
    process(Int16Array.from({length:1600},(_,i)=>i%2?level:-level),16000);
  }
  assert.deepEqual(events,[false,false,false,false,false,true,false,false]);
});

test('body tracking reuses recent detections only from the current camera',()=>{
  const check=new Function(read('scene/personWorker.js')+`
    const cameraSession=3;
    lastBody=100;bodySession=3;bodyBoxes=[{x:.2,y:.2,w:.4,h:.8}];
    const point=playbackBody(null,101),stale=playbackBody(null,1800);
    bodySession=4;
    return [point,stale,playbackBody(null,101)];
  `);
  assert.deepEqual(check(),[{x:.4,y:.4,rx:.2,ry:.4},undefined,undefined]);
});

test('playback resumes around a still viewer and ignores isolated camera noise',()=>{
  const check=new Function('window','document',read('scene/dance.js')+`
    const playing=true,down=null,listening=false,touching=false,manualUntil=0,searchStart=-Infinity;
    const person={x:.4,y:.4,rx:.14,ry:.18};
    watchDuringPlayback(0,person,[]);
    const arrived=!danceIdle(500);
    for(let t=200;t<=3200;t+=200){
      watchDuringPlayback(t,person,[{x:.5,y:.4,mass:13}]);
    }
    const resumed=danceIdle(3200);
    watchDuringPlayback(3400,person,[{x:.85,y:.3,mass:70}]);
    const crossing=!danceIdle(3500);
    watchDuringPlayback(4000,{...person,x:.7},[]);
    return [arrived,resumed,crossing,danceIdle(6000),danceIdle(6500)];
  `);
  assert.deepEqual(check({},{getElementById(){}}),[true,true,true,false,true]);
});

test('background noise and brief soft sounds do not trigger a sound reaction',()=>{
  const confirmed=[];
  const process=detector((rms,peak,clear)=>confirmed.push(clear));
  const frame=level=>process(Int16Array.from({length:320},(_,i)=>i%2?level:-level),16000);
  for(let i=0;i<10;i++)frame(25);
  for(let i=0;i<10;i++)frame(95);
  frame(210);frame(20);
  assert.ok(!confirmed.some(Boolean));
  for(let i=0;i<7;i++)frame(220);
  assert.equal(confirmed.at(-1),true);
});
