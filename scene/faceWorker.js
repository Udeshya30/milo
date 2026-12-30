// This function runs inside a dedicated WebView worker. Keep its dependencies
// explicit so the same local MediaPipe files can be used by the fallback.
function landmarkWorker(){
  let model,hands;
  self.onmessage=async ({data})=>{
    try{
      if(data.module){
        const {FaceLandmarker,HandLandmarker}=await import(data.module);
        hands=data.hands;
        if(hands){
          const binary=atob(data.options.chunks.join(''));
          delete data.options.chunks;
          const bytes=new Uint8Array(binary.length);
          for(let i=0;i<bytes.length;i++) bytes[i]=binary.charCodeAt(i);
          data.options.baseOptions.modelAssetBuffer=bytes;
        }
        const Task=hands?HandLandmarker:FaceLandmarker;
        model=await Task.createFromOptions(data.files,data.options);
        postMessage({ready:true});
        return;
      }
      const result=model.detectForVideo(data.image,data.now);
      if(hands){
        postMessage({result:{points:result.landmarks[0],sampleTime:data.now},session:data.session,now:data.now});
        return;
      }
      const points=result.faceLandmarks[0];
      // Return only the landmarks and scores used by the gaze controller.
      const face=points?{
        faceLandmarks:[{1:points[1],33:points[33],263:points[263],10:points[10],13:points[13],14:points[14],61:points[61],291:points[291],152:points[152],234:points[234],454:points[454]}],
        sampleTime:data.now,faceBlendshapes:result.faceBlendshapes
      }:null;
      postMessage({result:face,session:data.session,now:data.now});
    }catch(error){postMessage({error:String(error).slice(0,96)})}
  };
}

function startLandmarkWorker(module,files,options,hands=false){
  return new Promise((resolve,reject)=>{
    const path=URL.createObjectURL(new Blob(['('+landmarkWorker.toString()+')()'],{type:'text/javascript'}));
    const worker=new Worker(path);
    URL.revokeObjectURL(path);
    let ready=false,busy=false,recent,lastRequest=-Infinity;
    const surface=document.createElement('canvas');
    const ctx=surface.getContext('2d',{willReadFrequently:true});
    const timeout=setTimeout(()=>fail('Worker startup timeout'),12000);
    function fail(reason){
      clearTimeout(timeout);
      worker.terminate();
      if(!ready) reject(Error(reason));
      else if(hands){
        handDetector=null;
        handStatus='Shh unavailable';
        report('[Milo] hand worker stopped '+reason);
      }else{
        detector=null;
        modelLine.textContent='Motion only';
        report('[Milo] worker stopped '+reason);
      }
    }
    worker.onerror=e=>{e.preventDefault();fail(e.message)};
    worker.onmessage=({data})=>{
      if(data.error) return fail(data.error);
      if(data.ready){
        clearTimeout(timeout);
        ready=true;
        resolve({
          detectForVideo(frame,now){
            // Keep at most one inference in flight, never queue old images.
            if(!busy && now-lastRequest>=(hands?310:145)){
              const w=frame.videoWidth||frame.width,h=frame.videoHeight||frame.height;
              const scale=Math.min(1,320/Math.max(w,h));
              const width=Math.round(w*scale),height=Math.round(h*scale);
              if(surface.width!==width || surface.height!==height){
                surface.width=width;surface.height=height;
              }
              ctx.drawImage(frame,0,0,width,height);
              const image=ctx.getImageData(0,0,width,height);
              worker.postMessage({image,now,session:cameraSession},[image.data.buffer]);
              busy=true;
              lastRequest=now;
            }
            if(recent?.session===cameraSession && now-recent.now<(hands?850:600)) return recent.result;
          }
        });
      }else{
        recent=data;
        busy=false;
      }
    };
    worker.postMessage({module,files,options,hands});
  });
}
