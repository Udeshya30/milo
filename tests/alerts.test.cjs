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
  assert.match(read('PreviewFeed.js'),/mute videoQuality="480p"/);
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

test('Android video handle becomes available only after a usable GL frame',async()=>{
  const code=require('@babel/core').transformSync(read('PreviewFeed.js')
    .replace(/^import .*$/gm,'').replace('export default ',''),
    {configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx']}).code;
  let cleanup,sample,valid=false;
  const React={createElement:(type,props,...children)=>({type,props,children})};
  const mocks={React,CameraView:'camera',GLView:'gl',PixelRatio:{get:()=>1},
    useRef:current=>({current}),useLayoutEffect:fn=>{cleanup=fn()},
    rgbEncoder:()=>()=>'',setTimeout:(fn,delay)=>{if(delay<4000) sample=fn},clearTimeout(){}};
  const feed=new Function(...Object.keys(mocks),code+';return TextureFeed')(...Object.values(mocks));
  const photoCamera={current:null};
  const {children:[camera,view]}=feed({request:{width:192,id:1},web:{current:null},
    cameraInterval:{current:100},photoCamera,videoMode:true,onFallback:()=>assert.fail('Unexpected fallback')});
  view.props.ref.current={createCameraTextureAsync:async()=>1,destroyObjectAsync:async()=>{}};
  camera.props.ref.current={recordAsync:async()=>({uri:'video.mp4'})};
  camera.props.onCameraReady();
  view.props.onContextCreate({createFramebuffer(){},bindFramebuffer(){},framebufferTexture2D(){},
    checkFramebufferStatus(){return 1},FRAMEBUFFER_COMPLETE:1,endFrameEXP(){},
    readPixels(...args){if(valid) args.at(-1).fill(255)}});
  await new Promise(setImmediate);
  sample();
  assert.equal(photoCamera.current,null);
  valid=true;
  sample();
  assert.equal((await photoCamera.current.recordAsync()).uri,'video.mp4');
  cleanup();
  assert.equal(photoCamera.current,null);
});
