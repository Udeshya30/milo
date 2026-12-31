import React,{useEffect,useRef,useState} from 'react';
import {PixelRatio} from 'react-native';
import {GLView} from 'expo-gl';
import {CameraView} from 'expo-camera';
import {rgbEncoder} from './previewPixels';
import NativeFeed from './NativeFeed';

// Expo GL writes its camera texture at the native view's physical size.
export default function PreviewFeed({request,web,cameraInterval,photoCamera,videoMode}){
  const width=request.width,height=width*3/4;
  const surface={position:'absolute',width:width/PixelRatio.get(),height:height/PixelRatio.get()};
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
      const encode=rgbEncoder(width*height);
      let stale=0,count=0,reading=0,encoding=0;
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
            const read=Date.now();
            const bytes=encode(pixels);
            web.current?.injectJavaScript('window.previewFrame('+request.id+',"'+bytes+'");true;');
            reading+=read-start;
            encoding+=Date.now()-read;
            if(++count===30) console.info('[Milo] preview',width,'read ms',Math.round(reading/count),'send ms',Math.round(encoding/count));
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
