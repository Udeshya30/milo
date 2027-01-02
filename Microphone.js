import {createSoundDetector} from './scene/soundWake';
import {utterance} from './planner/speech';
import {Linking} from 'react-native';
import {AudioModule,getRecordingPermissionsAsync,requestRecordingPermissionsAsync} from 'expo-audio';
import {Asset} from 'expo-asset';
import {File,Paths} from 'expo-file-system';
import {fromByteArray} from 'base64-js';

// The optional Expo voice command is held in memory only.
export function microphone(web,active,cameraInterval,live,meterVisible){
  const muted=new File(Paths.document,'milo-mic-off');
  let enabled=!muted.exists,dictating=false;
  let stream,subscription,loading=false,loaded=false,token=0,checking=false,asked=false;
  const send=code=>web.current?.injectJavaScript(code+';true;');
  const status=label=>send('window.micStatus('+JSON.stringify(label)+')');
  let clip=null,ambient=0;
  function pause(){
    clip?.cancel();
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
      if(id===token){
        loading=false;
        send('window.speechFailed()');
      }
    }
  }
  async function start(prompt=false){
    if(dictating || !enabled || !active.current || stream || checking) return;
    checking=true;
    try{
      let result=await getRecordingPermissionsAsync();
      if(!result.granted && result.canAskAgain && (prompt || !asked)){
        asked=true;
        result=await requestRecordingPermissionsAsync();
      }
      if(dictating || !enabled || !active.current) return;
      if(!result.granted){
        status(result.canAskAgain?'Allow mic':'Mic settings');
        return;
      }
      const id=++token;
      stream=new AudioModule.AudioStream({sampleRate:16000,channels:1,encoding:'int16'});
      let first=true;
      let lastMeter=-Infinity;
      let standout=false,confirmed=false;
      const detect=createSoundDetector((rms,abovePlayback,clearSound)=>{
        confirmed=clearSound;
        standout=abovePlayback;
        if(!clip) ambient=ambient?ambient+(rms-ambient)*(rms<ambient ? .25 : .012):rms;
        if(!clip && meterVisible && !meterVisible.current) return;
        const now=Date.now();
        if(now-lastMeter<(clip?70:cameraInterval.current>100?500:95)) return;
        lastMeter=now;
        const db=Math.round(20*Math.log10(Math.max(1,rms)/32768));
        send('window.inputLevel('+db+')');
      });
      // Keep a short local lead-in while the camera is idle. It only goes to
      // the keyword detector, never into a recorded command or live video.
      let lead=[],leadSize=0,leadRate=0;
      function clearLead(){lead=[];leadSize=0}
      let wakeUntil=0;
      subscription=stream.addListener('audioStreamBuffer',({data,sampleRate})=>{
        if(id!==token || !active.current) return;
        const pcm=new Int16Array(data);
        const audible=detect(pcm,sampleRate);
        if(clip){
          if(leadSize) clearLead();
          if(live?.current) clip.cancel();
          else clip.feed(pcm,sampleRate);
          return;
        }
        // Forward the onset immediately on sound wake, before the camera resumes.
        if(confirmed) send(standout?'window.soundActivity(true)':'window.soundActivity()');
        if(audible || standout || confirmed) wakeUntil=Date.now()+1400;
        const streaming=!!live?.current;
        if(leadSize && (streaming || !loaded || leadRate!==sampleRate)) clearLead();
        if(!streaming && !loaded) return;
        if(!streaming && cameraInterval.current>100 && Date.now()>=wakeUntil){
          leadRate=sampleRate;
          lead.push(pcm.slice());
          leadSize+=pcm.length;
          while(lead.length && leadSize>sampleRate*.32) leadSize-=lead.shift().length;
          return;
        }
        let samples=pcm;
        if(leadSize){
          samples=new Int16Array(leadSize+pcm.length);
          let offset=0;
          for(const part of lead){samples.set(part,offset);offset+=part.length}
          samples.set(pcm,offset);
          clearLead();
        }
        const encoded=fromByteArray(new Uint8Array(samples.buffer));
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
    finishCapture(){clip?.finish()},
    async capture(signal,onProgress){
      if(!enabled || !stream) throw Error('Turn on the microphone in Configuration first.');
      if(live?.current || dictating || clip) throw Error('Microphone busy. End live viewing first.');
      if(signal.aborted || !active.current) throw Error('Listening cancelled.');
      send('window.dictating(true)');
      try{
        return await new Promise((resolve,reject)=>{
          const collect=utterance(ambient,onProgress);
          const cancel=()=>reject(Error('Listening cancelled.'));
          signal.addEventListener('abort',cancel);
          const timer=setTimeout(()=>reject(Error('Microphone timed out. Tap Speak to retry.')),22000);
          clip={cancel,finish(){
            try{resolve(collect.finish())}catch(error){reject(error)}
          },feed(pcm,rate){
            try{const wav=collect(pcm,rate);if(wav) resolve(wav)}
            catch(error){reject(error)}
          },clear(){clearTimeout(timer);signal.removeEventListener('abort',cancel)}};
        });
      }finally{
        clip?.clear();clip=null;
        send('window.dictating(false)');
      }
    },
    async dictate(native){
      if(!enabled || !stream) throw Error('Turn on the microphone in Configuration first.');
      if(live?.current || dictating) throw Error('Microphone busy. End live viewing first.');
      dictating=true;
      send('window.dictating(true)');
      try{
        pause();
        return await native.dictate();
      }finally{
        dictating=false;
        send('window.dictating(false)');
        if(active.current && enabled) start();
      }
    },
    reset(){loaded=false;pause();status(enabled?'Starting mic':'Mic off')},
    background:pause,
    foreground(){if(enabled) return start();status('Mic off')},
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
