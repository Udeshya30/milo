const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {emptyPlan,change,parseTask,checkDue,openTasks,stamp}=require('../planner/tasks.js');
const {createPlanner}=require('../planner/store.js');
const {ownerCommand}=require('../monitor.js');
const {card,chatAction}=require('../planner/chat.js');
const now=+new Date(2027,0,2,10,0);
const min=60000;
const account={chat:{id:123},tasksSince:1};
function memory(){
  let value=null;
  return {setItemSync(k,v){value=v},getItemSync(){return value}};
}
function apply(p,s,at=now){
  return change(p,parseTask(s,at),at);
}

test('multiline and inline lists, stable IDs, exact-name completion, undo and atomic batch',()=>{
  const p=emptyPlan();
  apply(p,'Milo, these are my tasks for today:\n1. API Integration\n2. Gym\n3. Pay bills');
  apply(p,'My tasks: 1. Buy milk 2. Read');
  assert.deepEqual(p.items.map(t=>t.title),['API Integration','Gym','Pay bills','Buy milk','Read']);
  apply(p,'Mark 1 and 3 as done');
  apply(p,'I completed Gym.');
  assert.deepEqual(openTasks(p).map(t=>t.id),[4,5]);
  assert.throws(()=>apply(p,'/done 4 9'));
  assert.equal(p.items[3].done,false);
  apply(p,'/undo 2');apply(p,'/delete 1');apply(p,'/add Finish testing');
  assert.deepEqual(openTasks(p).map(t=>t.id),[2,4,5,6]);
});
test('local times, delay, rollover and invalid dates',()=>{
  const time=s=>stamp(parseTask(s,now).items[0].due);
  assert.equal(time('Remind me today at 12:30 to stretch'),'02/01 12:30');
  assert.equal(time('Remind me to call Rahul tomorrow at 6 pm'),'03/01 18:00');
  assert.equal(time('Remind me in 45 minutes to eat'),'02/01 10:45');
  assert.equal(time('/remind at 9 am Check build'),'03/01 09:00');
  assert.equal(time('/remind 2027-02-01 00:00 Rent'),'01/02 00:00');
  for(const t of ['today at 8 am','at 33:09','at 12:68','tomorrow','2027-02-30 10:00','every month at 10 am','in 0 minutes'])
    assert.throws(()=>time('Remind me '+t+' to pay rent'),undefined,t);
});
test('repeat stays on its original clock after snooze and skips missed occurrences',()=>{
  const p=emptyPlan();
  apply(p,'/remind every Monday at 9 am Submit hours');
  assert.equal(stamp(p.items[0].due),'04/01 09:00');
  apply(p,'/snooze 1 10m',p.items[0].due);
  apply(p,'/done 1',p.items[0].due+min);
  assert.equal(stamp(p.items[0].due),'11/01 09:00');
  apply(p,'/remind every day at 5 pm Take a walk');
  apply(p,'/done 2',now+4*86400000);
  assert.equal(stamp(p.items[1].due),'06/01 17:00');
});
test('check-ins stop when completed, respect quiet hours and can be disabled',()=>{
  const p=emptyPlan();
  apply(p,'/add Gym');
  assert.deepEqual(checkDue(p,now+179*min),[]);
  assert.deepEqual(checkDue(p,now+180*min),[{check:true}]);
  assert.deepEqual(checkDue(p,now+12*60*min),[]);
  apply(p,'/checkin off');
  assert.deepEqual(checkDue(p,now+86400000),[]);
  apply(p,'/checkin 4h');
  assert.equal(p.nextCheck,now+240*min);
  apply(p,'/done 1');
  assert.equal(p.nextCheck,0);
  apply(p,'/remind at 11 pm Call');
  assert.deepEqual(checkDue(p,now+13*60*min),[{id:2}]);
  assert.deepEqual(checkDue(p,now+13*60*min),[]);
});
test('Telegram changes persist, duplicate updates and outdated buttons are harmless',()=>{
  const db=memory();let p;
  const load=()=>createPlanner(db,v=>p=v,()=>{});
  const first=load();
  const result=first.command('/add First task',42,now,account);
  const data=JSON.parse(result.reply_markup).inline_keyboard[0][0].callback_data;
  const next=load();
  assert.equal(next.command('/add First task',42,now,account),true);
  assert.equal(p.items.length,1);
  next.command(data,43,now,account);
  assert.equal(p.items[0].done,true);
  next.apply({type:'undo',ids:[1]});
  assert.match(next.command(data,44,now,account),/Already updated/);
  assert.equal(p.items[0].done,false);
  assert.equal(next.command('active',45,now,account),null);
  assert.equal(next.command('/photo',46,now,account),null);
  assert.match(next.command('/help',47,now,account,'Camera help').text,/Camera help/);
  for(let i=0;i<8;i++) next.add('Task number '+i);
  assert.match(card(p,'',1).text,/#9/);
  assert.equal(chatAction('plan:page:1').page,1);
});
test('due notifications survive offline restart, retry once connected and never leak to a different recipient',async t=>{
  t.mock.timers.enable({apis:['Date'],now});
  const db=memory();let p,alerts=0;
  const load=()=>createPlanner(db,v=>p=v,()=>{});
  const ctl=load();
  ctl.add('Remind me in 1 minute to test');
  t.mock.timers.tick(min);
  ctl.tick(account,async()=>{throw Error('offline')},()=>alerts++);
  await new Promise(setImmediate);
  assert.equal(alerts,1);assert.equal(p.outbox.length,1);
  const again=load();
  const sent=[];
  again.tick(account,async b=>sent.push(b.text),()=>alerts++);
  await new Promise(setImmediate);
  assert.equal(sent.length,1);assert.equal(p.outbox.length,0);
  assert.equal(alerts,1);
  again.add('Remind me in 1 minute to check mail');
  t.mock.timers.tick(min);
  again.tick(account,async()=>{throw Error('offline')},()=>alerts++);
  await new Promise(setImmediate);
  load().tick({...account,tasksSince:2},async b=>sent.push(b.text),()=>alerts++);
  assert.equal(sent.length,1);
});
test('shared poller catches up tasks, rejects other chats and old camera commands',async()=>{
  const source=readFileSync('remote.js','utf8').replace(/^import .*$/gm,'').replace('export ','');
  const date=Math.floor(Date.now()/1000);
  const message={date:date-300,chat:{type:'private',id:123},from:{id:123},text:'/add Past'};
  const cb={from:message.from,message:{...message,from:{is_bot:true}},data:'plan:done:1:1',id:'abc'};
  const updates=[{message},{message:{...message,text:'/video'}},{message:{...message,from:{id:4}}},
    {message:{...message,forward_origin:{}}},{callback_query:cb},{callback_query:{...cb,from:{id:9}}},
    {message:{...message,date,text:'/video'}}].map((u,i)=>({...u,update_id:i+10}));
  const methods=[],tasks=[],camera=[];
  const poll=new Function('telegram','ownerCommand',source+';return pollOwner')(async(_,method)=>{
    methods.push(method);return method==='getUpdates'?updates:true;
  },ownerCommand);
  const stop=poll(account,s=>camera.push(s),()=>{},s=>{
    if(s==='/video') return null;
    tasks.push(s);return 'OK';
  });
  await new Promise(setImmediate);stop();
  assert.deepEqual(tasks,['/add Past','plan:done:1:1']);
  assert.deepEqual(camera,['/video']);
  assert.equal(methods.filter(x=>x==='answerCallbackQuery').length,1);
});
test('unacknowledged recurring reminders ring again without replaying every missed day',()=>{
  const p=emptyPlan();
  apply(p,'Remind me every day at 11 am to drink water');
  const at=now+60*min;
  assert.deepEqual(checkDue(p,at),[{id:1}]);
  assert.deepEqual(checkDue(p,at+3*86400000),[{id:1}]);
  assert.equal(stamp(p.items[0].due),'05/01 11:00');
  assert.deepEqual(checkDue(p,at+3*86400000+min),[]);
  apply(p,'/done 1',at+3*86400000+min);
  assert.equal(stamp(p.items[0].due),'06/01 11:00');
});
