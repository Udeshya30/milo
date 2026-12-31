const test=require('node:test');
const assert=require('node:assert/strict');
const source=require('node:fs').readFileSync('weather.js','utf8').replace(/^import .*$/gm,'').replace('export function','function');
const {weatherService,forecast,coordinates}=new Function(source+';return {weatherService,forecast,coordinates}')();
const current={temperature_2m:24.6,weather_code:2,is_day:1};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('weather symbols, temperatures and reactions follow current conditions',()=>{
  assert.equal(forecast(current).temperature,25);
  for(const [code,day,temp,mood] of [[0,1,20,'Sun'],[0,0,15,'Moon'],[1,0,13,'Partly'],[3,1,20,'Cloud'],
    [45,1,20,'Fog'],[65,1,18,'Rain'],[71,1,8,'Cold'],[95,0,33,'Storm'],[0,1,37,'Hot'],[0,0,1,'Cold']]){
    assert.equal(forecast({temperature_2m:temp,weather_code:code,is_day:day}).mood,mood);
  }
  assert.throws(()=>forecast({}));
  assert.deepEqual(coordinates({latitude:10.123456,longitude:-77.83212}),{latitude:10.12,longitude:-77.83});
});
test('manual city selection persists, supports disabling weather and avoids device location',async t=>{
  let stored=null,state,requests=0;
  const store={getItemAsync:async()=>stored,setItemAsync:async(k,v)=>{stored=v}};
  const request=async url=>{
    requests++;
    if(url.includes('geocoding')){
      assert.match(url,/New%20York/);
      return {results:[{name:'New York',country:'USA',latitude:40.72,longitude:-74}]};
    }
    assert.match(url,/latitude=40.72&longitude=-74&/);
    return {current};
  };
  const service=weatherService(value=>state=value,store,request,()=>assert.fail());
  t.after(()=>service.dispose());
  service.active(true);
  await service.load();
  assert.equal(requests,0);
  await service.command('search:New York');
  assert.deepEqual(state.results,['New York, USA']);
  service.command('city:0');
  await settle();
  assert.equal(state.reading.temperature,25);
  assert.equal(requests,2);
  service.command('clock');
  service.command('weather');
  await settle();
  assert.equal(state.reading,null);
  const reopened=weatherService(value=>state=value,store,request,()=>assert.fail());
  t.after(()=>reopened.dispose());
  await reopened.load();
  assert.equal(state.place,'New York, USA');
  assert.equal(state.prefs.clock,false);
  assert.equal(state.prefs.weather,false);
  reopened.command('clear');
  await settle();
  assert.equal(JSON.parse(stored).place,null);
});
test('manual device location choice and clearing cancel a pending response',async t=>{
  let stored,state,requested=false,finish;
  const service=weatherService(value=>state=value,{getItemAsync:async()=>null,setItemAsync:async(k,v)=>{stored=v}},
    ()=>new Promise(resolve=>{finish=resolve}),async prompt=>{requested=prompt;return {latitude:52,longitude:12}});
  t.after(()=>service.dispose());
  await service.load();
  service.active(true);
  assert.equal(requested,false);
  service.command('device');
  await settle();
  assert.equal(requested,true);
  assert.ok(!stored.includes('latitude'));
  service.command('clear');
  finish({current});
  await settle();
  assert.equal(state.reading,null);
  assert.equal(state.place,undefined);
});
test('location denial leaves manual city selection available',async t=>{
  let state;
  const service=weatherService(value=>state=value,{getItemAsync:async()=>null,setItemAsync:async()=>{}},
    async()=>({results:[]}),async()=>{throw Error()});
  t.after(()=>service.dispose());
  service.active(true);
  await service.load();
  service.command('device');
  await settle();
  assert.match(state.message,/choose a city/);
  await service.command('search:Example');
  assert.match(state.message,/No city/);
});

test('fresh weather setup requests location once, restores silently, and respects clear',async t=>{
  let stored=null,state;
  const prompts=[];
  const store={getItemAsync:async()=>stored,setItemAsync:async(k,v)=>{stored=v}};
  async function start(){
    const service=weatherService(value=>state=value,store,async url=>{
      assert.match(url,/latitude=42.12&longitude=12.45&/);
      return {current};
    },async prompt=>{prompts.push(prompt);return {latitude:42.123,longitude:12.452}});
    t.after(()=>service.dispose());
    service.active(true);
    await service.load();
    await new Promise(resolve=>setTimeout(resolve,15));
    return service;
  }
  const first=await start();
  assert.deepEqual(prompts,[true]);
  assert.equal(state.weatherState,'ready');
  assert.equal(state.reading.temperature,25);
  assert.ok(!stored.includes('latitude'));
  first.dispose();
  const restored=await start();
  assert.deepEqual(prompts,[true,false]);
  restored.command('clear');
  await settle();
  restored.dispose();
  await start();
  assert.equal(state.place,undefined);
  assert.deepEqual(prompts,[true,false]);
});
