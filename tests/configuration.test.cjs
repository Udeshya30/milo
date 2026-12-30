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
test('first-use confirmation, persistence, change and cancellation',async()=>{
  const {lock,store,verify}=fixture();
  assert.equal(await lock.configured(),false);
  assert.match(await verify('create','short'),/8 characters/);
  assert.match(await verify('create','example one','example two'),/match/);
  assert.match(await verify('create','é'.repeat(37)),/72 bytes/);
  assert.equal(await verify('create','example one'),null);
  assert.equal(await create(store,randomBytes).configured(),true);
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
  await verify('create','example one');
  for(let i=0;i<4;i++) assert.match(await verify('unlock','wrong'),/Incorrect/);
  assert.match(await verify('unlock','wrong'),/30 seconds/);
  const reopened=create(store,randomBytes);
  assert.match(await reopened.verify({mode:'unlock',password:'example one'},()=>true),/Try again/);
});
