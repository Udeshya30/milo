const test=require('node:test');
const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync('charging.js','utf8');
const watch=new Function(source.replace('export ','')+';return watchCharging')();

test('one celebration per connection, including paused and full batteries',async()=>{
  let emit,removed=false,count=0,state=2;
  const battery={
    BatteryState:{UNPLUGGED:1,CHARGING:2,FULL:3,NOT_CHARGING:4},
    addBatteryLevelListener(){return {remove(){}}},
    getBatteryLevelAsync:async()=>.5,
    getBatteryStateAsync:async()=>state,
    addBatteryStateListener(fn){emit=batteryState=>fn({batteryState});return {remove(){removed=true}}}
  };
  const statuses=[];
  const listener=watch(battery,kind=>{if(kind==='Charge') count++},status=>statuses.push(status),()=>{});
  await Promise.resolve();
  assert.deepEqual(statuses,['Charging']);
  for(const s of [2,3,0,4,2]) emit(s);
  assert.equal(count,0);
  assert.deepEqual(statuses,['Charging','Full','Paused','Charging']);
  for(const s of [1,0,2,2,3,1,4,2,1,3]) emit(s);
  assert.equal(count,3);
  state=1;
  listener.refresh();
  emit(2);
  await Promise.resolve();
  emit(2);
  assert.equal(count,3);
  emit(1);
  assert.equal(statuses.at(-1),null);
  state=2;
  listener.refresh();
  await Promise.resolve();
  assert.equal(count,4);
  assert.equal(statuses.at(-1),'Charging');
  const before=statuses.length;
  listener.remove();
  emit(1);emit(2);
  assert.ok(removed);
  assert.equal(statuses.length,before);
  assert.equal(count,4);
});

test('low battery only below 15% unplugged, full once per connection and no startup surprise',async()=>{
  const events=[],low=[];
  let emit,read,level=.15;
  const watchPower=watch({
    BatteryState:{UNPLUGGED:1,CHARGING:2,FULL:3,NOT_CHARGING:4},
    getBatteryStateAsync:async()=>1,
    getBatteryLevelAsync:async()=>level,
    addBatteryStateListener(fn){emit=batteryState=>fn({batteryState});return {remove(){}}},
    addBatteryLevelListener(fn){read=fn;return {remove(){}}}
  },kind=>events.push(kind),()=>{},value=>low.push(value));
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  await settle();
  assert.deepEqual(low,[false]);
  level=.14;read();await settle();
  assert.equal(low.at(-1),true);
  level=-1;read();await settle();
  assert.equal(low.at(-1),true);
  assert.deepEqual(events,[]);
  level=.14;emit(2);await settle();
  assert.equal(low.at(-1),false);
  level=1;read();await settle();
  emit(3);emit(4);emit(3);
  assert.deepEqual(events,['Charge','Full']);
  level=.8;emit(1);await settle();
  emit(2);emit(3);emit(3);
  assert.deepEqual(events,['Charge','Full','Unplug','Charge','Full']);
  watchPower.remove();
});
