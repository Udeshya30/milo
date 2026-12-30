import React,{useEffect,useRef} from 'react';
import {CameraView} from 'expo-camera';
import {File} from 'expo-file-system';

// Some tablet WebViews never settle getUserMedia. Sample the native camera
// serially on those devices, removing Expo's temporary JPEG before delivery.
export default function NativeFeed({request,web,cameraInterval}){
  const camera=useRef(null);
  const running=useRef(false);
  const alive=useRef(true);
  useEffect(()=>{
    alive.current=true;
    return ()=>{alive.current=false};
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
      try{
        const photo=await camera.current.takePictureAsync({base64:true,quality:.35,shutterSound:false});
        if(photo.uri) new File(photo.uri).delete();
        if(!alive.current || !running.current) return;
        if(!photo.base64) throw Error('No frame');
        web.current?.injectJavaScript('window.nativeFrame('+request.id+',"'+photo.base64+'");true;');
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
