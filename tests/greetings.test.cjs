const test=require('node:test');
const assert=require('node:assert/strict');
const read=file=>require('fs').readFileSync(file,'utf8');
const {greetingMatch,greetingGate,encodeViews,decodeViews}=new Function(
  read('scene/greetings.js').split('const greetingStatus')[0]+
  ';return {greetingMatch,greetingGate,encodeViews,decodeViews}')();
const storeFactory=new Function(read('greetingStore.js').replace(/^import .*$/m,'')
  .replace('export function','function')+';return greetingStore')();

const print=Array.from({length:256},(_,i)=>i%2?40:-40);
const other=print.map(v=>-v);
const samples=[print,print,other];

test('three face samples round trip and ambiguous results stay anonymous',()=>{
  const encoded=encodeViews(samples);
  assert.equal(encoded.length,1024);
  assert.deepEqual(decodeViews(encoded),samples);
  const profiles={Owner:samples,Friend1:[other,other,other]};
  assert.equal(greetingMatch(print,profiles),'Owner');
  assert.equal(greetingMatch(other,profiles),'Friend1');
  assert.equal(greetingMatch(print,{...profiles,Friend2:samples}),'Visitor');
  assert.equal(greetingMatch(other,{Owner:samples}),'Visitor');
});

test('greeting requires stable matches, waits for availability and rearms after absence',()=>{
  const greet=greetingGate();
  const sample=(id,time,available=true)=>greet(id,time,available);
  assert.equal(sample('Owner',0),undefined);
  assert.equal(sample('Owner',330),undefined);
  assert.equal(sample('Owner',660,false),undefined);
  assert.equal(sample('Owner',990),'Owner');
  for(let i=1;i<=20;i++) assert.equal(sample('Owner',990+i*350),undefined);
  for(let i=1;i<=6;i++) assert.equal(sample('Friend2',7990+i*350),undefined);
  assert.equal(sample('Friend2',10440),'Friend');
  for(let i=0;i<5;i++) assert.equal(sample('Visitor',20000+i*330),i===4?'Visitor':undefined);
});

test('local profile survives a restart, rejects invalid writes and can be forgotten',async()=>{
  const data=new Map();
  const store={getItemAsync:k=>data.get(k),setItemAsync:(k,v)=>data.set(k,v),deleteItemAsync:k=>data.delete(k)};
  const value=encodeViews(samples);
  let saved,status;
  const send=(profiles,msg)=>{saved={...profiles};status=msg};
  await storeFactory(store)(send,JSON.stringify({slot:'Owner',value}));
  assert.equal(data.size,1);
  const reload=storeFactory(store);
  await reload(send);
  assert.deepEqual(saved,{Owner:value});
  await reload(send,JSON.stringify({slot:'Owner',value:'bad'}));
  assert.match(status,/Could not/);
  assert.equal(saved.Owner,value);
  await reload(send,JSON.stringify({slot:'Owner',value:null}));
  assert.equal(data.size,0);
  assert.deepEqual(saved,{});
});

test('owner recognition tolerates a shifted crop and an isolated missed match',()=>{
  const reference=Array.from({length:256},(_,i)=>Math.round(46*Math.sin(i*.95)));
  const shifted=reference.slice(1).concat(0);
  assert.ok(reference.reduce((s,x,i)=>s+(x-shifted[i])**2,0)/256>800);
  assert.equal(greetingMatch(shifted,{Owner:[reference,reference,reference]}),'Owner');
  const greet=greetingGate();
  const events=['Owner','Visitor','Owner','Owner'].map((id,i)=>greet(id,i*350,true));
  assert.deepEqual(events,[undefined,undefined,undefined,'Owner']);
});

const features=new Function(read('scene/sface.js').split('const recognitionLine')[0]+
  ';return {similarity,embeddingMatch,faceTransform,encodeFeatures,decodeFeatures}')();
test('SFace matches normalized features and rejects ambiguous or unrelated profiles',()=>{
  const a=Array(128).fill(0),b=a.slice();a[0]=1;b[1]=1;
  const owner=features.decodeFeatures(features.encodeFeatures([a,a,a]));
  assert.equal(features.embeddingMatch(a,{Owner:owner}).slot,'Owner');
  assert.equal(features.embeddingMatch(b,{Owner:owner}).slot,'Visitor');
  assert.equal(features.embeddingMatch(a,{Owner:owner,Friend1:owner}).slot,'Visitor');
});
test('SFace aligns five landmarks after translation and rotation',()=>{
  const points={};
  for(const [id,u,v] of [[468,38.2946,51.6963],[473,73.5318,51.5014],[1,56.0252,71.7366],[61,41.5493,92.3655],[291,70.7299,92.2041]]){
    points[id]={x:(210-2*v)/320,y:(25+2*u)/240};
  }
  const [a,b,c,d,x,y]=features.faceTransform(points,320,240);
  assert.ok(Math.abs(a*320*points[1].x+c*240*points[1].y+x-56.0252)<.001);
  assert.ok(Math.abs(b*320*points[1].x+d*240*points[1].y+y-71.7366)<.001);
});

test('slow SFace checks accumulate only while a face stays visible',()=>{
  const gate=greetingGate();
  const check=t=>gate('Owner',t,true,null,6000);
  assert.equal(check(0),undefined);
  assert.equal(check(2500),undefined);
  gate.clearHistory();
  assert.equal(check(5000),undefined);
  assert.equal(check(7500),undefined);
  assert.equal(check(10000),'Owner');
});

test('upgrading a classic profile retains both formats until forgotten',async()=>{
  const data=new Map();
  const store={getItemAsync:k=>data.get(k),setItemAsync:(k,v)=>data.set(k,v),deleteItemAsync:k=>data.delete(k)};
  const classic=encodeViews(samples);
  const ref=Array(128).fill(0);ref[0]=1;
  const value=classic+'.'+features.encodeFeatures([ref,ref,ref]);
  let saved;
  const send=profiles=>{saved={...profiles}};
  const sync=storeFactory(store);
  await sync(send,JSON.stringify({slot:'Owner',value:classic}));
  await sync(send,JSON.stringify({slot:'Owner',value}));
  const reload=storeFactory(store);
  await reload(send);
  assert.deepEqual(saved,{Owner:value});
  await reload(send,JSON.stringify({slot:'Owner',value:null}));
  assert.equal(data.size,0);
});
