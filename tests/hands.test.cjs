const test=require('node:test');
const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync('scene/gestures.js','utf8');
const {createGestures,handSign}=new Function(source+';return {createGestures,handSign}')();
function fist(){
  const p=Array.from({length:21},()=>({x:.5,y:.5}));
  p[0]={x:.5,y:.68};
  for(const i of [5,9,13,17]){
    const x=.42+(i-5)*.014;
    p[i]={x,y:.5};p[i+1]={x,y:.425};
    p[i+2]={x,y:.49};p[i+3]={x,y:.53};
  }
  return p;
}
function thumb(dir){
  const p=fist();
  p[2]={x:.37,y:.5};
  p[3]={x:.38,y:.5+dir*.07};
  p[4]={x:.38,y:.5+dir*.16};
  return p;
}
function peace(){
  const p=fist();
  p[8]={x:.36,y:.29};p[12]={x:.525,y:.28};
  return p;
}
function heart(){
  const p=fist();
  p[0]={x:.22,y:.69};p[5]={x:.32,y:.36};p[9]={x:.31,y:.4};
  p[17]={x:.19,y:.48};p[8]={x:.486,y:.38};p[4]={x:.49,y:.61};
  return [p,mirror(p)];
}
const mirror=p=>p.map(({x,y})=>({x:1-x,y}));
for(const [name,hands] of [['Thumbs up',[thumb(-1)]],['Thumbs down',[thumb(1)]],
  ['Peace',[peace()]],['Hand heart',heart()]]){
  test(name+' works mirrored and triggers once until released',()=>{
    const detect=createGestures();
    const sign=(time,pose=hands)=>detect(time,null,[],null,{sampleTime:time,hands:pose,aspect:4/3});
    assert.equal(handSign(null,{hands:hands.map(mirror),aspect:4/3}),name);
    assert.equal(sign(0),undefined);
    assert.equal(sign(0),undefined);
    assert.equal(sign(330),name);
    for(let t=660;t<3700;t+=330) assert.equal(sign(t),undefined);
    sign(4000,[]);
    assert.equal(sign(4400),undefined);
    assert.equal(sign(4750),name);
  });
}
test('fist, open palm, single heart half and hands apart do not trigger',()=>{
  const open=peace();
  open[16]={x:.56,y:.3};open[20]={x:.63,y:.33};
  const [a,b]=heart();
  const far=b.map(({x,y})=>({x:x+.22,y}));
  for(const hands of [[],[fist()],[open],[a],[a,far]]){
    assert.equal(handSign(null,{hands,aspect:4/3}),undefined);
  }
});

test('trained labels, confidence cutoff, and two-hand rule priority',()=>{
  const classify=new Function(source+';return classifyHand')();
  const hand=(name,score,hands=[fist()])=>({hands,aspect:1,signs:[{categoryName:name,score}]});
  for(const [name,kind] of Object.entries({Victory:'Peace',Thumb_Up:'Thumbs up',Thumb_Down:'Thumbs down',
    Closed_Fist:'Fist',Open_Palm:'Open palm',Pointing_Up:'Point up',ILoveYou:'I love you'})){
    assert.deepEqual(classify(null,hand(name,.88)),{name:kind,score:.88});
    assert.equal(classify(null,hand(name,.22)).name,undefined);
  }
  assert.equal(classify(null,hand('None',1,[thumb(-1)])).name,'Thumbs up');
  assert.equal(classify(null,hand('Closed_Fist',.9,heart())).name,'Hand heart');
});
test('clap requires approach and release with both hands',()=>{
  const detect=createGestures();
  function sample(time,gap){
    const hands=[-1,1].map(side=>fist().map(({x,y})=>({x:x+side*gap/2,y})));
    return detect(time,null,[],null,{hands,sampleTime:time,aspect:1});
  }
  assert.equal(sample(0,.42),undefined);
  assert.equal(sample(270,.065),undefined);
  assert.equal(sample(590,.45),'Clap');
});
test('opaque camera encoding preserves RGB at both resolutions when reusing buffers',()=>{
  const encoder=new Function(require('node:fs').readFileSync('previewPixels.js','utf8').replace('export ','')+';return rgbEncoder')();
  for(const width of [192,320]){
    const count=width*width*3/4,encode=encoder(count);
    for(const offset of [42,190]){
      const rgba=Uint8Array.from({length:count*4},(_,i)=>(i*17+offset)%256);
      const rgb=rgba.filter((_,i)=>i%4!==3);
      assert.equal(encode(rgba),Buffer.from(rgb).toString('base64'));
    }
  }
});
