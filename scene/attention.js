// Pool nearby changed pixels into cells, then find separate moving regions.
// A single centroid of the whole frame would look between two people.
function motionRegions(current, previous, width, height){
  if(!previous) return [];
  const cols=Math.ceil(width/2), rows=Math.ceil(height/2);
  const counts=new Uint8Array(cols*rows);
  let changed=0,brighter=0;
  const quadrants=[0,0,0,0];
  for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
      const i=4*(y*width+x);
      const delta=Math.abs(current[i]-previous[i])+
        2*Math.abs(current[i+1]-previous[i+1])+Math.abs(current[i+2]-previous[i+2]);
      if(delta<96) continue;
      counts[(y>>1)*cols+(x>>1)]++;
      changed++;
      quadrants[(x>=width/2?1:0)+(y>=height/2?2:0)]++;
      if(current[i+1]>previous[i+1]) brighter++;
    }
  }
  // Ignore widespread changes in the same direction (auto-exposure).
  // A nearby hand can cover half the view while leaving one side still.
  if(changed>width*height*.45 && quadrants.every(n=>n>width*height*.07) &&
     Math.min(brighter,changed-brighter)<changed*.1) return [];
  const regions=[];
  const stack=[];
  for(let i=0;i<counts.length;i++){
    if(!counts[i]) continue;
    let mass=0,sx=0,sy=0;
    stack.push(i);
    while(stack.length){
      const index=stack.pop(), weight=counts[index];
      if(!weight) continue;
      counts[index]=0;
      const x=index%cols,y=Math.floor(index/cols);
      mass+=weight;
      sx+=(2*x+1)*weight;
      sy+=(2*y+1)*weight;
      for(let row=Math.max(0,y-1);row<=Math.min(rows-1,y+1);row++){
        for(let col=Math.max(0,x-1);col<=Math.min(cols-1,x+1);col++){
          const neighbor=row*cols+col;
          if(counts[neighbor]) stack.push(neighbor);
        }
      }
    }
    if(mass>=12) regions.push({x:sx/mass/width,y:sy/mass/height,mass});
  }
  return regions;
}

function createAttention(){
  let focus, lastSeen=-Infinity, pending, pendingAt;
  const distance=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*.7);
  return function choose(regions,face,now){
    // Prefer the nose over motion caused by talking or blinking.
    const options=regions.filter(p=>!face ||
      Math.abs(p.x-face.x)>face.rx || Math.abs(p.y-face.y)>face.ry);
    if(now-lastSeen>650) focus=null;
    if(focus){
      const nearby=options.filter(p=>distance(p,focus)<.21);
      if(nearby.length){
        nearby.sort((a,b)=>distance(a,focus)-distance(b,focus));
        focus=nearby[0];
        lastSeen=now;
        pending=null;
        return focus;
      }
    }
    // Require repeated activity before leaving a face or a recent fixation.
    const next=options.sort((a,b)=>b.mass-a.mass)[0];
    if(next){
      const repeated=pending && now-pendingAt<400 && distance(next,pending)<.23;
      if(repeated || (!focus && (!face || next.mass>=72))){
        focus=next;
        lastSeen=now;
        pending=null;
        return focus;
      }
      pending=next;
      pendingAt=now;
    }else pending=null;
    return focus || face;
  };
}

// Ignore small landmark noise. A sudden jump across the frame must persist
// into a second sample, while ordinary walking can move on every sample.
function createGazeFilter(){
  let stable, jump, last=-Infinity;
  return (point,now)=>{
    const gap=now-last;
    last=now;
    if(!stable || gap>800){
      jump=null;
      return stable={x:point.x,y:point.y};
    }
    const dx=point.x-stable.x, dy=point.y-stable.y;
    const distance=Math.hypot(dx,dy);
    if(distance>.22 && (!jump || Math.hypot(point.x-jump.x,point.y-jump.y)>.18)){
      jump=point;
      return stable;
    }
    jump=null;
    if(distance<.017) return stable;
    const gain=1-Math.exp(-Math.min(gap,190)/(distance>.075?82:175));
    return stable={x:stable.x+dx*gain,y:stable.y+dy*gain};
  };
}
