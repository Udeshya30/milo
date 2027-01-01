// Compare eye-aligned, contrast-normalized patches locally. This heuristic is
// sensitive to pose and lighting and is never used to authorize access.
let facePatch;
function facePrint(frame,points,feedback){
  const a=points?.[33],b=points?.[263];
  if(!a || !b) return;
  const w=frame.videoWidth||frame.width,h=frame.videoHeight||frame.height;
  const dx=(b.x-a.x)*w,dy=(b.y-a.y)*h,span=Math.hypot(dx,dy);
  if(span<18) return feedback?.('Move closer to the camera.');
  if(Math.abs((points[1].x-(a.x+b.x)/2)*w)>.24*span) return feedback?.('Look straight at Milo.');
  if(!facePatch){
    const patch=document.createElement('canvas');
    patch.width=patch.height=16;
    facePatch=patch.getContext('2d',{willReadFrequently:true});
  }
  const ctx=facePatch;
  ctx.resetTransform();
  ctx.clearRect(0,0,16,16);
  ctx.translate(8,6);
  ctx.scale(10/span,10/span);
  ctx.rotate(-Math.atan2(dy,dx));
  ctx.drawImage(frame,-(a.x+b.x)*w/2,-(a.y+b.y)*h/2);
  const pixels=ctx.getImageData(0,0,16,16).data;
  const gray=Array.from({length:256},(_,i)=>(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])/4);
  const mean=gray.reduce((s,v)=>s+v,0)/256;
  const sd=Math.sqrt(gray.reduce((s,v)=>s+(v-mean)**2,0)/256);
  if(sd<10) return feedback?.('Try more light on your face.');
  return gray.map(v=>Math.round(Math.min(127,Math.max(-127,(v-mean)*40/sd))));
}
function looksFamiliar(print,saved){
  return saved.some(ref=>ref.length===print.length &&
    print.reduce((sum,v,i)=>sum+(v-ref[i])**2,0)/print.length<800);
}
