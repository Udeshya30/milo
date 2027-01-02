const test=require('node:test');
const assert=require('node:assert/strict');
const {askPlanner}=require('../planner/assistant.js');
const {createPlanner}=require('../planner/store.js');
const {stamp}=require('../planner/tasks.js');
const now=+new Date(2027,0,2,10,0);

function fixture(){
  let data=null,plan;
  const store=createPlanner({getItemSync:()=>data,setItemSync:(_,v)=>{data=v}},v=>plan=v,()=>{});
  return {ask:(s,intent,pending)=>askPlanner(store,s,intent,pending,now),items:()=>plan.items};
}
test('assistant stores a spoken list together with its shared deadline',()=>{
  const {ask,items}=fixture();
  const r=ask('Milo, I want you to make a to-do list for me, review code, buy milk and call Rahul by six p.m.');
  assert.equal(r.reply,'Scheduled');
  assert.deepEqual(items().map(t=>t.title),['review code','buy milk','call Rahul']);
  assert.ok(items().every(t=>stamp(t.due)==='02/01 18:00'));
});
test('separate reminders retain independent times and tasks can be untimed',()=>{
  const {ask,items}=fixture();
  assert.equal(ask('buy milk at 2 pm and call Mum at 6 pm','tasks').reply,'Scheduled');
  assert.deepEqual(items().map(t=>stamp(t.due)),['02/01 14:00','02/01 18:00']);
  assert.equal(ask('Add books to my list').reply,'Saved');
  assert.equal(items()[2].title,'books');
});
test('missing times use a follow-up without creating an untimed task',()=>{
  const {ask,items}=fixture();
  const first=ask('remind me to call Dad');
  assert.equal(first.reply,'What time');
  assert.equal(items().length,0);
  assert.equal(ask('six pm','time',first.pending).reply,'Scheduled');
  assert.equal(items()[0].title,'call Dad');
  assert.equal(stamp(items()[0].due),'02/01 18:00');
  assert.equal(ask('in ten minutes to stretch','reminder').reply,'Scheduled');
  assert.equal(items()[1].due,now+600000);
});
test('greetings, unsupported commands, invalid dates and cancellation never create tasks',()=>{
  const {ask,items}=fixture();
  assert.equal(ask('Hi Milo!').reply,'Hello');
  assert.equal(ask('show my tasks').reply,'Checking');
  assert.equal(ask('send a photo').reply,'Unable');
  assert.equal(ask('remind me today at 9 am to stretch').reply,'Retry');
  assert.equal(ask('cancel','time','call Rahul').cancel,true);
  assert.equal(ask('buy milk and pay rent at 29:00','tasks').reply,'Retry');
  assert.equal(items().length,0);
});
test('failure to persist never acknowledges a successful reminder',()=>{
  const failed={apply(){throw Error('offline')}};
  assert.equal(askPlanner(failed,'Remind me in 5 minutes to stretch').reply,'Unable');
});
