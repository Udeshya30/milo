const test=require('node:test');
const assert=require('node:assert/strict');
const {openAI,provider}=require('../planner/direct.js');
const {applyDecision}=require('../planner/model.js');
const key='sk-proj-'+'x'.repeat(30);
test('direct mode rejects unrelated credentials before any request',async t=>{
  let calls=0;
  t.mock.method(global,'fetch',()=>{calls++});
  for(const value of ['github_pat_example','ghp_example','AQ.'+'x'.repeat(30),'AIza'+'x'.repeat(30),'sk-admin-'+'x'.repeat(30),'wrong']){
    await assert.rejects(openAI(value,{ping:true}),/OpenAI API key/);
  }
  assert.equal(calls,0);
  assert.equal(provider(''),'Local commands');
  assert.equal(provider(key),'OpenAI');
  assert.equal(provider('AIza'+'x'.repeat(30)),'Local commands');
  assert.equal(provider('http://192.168.0.1:8788#key'),'Copilot');
});
test('direct connection test excludes planner data, followed by a validated task',async t=>{
  const input={text:'please buy milk',intent:'ask'};
  let count=0;
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    assert.ok(!url.includes(key)&&!options.body.includes(key));
    assert.equal(options.headers.Authorization,'Bearer '+key);
    const body=JSON.parse(options.body);
    assert.equal(body.store,false);
    assert.equal(body.text.format.type,'json_schema');
    assert.equal(body.text.format.strict,true);
    if(count) assert.deepEqual(body.text.format.schema.properties.items.items.required,['title','when','repeat']);
    const text=body.input;
    assert.match(text,/JSON/i);
    if(count++===0) assert.equal(text,'Connection test. Reply in JSON.');
    else assert.deepEqual(JSON.parse(text.split('\n')[1]),input);
    const output=count===1?{ready:true}:{action:'add',items:[{title:'Buy milk',when:null,repeat:0}]};
    return {ok:true,json:async()=>({status:'completed',output:[{type:'reasoning'},{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(output)}]}]})};
  });
  assert.equal((await openAI(key,{ping:true,...input})).ready,true);
  const result=await openAI(key,input);
  let saved;
  assert.equal(applyDecision({apply:a=>saved=a},result).reply,'Saved');
  assert.equal(saved.items[0].title,'Buy milk');
});
test('quota and invalid responses fail closed',async t=>{
  t.mock.method(global,'fetch',async()=>({ok:false,status:429,json:async()=>({error:{code:'insufficient_quota'}})}));
  await assert.rejects(openAI(key,{}),/quota/);
  global.fetch.mock.mockImplementation(async()=>({ok:true,json:async()=>({status:'incomplete'})}));
  await assert.rejects(openAI(key,{}),/complete answer/);
});
