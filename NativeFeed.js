import React,{useEffect,useRef,useLayoutEffect,useState} from 'react';
import {CameraView} from 'expo-camera';
import {File} from 'expo-file-system';

// CameraX cannot take JPEGs while bound for video. Temporarily replace
// the JPEG sampler with a muted recorder for the duration of a clip.
export default function NativeFeed({request,web,cameraInterval,photoCamera,videoMode,framePending}){
  const [recording,setRecording]=useState(false);
  const pending=useRef(null),recorder=useRef(null);
  useLayoutEffect(()=>{
    if(!videoMode) return;
    const notify=seconds=>web.current?.injectJavaScript(
      'window.nativeRecording('+request.id+','+seconds+');true;');
    const handle={
      recordAsync(options){
        if(pending.current) return Promise.reject(Error('Camera busy'));
        return new Promise((resolve,reject)=>{
          const job={options,started:false};
          job.finish=(clip,error)=>{
            if(pending.current!==job) return;
            clearTimeout(job.timer);
            pending.current=null;
            notify(0);
            setRecording(false);
            if(error) reject(error);
            else resolve(clip);
          };
          job.timer=setTimeout(()=>job.finish(null,Error('Recorder startup timeout')),8000);
          pending.current=job;
          notify(options.maxDuration);
          setRecording(true);
        });
      },
      stopRecording(){
        const job=pending.current;
        if(job?.started) recorder.current?.stopRecording();
        else job?.finish(null);
      }
    };
    photoCamera.current=handle;
    return ()=>{
      photoCamera.current=null;
      handle.stopRecording();
    };
  },[videoMode,photoCamera,request.id,web]);
  async function record(){
    const job=pending.current;
    if(!job || job.started) return;
    job.started=true;
    clearTimeout(job.timer);
    try{job.finish(await recorder.current.recordAsync(job.options))}
    catch(error){job.finish(null,error)}
  }
  if(recording) return <CameraView ref={recorder} mode="video" mute videoQuality="480p"
    style={{position:'absolute',width:160,height:120}} facing={request.side}
    onCameraReady={record} onMountError={()=>pending.current?.finish(null,Error('Recorder unavailable'))}/>;
  return <StillFeed framePending={framePending} request={request} web={web} cameraInterval={cameraInterval}/>;
}

function StillFeed({request,web,cameraInterval,framePending}){
  const camera=useRef(null);
  const running=useRef(false);
  const alive=useRef(true);
  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false;framePending.current=null};
  },[]);
  function fail(){
    if(!alive.current) return;
    running.current=false;
    web.current?.injectJavaScript('window.nativeError('+request.id+');true;');
  }
  async function start(){
    if(running.current) return;
    running.current=true;
    console.info('[Milo] native camera ready',request.side);
    let errors=0, count=0, elapsed=0;
    while(alive.current && running.current && camera.current){
      const startTime=Date.now();
      // Never queue images behind a busy renderer. The WebView acknowledges
      // each JPEG after decoding and sampling it. Its watchdog handles stalls.
      if(framePending.current){
        await new Promise(resolve=>setTimeout(resolve,100));
        continue;
      }
      try{
        const photo=await camera.current.takePictureAsync({base64:true,quality:.35,shutterSound:false});
        if(photo.uri) new File(photo.uri).delete();
        if(!alive.current || !running.current) return;
        if(!photo.base64) throw Error('No frame');
        const token=request.id+'-'+startTime;
        framePending.current=token;
        web.current?.injectJavaScript('window.nativeFrame('+request.id+',"'+photo.base64+'","'+token+'");true;');
        elapsed+=Date.now()-startTime;
        if(++count===15) console.info('[Milo] capture avg ms',Math.round(elapsed/count),photo.width,photo.height,photo.base64.length);
        errors=0;
      }catch{
        if(++errors>=3) return fail();
      }
      await new Promise(resolve=>setTimeout(resolve,Math.max(70,(cameraInterval.current>=500?1000:cameraInterval.current>100?600:260)-(Date.now()-startTime))));
    }
  }
  return <CameraView ref={camera} style={{position:'absolute',width:160,height:120}}
    facing={request.side} animateShutter={false} pictureSize="640x480" mirror={false}
    onCameraReady={start} onMountError={fail}/>;
}
