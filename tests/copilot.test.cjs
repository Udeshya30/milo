const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {applyDecision,question}=require('../planner/model.js');
const {seal,open,pairing,sendRequest}=require('../planner/link.js');
const {bridge}=require('../assistant-server/bridge.js');
const now=+new Date(2027,0,2,10);
const first={title:'Call Mum',when:'2027-01-02T18:00:00',repeat:0};

test('model adds one validated batch, then acknowledges',()=>{
  const writes=[];
  const store={apply:a=>writes.push(a)};
  const result=applyDecision(store,{action:'add',items:[first,{title:'Buy milk',when:null,repeat:0,id:999}]},false,now);
  assert.equal(result.reply,'Saved');
  assert.equal(writes.length,1);
  assert.equal(writes[0].items[0].due,+new Date(2027,0,2,18));
  assert.equal(writes[0].items[1].id,undefined);
  assert.equal(applyDecision({apply(){throw Error()}},{action:'remind',items:[first]},true,now).reply,'Unable');
});
test('missing reminder time and unsafe or invalid output never commit',()=>{
  let saved=0;
  const store={apply:()=>saved++};
  const ask=out=>applyDecision(store,out,true,now);
  assert.equal(ask({action:'time',title:'Call Mum'}).pending,'Call Mum');
  for(const when of [null,'2027-02-30T18:00:00','2027-01-02T09:30:00','6pm']){
    assert.throws(()=>ask({action:'add',items:[first,{...first,when}]}));
  }
  for(const action of ['delete','camera','exec','add']) assert.throws(()=>ask({action}));
  assert.equal(ask({action:'answer',text:'Hello'}).reply,'Checking');
  assert.equal(saved,0);
});
test('pairing protects commands and rejects invalid keys',()=>{
  const key=randomBytes(32);
  const request=seal({text:'personal'},key,randomBytes(24));
  assert.throws(()=>open(request,randomBytes(32)));
  assert.throws(()=>pairing('http://example.org:8788#'+key.toString('base64')));
  assert.deepEqual(open(request,key),{text:'personal'});
});
test('tablet to bridge with simulated model, including replay rejection',async t=>{
  const key=randomBytes(32);
  let calls=0;
  const server=bridge(key,async input=>{
    calls++;
    assert.equal(input.local,'2027-01-02T10:00:00');
    return {action:'remind',items:[first]};
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const real=global.fetch;
  t.after(()=>{global.fetch=real});
  const url='http://127.0.0.1:'+server.address().port+'/ask';
  let body;
  global.fetch=(_,options)=>{body=options.body;return real(url,options)};
  const code='http://192.168.1.1:8788#'+key.toString('base64');
  const ask=data=>sendRequest(code,data,randomBytes(24));
  assert.equal((await ask({ping:true})).ready,true);
  const output=await ask(question('Call Mum at six','reminder','',new Date(now)));
  assert.equal(applyDecision({apply(){}},output,true,now).reply,'Scheduled');
  assert.equal((await real(url,{method:'POST',body})).status,403);
  assert.equal(calls,1);
});
