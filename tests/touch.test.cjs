const test=require('node:test');
const assert=require('node:assert/strict');
const create=new Function(require('node:fs').readFileSync('scene/touch.js','utf8')+';return createTouchReader')();

test('slow forehead stroke, ordinary drag, jitter and tickle stay distinct',()=>{
  for(const h of [360,800]){
    const reader=create();
    reader.start(0,.15*h,0);
    assert.ok(!reader.move(.23*h,.16*h,110,h));
    assert.equal(reader.move(.36*h,.16*h,440,h),'Pet');
    reader.start(0,.6*h,500);
    assert.ok(!reader.move(.36*h,.6*h,980,h));
    assert.ok(!reader.move(.34*h,.6*h,1000,h));
    assert.ok(!reader.move(.2*h,.6*h,1080,h));
    assert.equal(reader.move(.34*h,.6*h,1190,h),'Tickle');
    reader.start(0,.55*h,1300);
    assert.ok(!reader.move(0,.75*h,1450,h));
    assert.ok(!reader.move(0,.52*h,1570,h));
    assert.equal(reader.move(0,.78*h,1700,h),'Tickle');
  }
});
test('pokes require three close taps in quick succession',()=>{
  const r=create();
  assert.equal(r.tap(100,100,0,500),false);
  assert.equal(r.tap(100,100,100,500),false);
  assert.equal(r.tap(420,100,200,500),false);
  assert.equal(r.tap(420,100,1500,500),false);
  assert.equal(r.tap(420,100,1600,500),false);
  assert.equal(r.tap(420,100,1700,500),true);
  r.start(420,100,1750);
  r.move(475,100,1800,500);
  assert.equal(r.tap(420,100,2000,500),false);
});
