const test=require('node:test');
const assert=require('node:assert/strict');
const {code}=require('@babel/core').transformFileSync('planner/Planner.js',{
  babelrc:false,configFile:false,
  plugins:['@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs']
});

test('bottom-right tools have fixed circular targets, native springs and separate actions',()=>{
  let opened=false,captured=false;
  const springs=[];
  const react={
    createElement:(type,props,...children)=>({type,props,children}),
    useState:value=>[typeof value==='function'?value():value,v=>{if(v===true) opened=true}],
    useRef:current=>({current}),useEffect(){}
  };
  const Animated={View:'animated',Value:class {},spring:(_,options)=>({start:()=>springs.push(options)})};
  const modules={react,'react-native':{Animated,StyleSheet:{create:s=>s}},expo:{isRunningInExpoGo:()=>true},
    './direct':{provider:()=> 'OpenAI'}};
  const mod={};
  new Function('exports','require','__DEV__','process',code)(mod,n=>modules[n]||{},true,
    {env:{EXPO_PUBLIC_MILO_OPENAI_KEY:'dummy'}});
  const ui=mod.default({control:{current:{}},active:{current:true},web:{current:null},
    dictate:()=>{captured=true;return new Promise(()=>{})}});
  const tools=ui.children[0];
  assert.equal(tools.props.style.bottom,16);
  assert.equal(tools.props.style.right,16);
  assert.equal(tools.props.style.flexDirection??'column','column');
  const [tasks,mic]=tools.children.map(child=>child.type(child.props));
  assert.match(tasks.props.accessibilityLabel,/My tasks/);
  assert.equal(mic.props.accessibilityLabel,'Talk to Milo');
  for(const button of [tasks,mic]){
    const style=button.children[0].props.style[0];
    assert.equal(style.width,style.height);
    assert.ok(style.width>=48);
    button.props.onPressIn();
    button.props.onPressOut();
  }
  assert.deepEqual(springs.map(s=>s.toValue),[.9,1,.9,1]);
  assert.ok(springs.every(s=>s.useNativeDriver));
  tasks.props.onPress();
  assert.ok(opened && !captured);
  mic.props.onPress();
  assert.ok(captured);
});
