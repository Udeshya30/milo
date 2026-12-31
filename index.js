import React, {useEffect, useRef, useState} from 'react';
import {AppState, BackHandler, Linking, Pressable, Text, PermissionsAndroid, StatusBar, View, ToastAndroid} from 'react-native';
import {registerRootComponent} from 'expo';
import {Asset} from 'expo-asset';
import {File} from 'expo-file-system';
import {useKeepAwake} from 'expo-keep-awake';
import * as NavigationBar from 'expo-navigation-bar';
import * as Orientation from 'expo-screen-orientation';
import {WebView} from 'react-native-webview';
import NativeFeed from './PreviewFeed';
import ConfigurationPassword from './ConfigurationPassword';
import TelegramAlerts from './TelegramAlerts';
import {music} from './Music';
import {microphone} from './Microphone';
import modules from './generated/modules';
import scene from "./generated/scene";

const source = {
  baseUrl: 'https://milo.invalid/',
  html: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; connect-src blob:; media-src blob:; img-src data:; worker-src blob:">
  <style>*{margin:0;background:black;overflow:hidden;touch-action:none}canvas{display:block}</style>
  <canvas></canvas><script>${scene}</script>`
};


const camera=PermissionsAndroid.PERMISSIONS.CAMERA;

function Milo(){
  useKeepAwake();
  const web=useRef(null);
  const alerts=useRef(null),photoCamera=useRef(null);
  const password=useRef(null),unlocked=useRef(false);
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
  const cameraInterval=useRef(100);
  const [native,setNative]=useState(null);
  const active=useRef(AppState.currentState!=='background');
  const player=useRef(null);
  const mic=useRef(null),live=useRef(false);
  if(!mic.current) mic.current=microphone(web,active,cameraInterval,live);
  const ready=useRef(false);
  const allowed=useRef(false);
  function syncCamera(){
    if(!ready.current || !web.current) return;
    const run=active.current && allowed.current;
    if(!run) setNative(null);
    web.current.injectJavaScript(run?'window.resumeCamera();true;':'window.stopCamera();true;');
  }
  const [access,setAccess]=useState('checking');
  const busy=useRef(false);
  const asked=useRef(false);
  const loaded=useRef(null);

  // Android permission must work even if WebView messaging isn't ready.
  async function checkCamera(prompt){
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
    Orientation.lockAsync(Orientation.OrientationLock.LANDSCAPE).catch(console.warn);
    const change=AppState.addEventListener('change',state=>{
      active.current=state==='active';
      if(active.current) checkCamera(false);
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
    return ()=>{player.current.dispose();change.remove();focus.remove();back.remove();mic.current.background()};
  },[]);


  async function loadAssets(){
    const view=web.current;
    if(!view || loaded.current===view || !allowed.current) return;
    loaded.current=view;
    const send=code=>{if(web.current===view) view.injectJavaScript(code+';true;')};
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
          if(web.current!==view) return;
          send(`window.parts[${i}].push('${bytes.slice(j,j+65536)}')`);
          await new Promise(resolve=>setTimeout(resolve,16));
        }
      }
      send('window.loadModel()');
      try{
        const handAsset=require('./generated/hand.milodata');
        const asset=await Asset.fromModule(handAsset).downloadAsync();
        const bytes=await new File(asset.localUri).base64();
        for(let j=0;j<bytes.length;j+=131072){
          if(web.current!==view) return;
          send(`window.handParts.push('${bytes.slice(j,j+131072)}')`);
          await new Promise(resolve=>setTimeout(resolve,16));
        }
      }catch(error){
        console.warn(error);
      }finally{
        send('window.finishHands()');
      }
      try{
        const asset=await Asset.fromModule(require('./generated/person.milodata')).downloadAsync();
        const bytes=await new File(asset.localUri).base64();
        for(let j=0;j<bytes.length;j+=131072){
          if(web.current!==view) return;
          send(`window.personParts.push('${bytes.slice(j,j+131072)}')`);
          await new Promise(resolve=>setTimeout(resolve,16));
        }
      }finally{send('window.finishPeople()')}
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
    {native && <NativeFeed key={native.id+":"+videoMode} videoMode={videoMode} photoCamera={photoCamera} request={native} web={web} cameraInterval={cameraInterval}/>}
    <WebView ref={web} source={source} style={{backgroundColor:'black'}}
      onLoad={()=>{
        console.info('[Milo] configuration locked · camera page loaded');
        lockConfiguration();
        alerts.current?.disarm();
        mic.current.reset();
        cameraInterval.current=100;
        ready.current=true;
        loaded.current=null;
        syncCamera();
        if(!busy.current && active.current) mic.current.foreground();
      }}
      onMessage={({nativeEvent:{data}})=>{
        if(data.startsWith('live:')) return alerts.current?.liveSignal(data.slice(5));
        if(data==='config:lock') return lockConfiguration();
        if(data==='config:request'){
          if(active.current && !unlocked.current) password.current?.request();
          return;
        }
        if(data==='config:change'){
          if(active.current && unlocked.current) password.current?.request(true);
          return;
        }
        if(data==='alerts:open'){
          if(active.current && unlocked.current) alerts.current?.open();
          return;
        }
        if(!unlocked.current && ['mic:settings','mic:toggle','music:choose'].includes(data)) return;
        if(data==='alerts:stop') return alerts.current?.disarm();
        if(data.startsWith('alerts:')){
          if(allowed.current && active.current) alerts.current?.receive(data);
          return;
        }
        if(data.startsWith('music:')) return player.current?.command(data.slice(6));
        if(data.startsWith('mic:')){
          mic.current.message(data.slice(4));
          return;
        }
        if(data.startsWith('[Milo]')){
          console.info(data);
          if(data==='[Milo] preview ready') loadAssets();
          if(data==='[Milo] sleeping') cameraInterval.current=225;
          if(data==='[Milo] standby') cameraInterval.current=500;
          if(data==='[Milo] awake' || data==='[Milo] release native') cameraInterval.current=100;
          const match=data.match(/^\[Milo\] native (front|back) (\d+)$/);
          if(match && allowed.current && active.current){
            cameraInterval.current=100;
            setNative({side:match[1],id:Number(match[2])});
          }
          if(data==='[Milo] release native') setNative(null);
        }else ToastAndroid.show(data,ToastAndroid.LONG);
      }}
      originWhitelist={['*']} onShouldStartLoadWithRequest={({url})=>url===source.baseUrl || url==='about:blank'}
      mediaPlaybackRequiresUserAction={false} overScrollMode="never" scrollEnabled={false}/>
    <TelegramAlerts liveMic={live} setVideoMode={setVideoMode} bridge={alerts} web={web} active={active} camera={photoCamera}/>
    <ConfigurationPassword control={password} active={active} onUnlock={unlockConfiguration}/>
    {denied && configuring && <View style={{position:'absolute',bottom:14,left:12,right:'41%',alignItems:'center'}}>
      <Pressable accessibilityRole="button" style={{backgroundColor:'#62f1cf',padding:14,borderRadius:24}}
        onPress={()=>blocked?Linking.openSettings().catch(console.warn):checkCamera(true)}>
        <Text style={{color:'#081626',fontWeight:'bold'}}>{blocked?'Open settings → Permissions → Camera':'Allow camera'}</Text>
      </Pressable>
    </View>}
  </View>;
}
registerRootComponent(Milo);
