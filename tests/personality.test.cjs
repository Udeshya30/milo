const test=require('node:test');
const assert=require('node:assert/strict');
const read=file=>require('node:fs').readFileSync(file,'utf8');
const {createPersonality,moodName}=new Function(read('scene/personality.js').split('const personality=')[0]+
  ';return {createPersonality,moodName}')();
const moodStore=new Function(read('moodStore.js').replace(/^import .*$/m,'').replace('export ','')+';return moodStore')();

test('interaction cooldowns and recovery keep affection across restarts',()=>{
  const m=createPersonality();
  const base=m.read(0);
  assert.equal(moodName(base),'Calm');
  const pet=m.learn('Pet',100);
  assert.equal(moodName(pet),'Happy');
  assert.equal(m.learn('Pet',120),undefined);
  assert.equal(m.learn('Owner',500),undefined);
  const heart=m.learn('Hand heart',1500);
  assert.equal(moodName(heart),'Excited');
  assert.equal(m.learn('Hand heart',6000),undefined);
  const loaded=createPersonality();
  loaded.load(heart);
  const later=loaded.read(86400000);
  assert.equal(later.affection,29);
  assert.equal(later.happiness,base.happiness);
  assert.equal(later.energy,base.energy);
  assert.equal(later.curiosity,base.curiosity);
  loaded.load(null);
  assert.deepEqual(loaded.read(90000000),base);
});

test('scores remain bounded and repeated pokes do not erase affection',()=>{
  const m=createPersonality();
  for(let i=0;i<30;i++) m.learn('Pet',i*2000);
  assert.equal(m.read(60000).affection,100);
  for(let i=0;i<30;i++) m.learn('Poke',60000+i*2000);
  const scores=m.read(120000);
  assert.equal(moodName(scores),'Grumpy');
  assert.equal(scores.affection,100);
  assert.ok(Object.values(scores).every(x=>x>=0 && x<=100));
});
test('storage retains only scores and time, serializes updates and isolates reset',async()=>{
  const data=new Map([['faces','keep']]);
  const store={getItemAsync:async k=>data.get(k)??null,
    setItemAsync:async(k,v)=>data.set(k,v),deleteItemAsync:async k=>data.delete(k)};
  const send=(...args)=>results.push(args);
  const results=[],save=moodStore(store);
  const record=createPersonality().learn('Tickle',100);
  await save(send,JSON.stringify({...record,privateData:'discard'}));
  await moodStore(store)(send);
  assert.deepEqual(results.at(-1),['loadPersonality',record,false]);
  await save(send,'{"at":2}');
  assert.deepEqual(results.at(-1),['memoryResult',false,false]);
  await Promise.all([save(send,JSON.stringify(record)),save(send,'reset'),save(send)]);
  assert.deepEqual(results.at(-1),['loadPersonality',null,false]);
  assert.deepEqual([...data],[['faces','keep']]);
});
