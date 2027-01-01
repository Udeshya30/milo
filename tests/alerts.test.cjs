const test=require('node:test');
const assert=require('node:assert/strict');
const read=path=>require('fs').readFileSync(path,'utf8');
const motionGate=new Function(read('scene/alerts.js').split('let alertsArmed')[0]+';return motionGate')();
const helpers=fetch=>new Function('fetch',read('telegram.js').replaceAll('export ','')+';return {privateRecipient,telegram}')(fetch);
test('motion alerts require arming, warm-up, movement and cooldown',()=>{
  const due=motionGate();
  assert.equal(due(0,true,false),false);
  assert.equal(due(100,true,true),false);
  assert.equal(due(2600,false,true),false);
  assert.equal(due(2700,true,true),true);
  assert.equal(due(32699,true,true),false);
  assert.equal(due(32700,true,true),true);
  assert.equal(due(65000,true,false),false);
  assert.equal(due(65001,true,true),false);
});
test('pair only exact private messages with a unique sender',()=>{
  const {privateRecipient}=helpers();
  const msg=(id,type='private',text='/start abc')=>({message:{chat:{type,id,username:'test'},from:{id},text}});
  assert.equal(privateRecipient([msg(2,'group'),msg(3,'private','/start def')],'abc'),null);
  assert.equal(privateRecipient([msg(2),msg(4)],'abc'),null);
  assert.deepEqual(privateRecipient([msg(2)],'abc'),{name:'@test',id:2});
});
test('Telegram delivery uses multipart POST and rejects unsuccessful responses',async()=>{
  const body=new FormData();
  const {telegram}=helpers(async(url,init)=>{
    assert.equal(url,'https://api.telegram.org/botfake/sendPhoto');
    assert.equal(init.method,'POST');
    assert.equal(init.body,body);
    return {status:403,json:async()=>({ok:false})};
  });
  await assert.rejects(telegram('fake','sendPhoto',body),/Unblock/);
});

test('Expo fetch serializes the JPEG bytes, filename and private chat field',async()=>{
  // Expo retains binary parts as objects, while Node's FormData coerces them to strings.
  class Parts extends Map {append(name,value){this.set(name,value)}}
  const photoBody=new Function('FormData',read('telegram.js').replaceAll('export ','')+';return photoBody')(Parts);
  const source=read('node_modules/expo/src/winter/fetch/convertFormData.ts')
    .replace(/^import .*$/gm,'').replaceAll('export ','');
  const convert=new Function(require('node:module').stripTypeScriptTypes(source)+';return convertFormDataAsync')();
  const jpeg=Uint8Array.of(255,216,255,224,0,244,255,217);
  const {body}=await convert(photoBody(123,jpeg));
  const payload=Buffer.from(body);
  assert.ok(payload.includes(jpeg));
  assert.ok(payload.includes('name="photo"; filename="motion.jpg"'));
  assert.ok(payload.includes('content-type: image/jpeg'));
  assert.ok(payload.includes('name="chat_id"\r\n\r\n123'));
  assert.throws(()=>photoBody(123,new Uint8Array()),/Invalid JPEG/);
});

test('motion MP4 has bounded recording, correct Telegram field and cache cleanup',async()=>{
  class Parts extends Map {append(name,value){this.set(name,value)}}
  const videoBody=new Function('FormData',read('telegram.js').replaceAll('export ','')+';return videoBody')(Parts);
  const bytes=Buffer.from([0,0,0,20,102,116,121,112,105,115,111,109]);
  let deleted=0,uploads=0,stopped=0,options;
  class ClipFile{
    exists=true;
    async bytes(){return bytes}
    delete(){deleted++}
  }
  const send=async(token,method,body)=>{
    assert.equal(method,'sendVideo');
    assert.equal(body.get('chat_id'),'123');
    assert.equal(body.get('video').type,'video/mp4');
    assert.deepEqual(await body.get('video').bytes(),bytes);
    uploads++;
  };
  const motionClip=new Function('File','telegram','videoBody',read('MotionClip.js')
    .replace(/^import .*$/gm,'').replace('export ','')+';return motionClip')(ClipFile,send,videoBody);
  const camera={recordAsync:async opts=>{options=opts;return {uri:'fake.mp4'}},stopRecording(){stopped++}};
  const run={chat:{id:123}};
  const controller=new AbortController();
  assert.equal(await motionClip(camera,run,controller.signal),'Video sent');
  assert.deepEqual(options,{maxDuration:5,maxFileSize:8000000});
  const pending=motionClip(camera,run,controller.signal);
  controller.abort();
  assert.equal(await pending,'Cancelled');
  assert.equal(uploads,1);
  assert.equal(deleted,2);
  assert.equal(stopped,1);
  assert.throws(()=>videoBody(123,Buffer.from('invalid')),/Invalid MP4/);
  assert.match(read('NativeFeed.js'),/mute videoQuality="480p"/);
});

test('JPEG fallback binds a muted recorder only for a clip and resumes sampling',async()=>{
  const code=require('@babel/core').transformSync(read('NativeFeed.js')
    .replace(/^import .*$/gm,'').replace('export default ',''),
    {configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx']}).code;
  let recording=false,cleanup,installed=false,slot=0;
  const refs=[],messages=[],photoCamera={current:null};
  const useRef=value=>refs[slot++]??={current:value};
  const useLayoutEffect=fn=>{if(!installed){cleanup=fn();installed=true}};
  const useState=()=>[recording,value=>{recording=value}];
  const React={createElement:(type,props)=>({type,props})};
  const feed=new Function('React','CameraView','useRef','useLayoutEffect','useState',code+';return NativeFeed')(
    React,'camera',useRef,useLayoutEffect,useState);
  function render(){
    slot=0;
    return feed({request:{id:7,side:'front'},photoCamera,videoMode:true,
      web:{current:{injectJavaScript:line=>messages.push(line)}}});
  }
  assert.equal(render().type.name,'StillFeed');
  const handle=photoCamera.current;
  const clip=handle.recordAsync({maxDuration:30});
  const {props}=render();
  assert.equal(props.mode,'video');
  assert.ok(props.mute);
  assert.equal(props.facing,'front');
  props.ref.current={recordAsync:async opts=>({uri:'sample.mp4',duration:opts.maxDuration})};
  await props.onCameraReady();
  assert.equal((await clip).duration,30);
  assert.equal(render().type.name,'StillFeed');
  assert.match(messages[0],/nativeRecording\(7,30\)/);
  assert.match(messages[1],/nativeRecording\(7,0\)/);
  const cancelled=handle.recordAsync({maxDuration:10});
  handle.stopRecording();
  assert.equal(await cancelled,null);
  assert.equal(render().type.name,'StillFeed');
  cleanup();
  assert.equal(photoCamera.current,null);
});

test('the still sampler waits for acknowledgement and drops a capture after unmount',async()=>{
  const code=require('@babel/core').transformSync(read('NativeFeed.js')
    .replace(/^import .*$/gm,'').replace('export default ',''),
    {configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx']}).code;
  let cleanup,resume,finish;
  const sent=[],deleted=[],captures=[];
  const framePending={current:null};
  const mocks={React:{createElement:(type,props)=>props},CameraView:'camera',
    useRef:current=>({current}),useEffect:fn=>{cleanup=fn()},
    File:class {constructor(uri){this.uri=uri}delete(){deleted.push(this.uri)}},
    setTimeout:fn=>{resume=fn}};
  const still=new Function(...Object.keys(mocks),code+';return StillFeed')(...Object.values(mocks));
  const props=still({request:{id:3,side:'front'},web:{current:{injectJavaScript:s=>sent.push(s)}},
    cameraInterval:{current:100},framePending});
  props.ref.current={takePictureAsync:()=>new Promise(resolve=>{
    captures.push(1);
    finish=resolve;
  })};
  const loop=props.onCameraReady();
  finish({uri:'first',base64:'YWJj'});
  await new Promise(setImmediate);
  assert.equal(sent.length,1);
  assert.ok(framePending.current && sent[0].includes(framePending.current));
  for(let i=0;i<5;i++){resume();await new Promise(setImmediate)}
  assert.equal(captures.length,1);
  framePending.current=null;
  resume();
  await new Promise(setImmediate);
  assert.equal(captures.length,2);
  cleanup();
  finish({uri:'late',base64:'YWJj'});
  await loop;
  assert.deepEqual(deleted,['first','late']);
  assert.equal(sent.length,1);
});
