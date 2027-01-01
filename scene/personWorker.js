function personWorker(){
  let model;
  self.onmessage=async({data})=>{
    try{
      if(data.module){
        const {ObjectDetector}=await import(data.module);
        const binary=atob(data.chunks.join(''));
        data.chunks.length=0;
        const bytes=new Uint8Array(binary.length);
        for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
        model=await ObjectDetector.createFromOptions(data.files,{
          baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},
          runningMode:'IMAGE',categoryAllowlist:['person'],scoreThreshold:.48,maxResults:4
        });
        postMessage({ready:true});
      }else{
        const result=model.detect(data.image);
        const boxes=result.detections.map(({boundingBox:b})=>({
          x:b.originX/data.image.width,y:b.originY/data.image.height,
          w:b.width/data.image.width,h:b.height/data.image.height
        }));
        postMessage({boxes,session:data.session,now:data.now});
      }
    }catch{postMessage({failed:true})}
  };
}
let bodyBoxes=[],personNet,personBusy=false,personReady=false,lastBody=-Infinity,bodySession,lastBodyCheck=-Infinity;
function startPeople(module,files,chunks){
  const url=URL.createObjectURL(new Blob(['('+personWorker.toString()+')()'],{type:'text/javascript'}));
  personNet=new Worker(url);
  URL.revokeObjectURL(url);
  return new Promise(resolve=>{
    const timer=setTimeout(fail,20000);
    function fail(){
      clearTimeout(timer);
      personReady=false;
      personNet.terminate();
      report('[Milo] body model unavailable');
      resolve();
    }
    personNet.onerror=fail;
    personNet.onmessage=({data})=>{
      if(data.failed) return fail();
      if(data.ready){
        clearTimeout(timer);
        personReady=true;
        report('[Milo] body model ready');
        resolve();
      }else{
        personBusy=false;
        bodySession=data.session;
        bodyBoxes=data.boxes;
        lastBody=data.now;
      }
    };
    personNet.postMessage({module,files,chunks});
  });
}
// Share the existing body worker with the idle animation. Only sample a
// low-resolution frame about once per second when a face isn't available.
function playbackBody(frame,now){
  if(now-lastBodyCheck>=1100) bodyVisible(frame,now,[],320);
  if(bodySession!==cameraSession || now-lastBody>=1600 || !bodyBoxes.length) return;
  const b=bodyBoxes[0];
  return {x:b.x+b.w*.5,y:b.y+b.h*.25,rx:b.w*.5,ry:b.h*.5};
}
let bodySurface,bodyContext,loadPeopleOnDemand,peopleRequested=false;
function bodyVisible(frame,now,regions=[],limit=320){
  if(!personReady){
    peopleRequested=true;
    loadPeopleOnDemand?.();
    return false;
  }
  if(!personBusy && now-lastBodyCheck>=550){
    const surface=bodySurface??=document.createElement('canvas');
    const width=frame.videoWidth||frame.width,height=frame.videoHeight||frame.height;
    const scale=Math.min(1,limit/Math.max(width,height));
    const w=Math.round(width*scale),h=Math.round(height*scale);
    if(surface.width!==w || surface.height!==h){surface.width=w;surface.height=h}
    const ctx=bodyContext??=surface.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(frame,0,0,surface.width,surface.height);
    const image=ctx.getImageData(0,0,surface.width,surface.height);
    personNet.postMessage({image,session:cameraSession,now},[image.data.buffer]);
    personBusy=true;
    lastBodyCheck=now;
  }
  return bodySession===cameraSession && now-lastBody<1500 &&
    bodyBoxes.some(b=>regions.some(p=>p.x>=b.x-.05 && p.x<=b.x+b.w+.05 && p.y>=b.y-.05 && p.y<=b.y+b.h+.05));
}
