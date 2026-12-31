// Five-point similarity transform to OpenCV's 112 × 112 SFace reference.
function faceTransform(p,w,h){
  const pairs=[[p[468],38.2946,51.6963],[p[473],73.5318,51.5014],
    [p[1],56.0252,71.7366],[p[61],41.5493,92.3655],[p[291],70.7299,92.2041]];
  if(pairs.some(([point])=>!point)) return;
  let x=0,y=0,u=0,v=0;
  for(const [q,a,b] of pairs){x+=q.x*w/5;y+=q.y*h/5;u+=a/5;v+=b/5}
  let dot=0,cross=0,scale=0;
  for(const [q,a,b] of pairs){
    const dx=q.x*w-x,dy=q.y*h-y;
    dot+=dx*(a-u)+dy*(b-v);
    cross+=dx*(b-v)-dy*(a-u);
    scale+=dx*dx+dy*dy;
  }
  if(!(scale>0)) return;
  const a=dot/scale,b=cross/scale;
  return [a,b,-b,a,u-a*x+b*y,v-b*x-a*y];
}
function similarity(a,b){
  let dot=0;
  for(let i=0;i<128;i++) dot+=a[i]*b[i];
  return dot;
}
function encodeFeatures(views){
  return btoa(String.fromCharCode(...views.flat().map(x=>Math.round(x*127)+128)));
}
function decodeFeatures(value){
  const raw=Array.from(atob(value),c=>c.charCodeAt(0)-128);
  return [0,128,256].map(start=>{
    const view=raw.slice(start,start+128),length=Math.hypot(...view);
    if(!length) throw Error('Empty profile');
    return view.map(x=>x/length);
  });
}
function embeddingMatch(vector,profiles){
  const ranked=Object.entries(profiles).map(([slot,views])=>{
    const scores=views.map(ref=>similarity(vector,ref)).sort((a,b)=>b-a);
    return {slot,score:scores[1]};
  }).sort((a,b)=>b.score-a.score);
  const score=ranked[0]?.score??0;
  const ambiguous=ranked.length>1 && score-ranked[1].score<.08;
  return {slot:score>=.50 && !ambiguous?ranked[0].slot:'Visitor',score,ambiguous};
}

const recognitionLine=document.getElementById('recognitionLine');
let sface=null,sfaceReady=false,faceJob,lastEmbedding=-Infinity,faceWatchdog,faceCost=0;
let faceEpoch=0;
const crop=document.createElement('canvas');
crop.width=crop.height=112;
const cropCtx=crop.getContext('2d',{willReadFrequently:true});
function disableSFace(reason){
  clearTimeout(faceWatchdog);
  sface?.terminate();
  sface=null;sfaceReady=false;faceJob=null;
  recognitionLine.textContent='SFace unavailable · using classic matching';
  report('[Milo] SFace fallback '+String(reason).slice(0,98));
  if(greetingCapture?.advanced) cancelGreeting();
  resetGreetingTest();
  updateGreetingButtons();
}
window.identityChunks=[[],[],[],[]];
window.startIdentity=()=>{
  const assets=window.identityChunks.splice(0);
  if(assets.length!==4 || assets.some(parts=>!parts.length)) return disableSFace('Missing asset');
  try{
    const path=URL.createObjectURL(new Blob(['('+sfaceWorker.toString()+')()'],{type:'text/javascript'}));
    const worker=sface=new Worker(path);
    URL.revokeObjectURL(path);
    recognitionLine.textContent='Starting SFace…';
    faceWatchdog=setTimeout(()=>disableSFace('Startup timeout'),30000);
    worker.onerror=e=>{e.preventDefault();disableSFace(e.message)};
    worker.onmessage=({data})=>{
      if(worker!==sface) return;
      clearTimeout(faceWatchdog);
      if(data.error) return disableSFace(data.error);
      faceCost=Math.round(data.elapsed);
      if(data.ready){
        sfaceReady=true;
        report('[Milo] SFace ready · warm inference '+faceCost+' ms');
        recognitionLine.textContent='SFace ready · '+faceCost+' ms';
        updateGreetingButtons();
        return;
      }
      const job=faceJob;
      faceJob=null;
      if(!job || job.epoch!==faceEpoch || job.session!==cameraSession || rest.asleep ||
         document.hidden || job.capture!==greetingCapture || performance.now()-job.time>4800 || performance.now()-lastClearFace>1500) return;
      processEmbedding(job,data.vector,performance.now());
    };
    worker.postMessage({assets});
  }catch(error){disableSFace(error)}
};
function identifyFace(frame,points,print,now){
  if(faceJob || now-lastEmbedding<Math.max(520,faceCost*1.3)) return;
  const transform=faceTransform(points,frame.videoWidth||frame.width,frame.videoHeight||frame.height);
  if(!transform) return;
  cropCtx.resetTransform();
  cropCtx.fillStyle='#000';cropCtx.fillRect(0,0,112,112);
  cropCtx.setTransform(...transform);
  cropCtx.drawImage(frame,0,0);
  const pixels=cropCtx.getImageData(0,0,112,112).data;
  cropCtx.resetTransform();cropCtx.clearRect(0,0,112,112);
  lastEmbedding=now;
  faceJob={print,session:cameraSession,capture:greetingCapture,time:now,epoch:faceEpoch};
  faceWatchdog=setTimeout(()=>disableSFace('Inference timeout'),5000);
  sface.postMessage({pixels},[pixels.buffer]);
}
