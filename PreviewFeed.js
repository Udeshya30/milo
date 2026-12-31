import React,{useEffect,useRef,useState} from 'react';
import {PixelRatio} from 'react-native';
import {GLView} from 'expo-gl';
import {CameraView} from 'expo-camera';
import {fromByteArray} from 'base64-js';
import NativeFeed from './NativeFeed';

// Expo GL writes its camera texture at the native view's physical size.
const width=192,height=144;
const surface={position:'absolute',width:width/PixelRatio.get(),height:height/PixelRatio.get()};

export default function PreviewFeed({request,web,cameraInterval,photoCamera,videoMode}){
  const [fallback,setFallback]=useState(false);
  const camera=photoCamera,view=useRef(null),context=useRef(null);
  const ready=useRef(false),started=useRef(false);
  const alive=useRef(true),timer=useRef(),texture=useRef(null);
  function release(){
    clearTimeout(timer.current);
    if(texture.current){
      view.current?.destroyObjectAsync(texture.current).catch(()=>{});
      texture.current=null;
    }
  }
  function recover(){
    if(!alive.current) return;
    release();
    console.info('[Milo] using still capture');
    setFallback(true);
  }
  useEffect(()=>{
    alive.current=true;
    const timeout=setTimeout(()=>{if(!started.current) recover()},4000);
    return ()=>{alive.current=false;clearTimeout(timeout);release()};
  },[]);
  async function start(){
    const gl=context.current;
    if(!ready.current || !gl || started.current || !view.current) return;
    started.current=true;
    try{
      texture.current=await view.current.createCameraTextureAsync(camera.current);
      if(!alive.current) return;
      const buffer=gl.createFramebuffer();
      const pixels=new Uint8Array(width*height*4);
      let stale=0,count=0;
      function sample(){
        if(!alive.current || !texture.current) return;
        const start=Date.now();
        try{
          gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture.current,0);
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE){
            gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);
          gl.endFrameEXP();
          // A still scene is valid input. Only an uninitialized texture
          // (all alpha bytes zero) should trigger the camera fallback.
          if(!pixels[3] && !pixels[pixels.length-1] && !pixels[pixels.length/2+3]){
            if(++stale>24) return recover();
          }else{
            stale=0;
            web.current?.injectJavaScript('window.previewFrame('+request.id+',"'+fromByteArray(pixels)+'");true;');
            if(++count===12) console.info('[Milo] live preview read ms',Date.now()-start);
          }
          timer.current=setTimeout(sample,Math.max(24,cameraInterval.current-(Date.now()-start)));
        }catch{recover()}
      }
      timer.current=setTimeout(sample,300);
    }catch(error){
      console.info('[Milo] GL startup',error.message);
      recover();
    }
  }
  if(fallback) return <NativeFeed request={request} web={web} cameraInterval={cameraInterval}/>;
  return <>
    <CameraView mode={videoMode?'video':'picture'} mute videoQuality="480p"
      animateShutter={false} style={surface} ref={camera} facing={request.side} pictureSize="640x480"
      onCameraReady={()=>{ready.current=true;start()}} onMountError={recover}/>
    <GLView style={surface} ref={view} msaaSamples={0} onContextCreate={gl=>{context.current=gl;start()}}/>
  </>;
}
