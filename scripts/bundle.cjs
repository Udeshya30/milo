const fs = require('node:fs');
const root = 'node_modules/@mediapipe/tasks-vision/';
fs.mkdirSync('generated', {recursive:true});
fs.copyFileSync(root+'wasm/vision_wasm_internal.wasm','generated/runtime.milodata');
fs.copyFileSync('face_landmarker.task','generated/face.milodata');
fs.copyFileSync('gesture_recognizer.task','generated/gesture.milodata');
fs.copyFileSync('hand_landmarker.task','generated/hand.milodata');
fs.copyFileSync('person.tflite','generated/person.milodata');
const ort='node_modules/onnxruntime-web/dist/';
for(const [name,file] of Object.entries({
  ort:ort+'ort.wasm.min.mjs',ortLoader:ort+'ort-wasm-simd-threaded.mjs',
  ortWasm:ort+'ort-wasm-simd-threaded.wasm',sface:'sface-int8.onnx'
})) fs.copyFileSync(file,'generated/'+name+'.milodata');
const code = ['vision_bundle.mjs','wasm/vision_wasm_internal.js'].map(file =>
  fs.readFileSync(root+file,'base64'));
fs.writeFileSync('generated/modules.js','export default '+JSON.stringify(code)+';\n');
const durations=require('../audio/voiceDurations.json');
const cues=Object.fromEntries(Object.keys(durations).map(name=>[
  name,fs.readFileSync('modules/milo-viewer/android/src/main/assets/milo/'+name+'.mp3','base64')
]));
const scene = 'const cueDuration='+JSON.stringify(durations)+',cueMP3='+JSON.stringify(cues)+';\n'+
  ['eyes','attention','touch','gestures','sleep','daytime','debug','display','personality','familiar','sfaceWorker','sface','greetings','personWorker','alerts','live','voice','reactions','dance','faceWorker','life','movement','tracking','previews','main'].map(file=>fs.readFileSync('scene/'+file+'.js','utf8')).join('\n');
fs.writeFileSync('generated/scene.js','export default '+JSON.stringify(scene)+';\n');

// Spoken clips use the WebView audio player in both Expo Go and standalone builds.
// Physical and resting reactions keep Milo's original nonverbal cues in both modes.
const effectsOnly=new Set(['Yawn','Sneeze','Sigh','Huff','Blink','Wink','Sleep','Dream',
  'Stretch','Standby','Wake','Idle','neutral']);
const audition={},lengths={};
for(const file of fs.readdirSync('audio/audition').filter(f=>f.endsWith('.mp3'))){
  const name=file.slice(0,-4);
  if(effectsOnly.has(name.replace(/^(Pip|Buddy)/,''))) continue;
  const bytes=fs.readFileSync('audio/audition/'+file);
  audition[name]=bytes.toString('base64');
  lengths[name]=Math.ceil(bytes.length/8); // mono 64 kbps, including header
}
const demo='Object.assign(cueMP3,'+JSON.stringify(audition)+');Object.assign(cueDuration,'+JSON.stringify(lengths)+');'+
  fs.readFileSync('scene/audition.js','utf8');
fs.writeFileSync('generated/audition.js','export default '+JSON.stringify(demo)+';\n');

// Package the offline keyword worker without runtime code generation.
const speechRoot='node_modules/pocketsphinx.js/webapp/js/';
const binary=fs.readFileSync(speechRoot+'pocketsphinx.wasm','base64');
const loader=fs.readFileSync(speechRoot+'pocketsphinx.js','utf8')
  .replace(/function craftInvokerFunction.*?return invokerFunction}/,()=>fs.readFileSync('scripts/invoker.js','utf8'))
  .replace(/function createNamedFunction\(name,body\)\{.*?\)\(body\)\}/,
    'function createNamedFunction(name,body){return function(){return body.apply(this,arguments)}}')
  .replace('return(new Function("dynCall","rawFunction",body))(dynCall,rawFunction)',
    'return function(...args){return dynCall(rawFunction,...args)}');
if(loader.includes('new Function(') || loader.includes('new_(Function,')) throw Error('Unexpected recognizer wrapper');
const bootstrap=`const commands=${JSON.stringify(require("./commands.json"))};var Module={wasmBinary:Uint8Array.from(atob("${binary}"),c=>c.charCodeAt(0)),print:()=>{},printErr:()=>{},onRuntimeInitialized:listen};\n`;
fs.writeFileSync('generated/keyword.milodata',fs.readFileSync('scripts/keyword.js','utf8')+'\n'+bootstrap+loader);

const viewer={html:fs.readFileSync('live/index.html','utf8'),js:fs.readFileSync('live/viewer.js','utf8')};
fs.writeFileSync('generated/viewer.js','export default '+JSON.stringify(viewer)+';\n');
