const test=require('node:test');
const assert=require('node:assert/strict');
const {code}=require('@babel/core').transformFileSync('MediaControls.js',{
  babelrc:false,configFile:false,
  plugins:['@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs']
});

function mount(media,web,cuePlayback){
  let listener,state,mounted=false,cleanup;
  const ref={current:null};
  const AppState={currentState:'active',addEventListener(type,fn){
    listener=fn;
    return {remove(){listener=null}};
  }};
  const modules={
    expo:{requireOptionalNativeModule:()=>media},
    'react-native':{AppState,Pressable:'button',View:'view',Text:'text'},
    react:{
      useRef:()=>ref,
      useState:initial=>[state??=initial,value=>state=typeof value==='function'?value(state):value],
      useEffect(fn){if(!mounted){mounted=true;cleanup=fn()}},
      createElement:(type,props,...children)=>({type,props,children})
    }
  };
  const exports={};
  new Function('exports','require',code)(exports,name=>modules[name]);
  const render=(hidden=false)=>exports.default({hidden,web,cuePlayback});
  render();
  return {render,change(state){AppState.currentState=state;listener?.(state)},close(){cleanup?.()}};
}

test('media buttons appear on return, dispatch each command and hide on pause and return on playback',async()=>{
  let playing=false;
  const actions=[];
  const ui=mount({musicActive:async()=>playing,pressMediaKey:async action=>{
    actions.push(action);
    if(action==='toggle') playing=!playing;
  }});
  await Promise.resolve();
  assert.equal(ui.render(),null);
  ui.change('background');
  playing=true;
  ui.change('active');
  await new Promise(resolve=>setTimeout(resolve,520));
  const buttons=()=>ui.render().children[1].children[0];
  assert.equal(ui.render().props.style.right,18);
  const [previous,toggle,next]=buttons();
  assert.equal(toggle.props.accessibilityLabel,'Pause');
  await previous.props.onPress();
  assert.ok(buttons()[0].props.style({pressed:false})[1].backgroundColor);
  await toggle.props.onPress();
  assert.equal(playing,false);
  assert.equal(ui.render(true),null);
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(ui.render(),null);
  playing=true;
  ui.change('active');
  await new Promise(resolve=>setTimeout(resolve,520));
  assert.equal(buttons()[1].props.accessibilityLabel,'Pause');
  await next.props.onPress();
  ui.change('background');
  await next.props.onPress();
  assert.equal(ui.render(),null);
  assert.deepEqual(actions,['previous','toggle','next']);
  ui.close();
});

test('Expo Go and a stale Android check leave controls hidden',async()=>{
  assert.equal(mount(null).render(),null);
  const ui=mount({musicActive:async()=>true,pressMediaKey:async()=>{}});
  ui.change('background');
  await Promise.resolve();
  assert.equal(ui.render(),null);
  ui.close();
});

test('background clears playback and ignores a late positive response',async()=>{
  const messages=[];
  let answer;
  const ui=mount({
    musicActive:()=>new Promise(resolve=>answer=resolve),
    pressMediaKey:async()=>{}
  },{current:{injectJavaScript:value=>messages.push(value)}});
  ui.change('background');
  answer(true);
  await Promise.resolve();
  assert.deepEqual(messages,['window.tabletMusic?.(false);true;']);
  ui.close();
});

test('optional Spotify title is plain text and metadata errors leave buttons available',async()=>{
  for(const available of [true,false]){
    const ui=mount({musicActive:async()=>true,pressMediaKey:async()=>{},
      spotifyTitle:async()=>{if(!available) throw Error();return 'Test track'}});
    await new Promise(resolve=>setTimeout(resolve,520));
    const [title,tray]=ui.render().children;
    if(available) assert.equal(title.children.at(-1),'Test track');
    else assert.equal(title,null);
    assert.equal(tray.children[0].length,3);
    ui.close();
  }
});

test('Milo speech invalidates a positive Android poll and checks for ongoing music between lines',async()=>{
  const messages=[],cuePlayback={};
  let answer,calls=0;
  const ui=mount({
    musicActive:()=>++calls===1?new Promise(resolve=>answer=resolve):Promise.resolve(true),
    pressMediaKey:async()=>{}
  },{current:{injectJavaScript:message=>messages.push(message)}},cuePlayback);
  try{
    cuePlayback.current(1700);
    answer(true);
    await Promise.resolve();
    assert.equal(ui.render(),null);
    assert.deepEqual(messages,[]);
    cuePlayback.current(0);
    cuePlayback.current(1800);
    await new Promise(resolve=>setTimeout(resolve,480));
    assert.equal(calls,1);
    cuePlayback.current(0);
    await new Promise(resolve=>setTimeout(resolve,480));
    assert.equal(calls,2);
    assert.equal(ui.render(),null);
    await new Promise(resolve=>setTimeout(resolve,500));
    assert.equal(calls,3);
    assert.ok(ui.render());
    assert.deepEqual(messages,['window.tabletMusic?.(true);true;']);
  }finally{ui.close()}
  assert.equal(cuePlayback.current,null);
});

test('a transient Android audio flag never triggers controls or dancing',async()=>{
  const messages=[];
  let calls=0;
  const ui=mount({musicActive:async()=>++calls===1,pressMediaKey:async()=>{}},
    {current:{injectJavaScript:value=>messages.push(value)}});
  try{
    await new Promise(resolve=>setTimeout(resolve,530));
    assert.equal(calls,2);
    assert.equal(ui.render(),null);
    assert.deepEqual(messages,['window.tabletMusic?.(false);true;']);
  }finally{ui.close()}
});
