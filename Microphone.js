import {createSoundDetector} from './scene/soundWake';
import {Linking} from 'react-native';
import {AudioModule,getRecordingPermissionsAsync,requestRecordingPermissionsAsync} from 'expo-audio';
import {Asset} from 'expo-asset';
import {File,Paths} from 'expo-file-system';
import {fromByteArray} from 'base64-js';

// Only the off preference persists. No samples or transcripts are written.
export function microphone(web,active,cameraInterval){
  const muted=new File(Paths.document,'milo-mic-off');
  let enabled=!muted.exists;
  let stream,subscription,loading=false,loaded=false,token=0,checking=false,asked=false;
  const send=code=>web.current?.injectJavaScript(code+';true;');
  const status=label=>send('window.micStatus('+JSON.stringify(label)+')');
  function pause(){
    token++;
    subscription?.remove();
    stream?.stop();
    stream?.release();
    stream=subscription=null;
    loading=false;
    send('window.pauseKeyword()');
  }
  async function loadKeyword(id){
    if(loaded || loading) return;
    loading=true;
    try{
      const asset=await Asset.fromModule(require('./generated/keyword.milodata')).downloadAsync();
      const bytes=await new File(asset.localUri).base64();
      if(id!==token) return;
      send('window.keywordParts=[]');
      for(let j=0;j<bytes.length;j+=131072){
        if(id!==token) return;
        send(`window.keywordParts.push('${bytes.slice(j,j+131072)}')`);
        await new Promise(resolve=>setTimeout(resolve,16));
      }
      if(id===token) send('window.loadKeyword()');
    }catch{
      if(id===token) loading=false;
    }
  }
  async function start(prompt=false){
    if(!enabled || !active.current || stream || checking) return;
    checking=true;
    try{
      let result=await getRecordingPermissionsAsync();
      if(!result.granted && result.canAskAgain && (prompt || !asked)){
        asked=true;
        result=await requestRecordingPermissionsAsync();
      }
      if(!enabled || !active.current) return;
      if(!result.granted){
        status(result.canAskAgain?'Allow mic':'Mic settings');
        return;
      }
      const id=++token;
      stream=new AudioModule.AudioStream({sampleRate:16000,channels:1,encoding:'int16'});
      let first=true;
      const detect=createSoundDetector();
      subscription=stream.addListener('audioStreamBuffer',({data,sampleRate})=>{
        if(id!==token || !active.current) return;
        // Send only an activity event during sleep, never the PCM stream.
        const audible=detect(new Int16Array(data),sampleRate);
        if(audible) send('window.soundActivity()');
        if(cameraInterval.current>100 || !loaded) return;
        const encoded=fromByteArray(new Uint8Array(data));
        if(!encoded) return;
        if(first){
          console.info('[Milo] microphone streaming');
          first=false;
        }
        send(`window.micAudio('${encoded}',${Number(sampleRate)})`);
      });
      await stream.start();
      if(id!==token) return;
      status('Mic on');
      // Basic sound wake works immediately, even without the name recognizer.
      loadKeyword(id);
    }catch{
      pause();
      status('Retry mic');
    }finally{
      checking=false;
    }
  }
  return {
    reset(){loaded=false;pause();status(enabled?'Starting mic':'Mic off')},
    background:pause,
    foreground:start,
    async message(action){
      if(action==='settings'){await Linking.openSettings().catch(()=>status('Retry mic'));return}
      if(action==='ready' || action==='error'){
        loading=false;
        loaded=action==='ready';
        return;
      }
      if(action!=='toggle') return;
      if(stream){
        enabled=false;
        pause();
        status('Mic off');
        if(!muted.exists) muted.create();
      }else{
        if(muted.exists) muted.delete();
        enabled=true;
        start(true);
      }
    }
  };
}
