const test=require('node:test');
const assert=require('node:assert/strict');
const read=path=>require('fs').readFileSync(path,'utf8');
const {parseCommand:parse,ownerCommand,within,defaults,help}=require('../monitor.js');

test('remote settings validate all arguments before changing camera state',()=>{
  for(const n of [5,10,15,20,25,30]){
    assert.equal(parse('/duration '+n).duration,n);
    assert.equal(parse('/video '+n).duration,n);
  }
  assert.equal(parse('/arm 2h').minutes,120);
  assert.equal(parse('/on 30m').minutes,30);
  assert.equal(parse('/off').type,'disarm');
  for(const filter of ['motion','person','unknown']) assert.equal(parse('/mode '+filter).filter,filter);
  for(const text of ['/active 15','/duration 35','/duration 0','/video -1','/video 7','/photo now','/arm 0m','/arm 25h','/duration 10 extra',
    '/schedule 23:00 23:00','/schedule 24:00 00:01','/cooldown 9','/mode any','/media random'])
    assert.equal(parse(text),undefined,text);
});
test('daily windows use local time and handle midnight, inclusive start and exclusive end',()=>{
  const t=(h,m=0)=>new Date(2026,0,4,h,m);
  const night=parse('/schedule 22:00 07:00').schedule;
  assert.ok(within(night,t(22)) && within(night,t(0)) && within(night,t(6,59)));
  assert.ok(!within(night,t(7)) && !within(night,t(21,59)));
  assert.ok(within(['07:00','12:30'],t(12,29)));
  assert.ok(!within(['07:00','12:30'],t(12,30)));
  assert.equal(parse('/schedule off').type,'disarm');
});
test('remote camera accepts only current, original paired chat commands',()=>{
  const message={chat:{type:'private',id:11},from:{id:11},text:'/PHOTO',date:980};
  const cmd=extra=>ownerCommand({message:{...message,...extra}},11,950,1000);
  assert.equal(cmd({}),'/photo');
  assert.equal(cmd({text:' Active '}),'/active');
  assert.equal(cmd({text:'OFF'}),'/off');
  assert.equal(cmd({text:'turn off later'}),undefined);
  assert.equal(cmd({from:{id:22},text:'active'}),undefined);
  for(const bad of [{from:{id:22}},{chat:{id:22,type:'private'}},{chat:{type:'group',id:11}},
    {date:949},{date:1},{forward_origin:{}},{via_bot:{}},{from:{is_bot:true,id:11}}]) assert.equal(cmd(bad),undefined);
});
test('poll skips backlog and repeated updates and cancels in-flight requests',async()=>{
  let count=0,seen=[],reply,signal;
  const update={update_id:44,message:{date:Math.floor(Date.now()/1000),chat:{type:'private',id:9},from:{id:9},text:'/video'}};
  const poll=new Function('telegram','ownerCommand',read('remote.js').replace(/^import .*$/gm,'').replace('export ','')+';return pollOwner')(
    async(_,method,body,controller)=>{
      if(method==='sendMessage'){reply=body.get('text');return}
      count++;
      signal=controller.signal;
      if(count===1){assert.equal(body.get('offset'),'-1');return [update]}
      if(count===2){assert.equal(body.get('offset'),'45');return [update,{...update,update_id:45}]}
      return [];
    },ownerCommand);
  const stop=poll({chat:{id:9}},text=>{seen.push(text);return 'OK'},()=>{});
  await new Promise(r=>setTimeout(r,380));
  stop();
  assert.deepEqual(seen,['/video']);assert.equal(reply,'OK');assert.ok(signal.aborted);
});
test('experimental face matching accepts a similar sample and rejects a dissimilar one',()=>{
  const familiar=new Function(read('scene/familiar.js')+';return looksFamiliar')();
  const a=Array.from({length:256},(_,i)=>i%2?40:-40);
  assert.ok(familiar(a.map(v=>v+2),[a]));
  assert.ok(!familiar(a.map(v=>-v),[a]));
  assert.ok(!familiar(a,[]));
});
test('monitor follows continued motion and stops when disarmed',()=>{
  const src=read('scene/alerts.js');
  const sent=[];
  const {watchScene,state}=new Function('document','window','report',src+
    ';return {watchScene,state:window.alertState}')({getElementById:()=>({}),createElement:()=>({
      getContext:()=>({drawImage(){}}),toDataURL:()=>',jpeg'
    })},{},m=>sent.push(m)) ;
  const monitor=watchScene();
  state(true,'armed');
  for(let i=0;i<=33000;i+=500) monitor({width:100,height:100},i,[{}]);
  state(false,'off');
  monitor({},80000,[{}]);
  assert.deepEqual(sent,['alerts:photo:jpeg','alerts:continued:jpeg']);
});

test('paired session controls real monitor functions with simulated tablet and network',async()=>{
  const account={token:'fake',chat:{id:15}};
  const bridge={},active={current:true},camera={current:{recordAsync(){}}},web={current:{injectJavaScript(){}}};
  const photos=[],clips=[],modes=[];
  let now=Date.now();
  class Clock extends Date{
    constructor(){super(now)}
    static now(){return now}
  }
  const mocks={
    Date:Clock,defaults,within,help,parseCommand:parse,
    useRef:current=>({current}),useState:value=>[value,()=>{}],useEffect(){},
    SecureStore:{async setItemAsync(){}},pollOwner:()=>()=>{},
    toByteArray:value=>Buffer.from(value,'base64'),photoBody:id=>({id}),
    telegram:async(_,method,body)=>{if(method==='sendPhoto')photos.push(body.id)},
    motionClip:async(_,run,signal)=>{clips.push({seconds:run.duration,signal});return 'Video sent'}
  };
  const controller=read('TelegramAlerts.js').split('export default function ')[1].split('  return <>')[0]
    .replace('[account,setAccount]=useState(null)','[account,setAccount]=useState({token:"fake",chat:{id:15}})');
  const setup=new Function(...Object.keys(mocks),'const key="test";function '+controller+
    'return {enableRemote,session,config,oneshot}};return TelegramAlerts')(...Object.values(mocks));
  const app=setup({bridge,active,camera,cameraAvailable:true,web,setVideoMode:v=>modes.push(v)});
  const {command,tick,receive,disarm}=bridge.current;
  assert.match(command('/photo'),/off/);
  app.enableRemote();
  assert.match(command('/mode unknown'),/Save a familiar/);
  assert.match(command('/active'),/photo .*5s video/);
  for(const seconds of [5,10,15,20,25,30]){
    command('/duration '+seconds);
    assert.equal(app.session.current.duration,seconds);
    command('/off');
    assert.equal(app.session.current,null);
    assert.match(command('/active'),new RegExp(seconds+'s video'));
    assert.equal(app.session.current.video,true);
    assert.equal(app.session.current.duration,seconds);
  }
  command('/off');
  command('/duration 30');
  command('/media both');
  command('/mode person');
  assert.match(command('/arm 2h'),/Armed.*person.*both.*30s/);
  now+=3000;
  receive('alerts:photo:/9j/');
  assert.equal(clips[0].seconds,30);
  assert.deepEqual(photos,[account.chat.id]);
  command('/off');
  assert.equal(clips[0].signal.aborted,true);
  assert.equal(app.session.current,null);
  await new Promise(setImmediate);
  assert.match(command('/photo'),/Requesting/);
  receive('alerts:snapshot:/9j/');
  await new Promise(setImmediate);
  assert.deepEqual(photos,[15,15]);
  // A cold /video must wait for the replacement CameraView, and /off
  // during startup must prevent a late camera from starting capture.
  camera.current=null;
  const before=clips.length;
  command('/video 5');
  command('/off');
  camera.current={recordAsync(){}};
  await new Promise(resolve=>setTimeout(resolve,130));
  assert.equal(clips.length,before);
  camera.current={takePictureAsync(){}};
  command('/video 15');
  assert.equal(clips.length,before);
  camera.current={recordAsync(){}};
  await new Promise(resolve=>setTimeout(resolve,130));
  assert.equal(clips.at(-1).seconds,15);
  command('/on 30m');
  command('/video 10');
  await new Promise(setImmediate);
  assert.equal(clips.at(-1).seconds,10);
  now+=30*60000;
  tick();assert.equal(app.session.current,null);
  now=new Date(2026,0,3,21,59).valueOf();
  assert.match(command('/schedule 22:00 07:00'),/^Off/);
  now+=60000;tick();
  assert.ok(app.session.current);
  now+=9*3600000;tick();
  assert.equal(app.session.current,null);
  disarm();
  assert.equal(app.config.current.schedule,null);
  assert.match(command('/on'),/off/);
  assert.equal(modes.at(-1),false);
});
