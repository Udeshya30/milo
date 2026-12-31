const test=require('node:test');
const assert=require('node:assert/strict');
const read=path=>require('node:fs').readFileSync(path,'utf8');
const {periodAt,daytimePose}=new Function(read('scene/eyes.js')+
  read('scene/daytime.js').split('let localPeriod')[0]+';return {periodAt,daytimePose}')();

test('every local hour belongs to the correct period',()=>{
  const periods=Array.from({length:24},(_,hour)=>periodAt(hour));
  assert.deepEqual(periods,[...Array(6).fill('Night'),...Array(6).fill('Morning'),
    ...Array(6).fill('Afternoon'),...Array(4).fill('Evening'),'Night','Night']);
});

test('morning stretch settles, afternoon winks alternate, and evening gives way to drowsier eyes',()=>{
  assert.equal(daytimePose('Morning',900,0).close,1);
  assert.equal(daytimePose('Morning',3100,0).close,0);
  assert.equal(daytimePose('Afternoon',1000,0).wink,1);
  assert.equal(daytimePose('Afternoon',1000,0).side,-daytimePose('Afternoon',15300,0).side);
  assert.ok(daytimePose('Evening',1100,0).tired<daytimePose('Night',1100,0).tired);
  for(const period of ['Morning','Afternoon','Evening','Night']){
    assert.equal(daytimePose(period,1950,1).close,1);
  }
});
