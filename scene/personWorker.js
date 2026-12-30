function personWorker(){
  let model;
  self.onmessage=async({data})=>{
    try{
      if(data.module){
        const {ObjectDetector}=await import(data.module);
        const bytes=Uint8Array.from(atob(data.chunks.join('')),c=>c.charCodeAt(0));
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
function bodyVisible(frame,now,regions=[]){
  if(personReady && !personBusy && now-lastBodyCheck>=550){
    const surface=document.createElement('canvas');
    surface.width=frame.videoWidth||frame.width;
    surface.height=frame.videoHeight||frame.height;
    const ctx=surface.getContext('2d');
    ctx.drawImage(frame,0,0);
    const image=ctx.getImageData(0,0,surface.width,surface.height);
    personNet.postMessage({image,session:cameraSession,now},[image.data.buffer]);
    personBusy=true;
    lastBodyCheck=now;
  }
  return bodySession===cameraSession && now-lastBody<1500 &&
    bodyBoxes.some(b=>regions.some(p=>p.x>=b.x-.05 && p.x<=b.x+b.w+.05 && p.y>=b.y-.05 && p.y<=b.y+b.h+.05));
}
