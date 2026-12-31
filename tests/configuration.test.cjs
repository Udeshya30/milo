const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const bcrypt=require('bcryptjs');
const source=require('node:fs').readFileSync('configurationLock.js','utf8');
const create=new Function('bcrypt',source.replace(/^import .*$/gm,'').replace('export ','')+';return configurationLock')(bcrypt);
function fixture(){
  let record=null;
  const store={getItemAsync:async()=>record,setItemAsync:async(_,s)=>{record=s}};
  const lock=create(store,randomBytes);
  return {lock,store,verify:(mode,password,repeat=password,current='')=>lock.verify({mode,password,repeat,current},()=>true)};
}
test('default works until a personal password is saved, including after restart',async()=>{
  const {lock,store,verify}=fixture();
  assert.match(await verify('unlock','wrong'),/Incorrect/);
  assert.equal(await verify('unlock','test'),null);
  const change=(next,repeat=next)=>verify('change',next,repeat,'test');
  assert.match(await change('short'),/8 characters/);
  assert.match(await change('example one','example two'),/match/);
  assert.match(await change('é'.repeat(37)),/72 bytes/);
  assert.equal(await change('example one'),null);
  const reopened=create(store,randomBytes);
  assert.match(await reopened.verify({mode:'unlock',password:'test'},()=>true),/Incorrect/);
  assert.ok(!(await store.getItemAsync()).includes('example one'));
  assert.ok(await verify('create','another example'));
  assert.equal(await verify('unlock','example one'),null);
  assert.match(await verify('change','example two','example two','bad'),/Incorrect/);
  assert.equal(await verify('change','example two','example two','example one'),null);
  assert.match(await verify('unlock','example one'),/Incorrect/);
  assert.equal(await verify('unlock','example two'),null);
  let active=true;
  const pending=lock.verify({mode:'unlock',password:'example two'},()=>active);
  active=false;
  assert.equal(await pending,'Cancelled');
});
test('repeated incorrect entries throttle even after reopening',async()=>{
  const {store,verify}=fixture();
  for(let i=0;i<4;i++) assert.match(await verify('unlock','wrong'),/Incorrect/);
  assert.match(await verify('unlock','wrong'),/30 seconds/);
  const reopened=create(store,randomBytes);
  assert.match(await reopened.verify({mode:'unlock',password:'test'},()=>true),/Try again/);
});

test('invalid secure storage does not restore the default',async()=>{
  const {store,verify}=fixture();
  await store.setItemAsync(null,'{}');
  await assert.rejects(verify('unlock','test'),/Invalid lock record/);
});

test('only development opens directly on an active long press',()=>{
  const source=require('node:fs').readFileSync('index.js','utf8');
  const handler=source.split("if(data==='config:request'){")[1].split("if(data==='config:change')")[0];
  const request=new Function('__DEV__','active','unlocked','unlockConfiguration','password',
    "if(true){"+handler);
  const calls=[];
  const run=(dev,active=true)=>request(dev,{current:active},{current:false},
    ()=>calls.push('open'),{current:{request:()=>calls.push('password')}});
  run(true,false);run(true);run(false);
  assert.deepEqual(calls,['open','password']);
});
