import React, {useEffect, useRef, useState} from 'react';
import {AppState, BackHandler, Linking, Pressable, Text, PermissionsAndroid, StatusBar, View, ToastAndroid} from 'react-native';
import {moodStore} from './moodStore';
import {greetingStore} from './greetingStore';
import {weatherService} from './weather';
import {watchMovement} from './deviceMovement';
import {watchCharging} from './charging';
import {registerRootComponent,requireOptionalNativeModule} from 'expo';
import {Asset} from 'expo-asset';
import {File,Paths} from 'expo-file-system';
import {useKeepAwake} from 'expo-keep-awake';
import * as NavigationBar from 'expo-navigation-bar';
import * as Orientation from 'expo-screen-orientation';
import {WebView} from 'react-native-webview';
import MediaControls from './MediaControls';
import NativeFeed from './NativeFeed';
import ConfigurationPassword from './ConfigurationPassword';
import TelegramAlerts from './TelegramAlerts';
import {music} from './Music';
import {microphone} from './Microphone';
import modules from './generated/modules';
import scene from "./generated/scene";

import audition from './generated/audition';
const source = {
  baseUrl: 'https://milo.invalid/',
  html: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; connect-src blob:; media-src blob:; img-src data:; worker-src blob:">
  <style>*{margin:0;background:black;overflow:hidden;touch-action:none}canvas{display:block}</style>
  <canvas></canvas><script>${scene}</script><script>${audition}</script>`
};


const effects=requireOptionalNativeModule('MiloViewer');
const cameraOff=new File(Paths.document,'milo-camera-off');
const camera=PermissionsAndroid.PERMISSIONS.CAMERA;

function ChargingIndicator({status}){
  // Two overlapping triangles keep the bolt green on Android regardless of emoji fonts.
  const wedge={position:'absolute',width:11,height:17,borderLeftWidth:11,
    borderLeftColor:'transparent',borderBottomWidth:17,borderBottomColor:'#40ff79'};
  return <View pointerEvents="none" accessible accessibilityLabel={'Battery '+status}
    style={{position:'absolute',top:15,left:19,width:17,height:30,transform:[{skewX:'-16deg'}]}}>
    <View style={{...wedge,top:0,left:0}}/>
    <View style={{...wedge,bottom:0,right:0,transform:[{rotate:'180deg'}]}}/>
  </View>;
}

function Milo(){
  useKeepAwake();
  const web=useRef(null);
  const cuePlayback=useRef(null);
  const memory=useRef(null);
  if(!memory.current) memory.current=moodStore();
  function sendMemory(method,value,flag){
    web.current?.injectJavaScript('window.'+method+'?.('+JSON.stringify(value)+','+flag+');true;');
  }
  const greetings=useRef(null);
  if(!greetings.current) greetings.current=greetingStore();
  function sendGreetings(profiles,message){
    web.current?.injectJavaScript('window.loadGreetings?.('+JSON.stringify(profiles)+','+JSON.stringify(message)+');true;');
  }
  const assistant=useRef(null);
  const alerts=useRef(null),photoCamera=useRef(null);
  const password=useRef(null),unlocked=useRef(false);
  const [powerStatus,setPowerStatus]=useState(null);
  const [showPower,setShowPower]=useState(true);
  const weather=useRef(null);
  const [configuring,setConfiguring]=useState(false);
  function lockConfiguration(){
    unlocked.current=false;
    setConfiguring(false);
    password.current?.cancel();
    alerts.current?.hide();
    web.current?.injectJavaScript('window.setConfiguration?.(false);true;');
  }
  function unlockConfiguration(){
    if(!active.current) return;
    unlocked.current=true;
    setConfiguring(true);
    web.current?.injectJavaScript('window.setConfiguration(true);true;');
  }
  const [videoMode,setVideoMode]=useState(false);
  const framePending=useRef(null);
  const [cameraReady,setCameraReady]=useState(false);
  const [pageKey,setPageKey]=useState(0);
  const lastRecovery=useRef(0);
  const cameraInterval=useRef(100);
  const [native,setNative]=useState(null);
  const active=useRef(AppState.currentState!=='background');
  const player=useRef(null);
  const mic=useRef(null),live=useRef(false);
  if(!mic.current) mic.current=microphone(web,active,cameraInterval,live,unlocked);
  const ready=useRef(false);
  useEffect(()=>{
    if(ready.current && active.current) web.current?.injectJavaScript('window.recorderMode?.('+videoMode+');true;');
  },[videoMode]);
  const cameraTimer=useRef(null);
  useEffect(()=>()=>clearTimeout(cameraTimer.current),[]);
  const lowBattery=useRef(false);
  const movement=useRef(null);
  function syncBattery(){
    if(ready.current && active.current) web.current?.injectJavaScript('window.lowBattery='+lowBattery.current+';true;');
  }
  const [initialCamera]=useState(()=>!cameraOff.exists);
  const cameraOn=useRef(initialCamera);
  const allowed=useRef(false);
  function syncCamera(){
    clearTimeout(cameraTimer.current);
    if(!ready.current || !web.current) return;
    const run=cameraOn.current && active.current && allowed.current;
    if(!run){setNative(null);setCameraReady(false)}
    else if(identity.current?.requested) requestIdentity();
    // Android permission dialogs can pause and resume the activity several
    // times in quick succession. Cancel pending starts, but stop immediately.
    const view=web.current;
    if(!run) view.injectJavaScript('window.cameraStatus('+cameraOn.current+',false);true;');
    else cameraTimer.current=setTimeout(()=>{
      if(ready.current && view===web.current && active.current && cameraOn.current && allowed.current)
        view.injectJavaScript('window.cameraStatus(true,true);true;');
    },350);
  }
  const [access,setAccess]=useState('checking');
  const busy=useRef(false);
  const asked=useRef(false);
  const loaded=useRef(null);
  const identity=useRef(null);
  function requestIdentity(){
    const job=identity.current;
    if(!job || job.started) return;
    job.requested=true;
    if(!job.ready || !cameraOn.current || !active.current || !allowed.current) return;
    job.started=true;
    loadIdentity(job);
  }

  function setCamera(on){
    if(!active.current || !unlocked.current || cameraOn.current===on) return;
    cameraOn.current=on;
    try{
      if(on && cameraOff.exists) cameraOff.delete();
      if(!on && !cameraOff.exists) cameraOff.create();
    }catch{
      ToastAndroid.show('Camera setting could not be saved for next launch',ToastAndroid.LONG);
    }
    if(!on){
      alerts.current?.disarm();
      setAccess('off');
      syncCamera();
    }else checkCamera(true);
  }

  // Android permission must work even if WebView messaging isn't ready.
  async function checkCamera(prompt){
    if(!cameraOn.current){
      syncCamera();
      if(ready.current && active.current) mic.current.foreground();
      return;
    }
    if(busy.current) return;
    busy.current=true;
    try{
      if(await PermissionsAndroid.check(camera)){
        allowed.current=true;
        setAccess('granted');
      }else if(prompt || !asked.current){
        asked.current=true;
        setAccess('asking');
        const result=await PermissionsAndroid.request(camera);
        allowed.current=result==='granted';
        setAccess(result);
      }else{
        allowed.current=false;
        setAccess(old=>old==='never_ask_again'?old:'denied');
      }
    }catch(error){
      console.warn(error);
      allowed.current=false;
      setAccess('denied');
    }finally{
      busy.current=false;
      syncCamera();
      if(ready.current && active.current) mic.current.foreground();
    }
  }

  useEffect(()=>{
    player.current=music(web,active);
    const sensors=requireOptionalNativeModule('ExponentAccelerometer') && require('expo-sensors');
    const monitor=movement.current=watchMovement(sensors?.Accelerometer,event=>{
      if(!active.current || !ready.current) return;
      if(__DEV__) console.info('[Milo] device motion',event.kind);
      web.current?.injectJavaScript('window.tabletMoved?.('+JSON.stringify(event)+');true;');
    });
    if(ready.current) monitor(active.current);
    Orientation.lockAsync(Orientation.OrientationLock.LANDSCAPE).catch(console.warn);
    weather.current=weatherService(state=>{
      if(__DEV__) console.info('[Milo] weather '+(!state.prefs.weather?'disabled':state.weatherState||'setup'));
      setShowPower(state.prefs.battery);
      web.current?.injectJavaScript('window.displayWeather?.('+JSON.stringify(state)+');true;');
    });
    weather.current.active(active.current);
    if(ready.current) weather.current.load();
    const power=requireOptionalNativeModule('ExpoBattery') && watchCharging(require('expo-battery'),kind=>{
      if(active.current && ready.current) web.current?.injectJavaScript('window.batteryReaction?.('+JSON.stringify(kind)+');true;');
    },setPowerStatus,low=>{lowBattery.current=low;syncBattery()});
    // Android level events only report low/okay transitions. Check the exact percentage while open.
    const levelTimer=power && setInterval(()=>{if(active.current) power.refresh()},60000);
    if(__DEV__) console.info('[Milo] charging reactions '+(power?'ready':'unavailable'));
    const change=AppState.addEventListener('change',state=>{
      active.current=state==='active';
      monitor(active.current && ready.current);
      weather.current.active(active.current);
      if(active.current){syncBattery();power?.refresh();checkCamera(false)}
      else{lockConfiguration();alerts.current?.disarm();player.current.pause();mic.current.background();syncCamera()}
    });
    if(active.current) checkCamera(false);
    const hide=()=>NavigationBar.setVisibilityAsync('hidden').catch(console.warn);
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{
      if(!unlocked.current) return false;
      lockConfiguration();
      return true;
    });
    const focus=AppState.addEventListener('focus',hide);
    hide();
    return ()=>{monitor(false);weather.current.dispose();clearInterval(levelTimer);power?.remove();player.current.dispose();change.remove();focus.remove();back.remove();mic.current.background()};
  },[]);


  async function sendHands(view,fallback){
    if(!view) return;
    const parts=fallback?'fallbackParts':'handParts';
    const finish=fallback?'finishFallback':'finishHands';
    try{
      const asset=await Asset.fromModule(fallback?require('./generated/hand.milodata'):
        require('./generated/gesture.milodata')).downloadAsync();
      const bytes=await new File(asset.localUri).base64();
      for(let j=0;j<bytes.length;j+=131072){
        if(web.current!==view) return;
        view.injectJavaScript(`window.${parts}.push('${bytes.slice(j,j+131072)}');true;`);
        await new Promise(resolve=>setTimeout(resolve,16));
      }
    }catch(error){console.warn(error)}
    finally{if(web.current===view) view.injectJavaScript('window.'+finish+'();true;')}
  }
  async function loadIdentity(job){
    const {view,send}=job;
    const assets=[require('./generated/ort.milodata'),require('./generated/ortLoader.milodata'),
      require('./generated/ortWasm.milodata'),require('./generated/sface.milodata')];
    try{
      for(let i=0;i<assets.length;i++){
        const asset=await Asset.fromModule(assets[i]).downloadAsync();
        const bytes=await new File(asset.localUri).base64();
        for(let j=0;j<bytes.length;j+=131072){
          if(view!==web.current || identity.current!==job) return;
          send(`window.identityChunks[${i}].push('${bytes.slice(j,j+131072)}')`);
          await new Promise(resolve=>setTimeout(resolve,24));
        }
      }
      send('window.startIdentity()');
    }catch{
      send("disableSFace('Could not load model files')");
    }
  }
  async function loadPeople(){
    const view=web.current;
    if(!view) return;
    try{
      const asset=await Asset.fromModule(require('./generated/person.milodata')).downloadAsync();
      const bytes=await new File(asset.localUri).base64();
      for(let j=0;j<bytes.length;j+=131072){
        if(web.current!==view) return;
        view.injectJavaScript(`window.personParts.push('${bytes.slice(j,j+131072)}');true;`);
        await new Promise(resolve=>setTimeout(resolve,16));
      }
    }catch(error){console.warn(error)}
    finally{if(web.current===view) view.injectJavaScript('window.finishPeople();true;')}
  }
  async function loadAssets(){
    const view=web.current;
    if(!view || loaded.current===view || !allowed.current) return;
    loaded.current=view;
    const job=identity.current;
    const send=code=>{if(web.current===view && identity.current===job) view.injectJavaScript(code+';true;')};
    job.view=view;job.send=send;
    try{
      send("modelLine.textContent='Loading face model'");
      const assets = [
        require('./generated/face.milodata'),
        require('./generated/runtime.milodata')
      ];
      // Send bounded messages so a large model never occupies one WebView command.
      for(let i=0;i<4;i++){
        let bytes = modules[i];
        if(i>=2){
          const asset = await Asset.fromModule(assets[i-2]).downloadAsync();
          bytes = await new File(asset.localUri).base64();
        }
        for(let j=0;j<bytes.length;j+=65536){
          if(web.current!==view || job!==identity.current) return;
          send(`window.parts[${i}].push('${bytes.slice(j,j+65536)}')`);
          await new Promise(resolve=>setTimeout(resolve,16));
        }
      }
      send('window.loadModel()');
      await sendHands(view,false);
      if(identity.current===job){
        job.ready=true;
        if(job.requested) requestIdentity();
      }
    } catch(error){
      send("modelLine.textContent='Model unavailable'");
      console.warn(error);
      ToastAndroid.show('Tracking could not fully start. Touch to play.',ToastAndroid.LONG);
    }
  }
  const blocked=access==='never_ask_again';
  const denied=access==='denied' || blocked;
  return <View style={{flex:1,backgroundColor:'black'}}>
    <StatusBar hidden/>
    {native && <NativeFeed key={native.id} videoMode={videoMode} photoCamera={photoCamera} request={native} framePending={framePending} web={web} cameraInterval={cameraInterval}/>}
    <WebView key={pageKey} ref={web}
      onRenderProcessGone={()=>{
        clearTimeout(cameraTimer.current);
        ready.current=false;
        identity.current=loaded.current=null;
        movement.current?.(false);
        mic.current.background();
        alerts.current?.disarm();
        lockConfiguration();
        setNative(null);
        setCameraReady(false);
        // Never restart remote sharing or repeatedly reload a failing renderer.
        const now=Date.now();
        if(now-lastRecovery.current<60000){
          ToastAndroid.show('Milo ran out of rendering resources. Reopen Milo.',ToastAndroid.LONG);
          return;
        }
        lastRecovery.current=now;
        setPageKey(key=>key+1);
      }} source={source} style={{backgroundColor:'black'}}
      onLoad={()=>{
        console.info('[Milo] configuration locked · camera page loaded');
        lockConfiguration();
        alerts.current?.disarm();
        mic.current.reset();
        cameraInterval.current=100;
        ready.current=true;
        movement.current?.(active.current);
        const page=web.current;
        effects?.prepareReactions?.().then(()=>{
          if(page===web.current) page?.injectJavaScript('window.nativeReactions=true;window.nativeVoice='+!!effects.playVoice+';true;');
        }).catch(()=>console.warn('Milo using browser reaction sounds'));
        weather.current?.load();
        memory.current(sendMemory);
        greetings.current(sendGreetings);
        syncBattery();
        loaded.current=null;
        identity.current={requested:false,started:false,ready:false};
        syncCamera();
        if(!busy.current && active.current) mic.current.foreground();
      }}
      onMessage={({nativeEvent:{data}})=>{
        if(data.startsWith('frame:')){
          if(framePending.current===data.slice(6)) framePending.current=null;
          return;
        }
        if(data.startsWith('voiceClip:')){
          const [,id,name,gain,rate]=data.split(':');
          if(!/^\d+$/.test(id)) return;
          const page=web.current;
          const finish=ended=>{
            if(page===web.current) page?.injectJavaScript('window.voiceFinished?.('+id+','+!!ended+');true;');
          };
          if(!active.current || !effects?.playVoice) return finish(false);
          effects.playVoice(name,Number(gain),Number(rate)).then(finish,()=>finish(false));
          return;
        }
        if(data.startsWith('cuePlayback:')){
          cuePlayback.current?.(Number(data.slice('cuePlayback:'.length)));
          return;
        }
        if(data.startsWith('cue:')){
          if(active.current && effects?.playReaction){
            const [,name,volume]=data.split(':');
            effects.playReaction(name,Number(volume)).catch(()=>console.warn('Milo sound unavailable'));
          }
          return;
        }
        if(data==='model:people') return loadPeople();
        if(data==='model:identity') return requestIdentity();
        if(data==='model:handFallback') return sendHands(web.current,true);
        if(data.startsWith('live:')) return alerts.current?.liveSignal(data.slice(5));
        if(data==='config:lock') return lockConfiguration();
        if(data==='config:request'){
          if(!active.current || unlocked.current) return;
          if(__DEV__) unlockConfiguration();
          else password.current?.request();
          return;
        }
        if(data==='config:change'){
          if(active.current && unlocked.current) password.current?.request(true);
          return;
        }
        if(data.startsWith('display:')){
          if(active.current && unlocked.current) weather.current?.command(data.slice(8));
          return;
        }
        if(data.startsWith('memory:')){
          if(active.current && (data!=='memory:reset' || unlocked.current)) memory.current(sendMemory,data.slice(7));
          return;
        }
        if(data.startsWith('greetings:')){
          if(active.current && unlocked.current) greetings.current(sendGreetings,data.slice(10));
          return;
        }
        if(data==='camera:on' || data==='camera:off') return setCamera(data==='camera:on');
        if(['planner:wake','planner:ask','planner:tasks','planner:reminder','planner:showPlan'].includes(data)){
          if(active.current) assistant.current?.(data.slice(8),unlocked.current);
          return;
        }
        if(['planner:armVoice','planner:test','planner:finishTest','planner:stopTest','planner:clearTest','planner:voiceOff'].includes(data)){
          if(active.current && unlocked.current) assistant.current?.(data.slice(8),true);
          return;
        }
        if(data==='planner:ai'){
          if(active.current && unlocked.current) assistant.current?.('settings');
          return;
        }
        if(data==='planner:settings'){
          if(active.current && unlocked.current) alerts.current?.open(true);
          return;
        }
        if(data==='alerts:open'){
          if(cameraOn.current && active.current && unlocked.current) alerts.current?.open();
          return;
        }
        if(!unlocked.current && ['mic:settings','mic:toggle','music:choose'].includes(data)) return;
        if(data==='alerts:stop') return alerts.current?.disarm();
        if(data.startsWith('alerts:')){
          if(cameraOn.current && allowed.current && active.current) alerts.current?.receive(data);
          return;
        }
        if(data.startsWith('music:')) return player.current?.command(data.slice(6));
        if(data.startsWith('mic:')){
          mic.current.message(data.slice(4));
          if(data==='mic:ready') assistant.current?.('syncWake');
          return;
        }
        if(data.startsWith('[Milo]')){
          console.info(data);
          if(data==='[Milo] preview ready'){setCameraReady(true);loadAssets()}
          if(data==='[Milo] camera closed') setCameraReady(false);
          if(data==='[Milo] sleeping') cameraInterval.current=225;
          if(data==='[Milo] standby') cameraInterval.current=500;
          if(data==='[Milo] awake' || data==='[Milo] release native') cameraInterval.current=100;
          const match=data.match(/^\[Milo\] native (front|back) (\d+)(?: (192|320))?$/);
          if(match && cameraOn.current && allowed.current && active.current){
            cameraInterval.current=100;
            setNative({side:match[1],id:Number(match[2]),width:Number(match[3]||192)});
          }
          if(data==='[Milo] release native') setNative(null);
        }else ToastAndroid.show(data,ToastAndroid.LONG);
      }}
      originWhitelist={['*']} onShouldStartLoadWithRequest={({url})=>url===source.baseUrl || url==='about:blank'}
      mediaPlaybackRequiresUserAction={false} overScrollMode="never" scrollEnabled={false}/>
    <MediaControls web={web} cuePlayback={cuePlayback} hidden={configuring}/>
    {showPower && powerStatus && <ChargingIndicator status={powerStatus}/>}
    <TelegramAlerts assistant={assistant} capture={(signal,progress)=>mic.current.capture(signal,progress)} finishCapture={()=>mic.current.finishCapture()} dictate={effects?.dictate?()=>mic.current.dictate(effects):null}
      cancelDictation={()=>effects?.cancelDictation?.()} configuring={configuring} showPower={showPower && !!powerStatus} liveMic={live} setVideoMode={setVideoMode} bridge={alerts} web={web} active={active} cameraAvailable={cameraReady && allowed.current && cameraOn.current} camera={photoCamera}/>
    <ConfigurationPassword control={password} active={active} onUnlock={unlockConfiguration}/>
    {cameraOn.current && denied && configuring && <View style={{position:'absolute',bottom:14,left:12,right:'41%',alignItems:'center'}}>
      <Pressable accessibilityRole="button" style={{backgroundColor:'#62f1cf',padding:14,borderRadius:24}}
        onPress={()=>blocked?Linking.openSettings().catch(console.warn):checkCamera(true)}>
        <Text style={{color:'#081626',fontWeight:'bold'}}>{blocked?'Open settings → Permissions → Camera':'Allow camera'}</Text>
      </Pressable>
    </View>}
  </View>;
}
registerRootComponent(Milo);
