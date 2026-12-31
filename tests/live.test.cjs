const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright-core');
const {help,parseCommand,ownerCommand}=require('../monitor.js');
const liveServer=require('../live/server.cjs');
const WS=require('ws');

test('guide lists every command and accepts both aliases from the paired owner',()=>{
  for(const cmd of ['active','off','arm','on','disarm','schedule','media','mode','cooldown','duration',
    'status','help','info','photo','video','live','stoplive']) assert.ok(help.includes('/'+cmd),cmd);
  for(const cmd of ['help','info','/help','/info']){
    const text=ownerCommand({message:{date:123,text:cmd,chat:{id:5,type:'private'},from:{id:5}}},5,123,123);
    assert.equal(parseCommand(text).type,'help');
  }
  assert.equal(parseCommand('/live').type,'live');
  assert.equal(parseCommand('/stoplive').type,'stoplive');
  assert.equal(parseCommand('/live extra'),undefined);
});

test('one viewer receives synthetic WebRTC video and sound and disconnects on stop',async t=>{
  const server=liveServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const host='127.0.0.1:'+server.address().port;
  const cache=require("node:os").homedir()+"/Library/Caches/ms-playwright";
  const local=fs.existsSync(cache) ? fs.readdirSync(cache).filter(n=>n.startsWith("chromium_headless_shell-")).map(n=>cache+"/"+n+"/chrome-headless-shell-mac-"+process.arch+"/chrome-headless-shell").find(p=>fs.existsSync(p)) : undefined;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || local,args:['--autoplay-policy=no-user-gesture-required']});
  t.after(()=>browser.close());
  const tablet=await browser.newPage();
  const viewer=await browser.newPage();
  const errors=[];
  for(const page of [tablet,viewer]) page.on('pageerror',e=>errors.push(e.message));
  const ws=new WS('ws://'+host+'/connect');
  t.after(()=>ws.terminate());
  await tablet.exposeFunction('report',msg=>{
    const signal=JSON.parse(msg.slice(5));
    if(signal.type==='answer') ws.send(JSON.stringify(signal));
    if(signal.type==='failed') errors.push('Tablet failed');
  });
  await tablet.addScriptTag({content:'const micOn=true;function wake(){}\n'+fs.readFileSync('scene/live.js','utf8')});
  await tablet.evaluate(()=>{
    const scene=document.createElement('canvas');
    scene.width=192;scene.height=144;
    const ctx=scene.getContext('2d');
    let n=0;
    setInterval(()=>{
      ctx.fillStyle=n++%2?'red':'blue';
      ctx.fillRect(0,0,192,144);
      liveFrame(scene,performance.now());
      liveAudio(Int16Array.from({length:1600},(_,i)=>10000*Math.sin(i*.2)),16000);
    },100);
  });
  const id=await new Promise(resolve=>{
    ws.on('message',raw=>{
      const data=JSON.parse(raw);
      if(data.type==='ready')resolve(data.id);
      if(data.type==='offer')tablet.evaluate(offer=>window.startView(offer),data);
    });
    ws.send('{"type":"host"}');
  });
  const url='http://'+host+'/#'+id;
  await viewer.goto(url);
  assert.ok(!viewer.url().includes(id));
  await viewer.click('#join');
  await viewer.waitForFunction(()=>document.querySelector('video').videoWidth===192,null,{timeout:12000});
  await viewer.click('#sound');
  await viewer.waitForFunction(async()=>{
    const stats=await peer.getStats();
    return [...stats.values()].some(s=>s.type==='inbound-rtp' && s.kind==='audio' && s.totalAudioEnergy>0);
  },null,{timeout:6000});
  const other=await browser.newPage();
  await other.goto(url);await other.click('#join');
  await other.waitForSelector('text=View ended',{timeout:3000});
  assert.equal(await viewer.evaluate(()=>document.querySelector('video').muted),false);
  ws.close();
  await viewer.waitForSelector('text=View ended',{timeout:3000});
  await tablet.evaluate(()=>endView());
  assert.deepEqual(errors,[]);
});

test('tablet viewer isolates sessions and ignores late signals after stopping',async t=>{
  const source=fs.readFileSync(require.resolve('../TabletLive.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  let event,id;
  const calls=[];
  const server={
    addListener(_,callback){event=callback;return {remove:()=>calls.push('removed')}},
    async startViewer(session){id=session;return 'http://example.test/private'},
    async stopViewer(session){assert.equal(session,id);calls.push('stopped')},
    async answer(session,sdp){assert.equal(session,id);calls.push(sdp)}
  };
  const open=new Function('requireOptionalNativeModule','viewer',source+'\nreturn openTabletView')(()=>server,{});
  const record=value=>calls.push(value);
  const view=open(record,record,record);
  t.after(()=>view.close());
  await Promise.resolve();
  assert.match(calls.at(-1),/example.test\/private/);
  event({session:'old',type:'joined'});
  view.signal('{"type":"answer","sdp":"early"}');
  assert.equal(calls.length,2);
  event({session:id,type:'joined'});
  event({session:id,type:'offer',sdp:'offer body'});
  assert.match(calls.at(-1),/window.startView.*offer body/);
  view.signal('{"type":"answer","sdp":"answer body"}');
  assert.equal(calls.at(-1),'answer body');
  event({session:id,type:'closed'});
  assert.equal(view.closed,true);
  view.close();
  event({session:id,type:'joined'});
  view.signal('{"type":"connected"}');
  assert.deepEqual(calls.slice(-4),['removed','stopped','window.endView()','']);
});
