// Expo Accelerometer provides g units and a monotonic timestamp in seconds.
// Keep raw samples on the RN side. Only recognized movements reach the WebView.
export function createMovementDetector(){
  let gravity,previous,settledAt,ready=false,nextLift=0,nextSway=0,nextSpin=0;
  let upX=0,upY=1,rise,sideways,anchor,turns=[];
  return ({x,y,z,timestamp})=>{
    const now=timestamp*1000;
    if(![x,y,z,now].every(Number.isFinite)) return;
    const length=Math.hypot(x,y,z);
    const gap=now-previous;
    if(gap<=0) return;
    previous=now;
    if(!gravity || gap>400){
      gravity={x,y,z};
      settledAt=now;
      ready=false;
      rise=sideways=anchor=null;
      turns=[];
      return;
    }
    const g=gravity;
    const baseline=Math.hypot(g.x,g.y,g.z);
    const dx=x-g.x,dy=y-g.y,dz=z-g.z;
    const force=Math.hypot(dx,dy,dz);
    const vertical=(dx*g.x+dy*g.y+dz*g.z)/(baseline||1);
    const flat=Math.hypot(g.x,g.y);
    // The projected up vector handles either landscape rotation, including
    // tablets with a landscape-native sensor. Retain it when laid flat.
    if(flat>.35){upX=g.x/flat;upY=g.y/flat}
    const right=dx*upY-dy*upX;
    const forward=(dz*flat-(dx*upX+dy*upY)*g.z)/(baseline||1);
    const lateral=Math.hypot(right,forward);
    const blend=1-Math.exp(-gap/(ready?530:240));
    g.x+=dx*blend;g.y+=dy*blend;g.z+=dz*blend;
    if(!ready){
      if(force>.055 || Math.abs(length-1)>.13) settledAt=now;
      ready=now-settledAt>=400;
      return;
    }

    // Count strong changes of direction, not individual high samples.
    // A circle produces quarter-turns and a back-and-forth swing reversals.
    if(force>.18 && now>=nextSpin){
      const direction={x:dx/force,y:dy/force,z:dz/force,time:now};
      if(!anchor || now-anchor.time>560){
        turns=[];anchor=direction;
      }else if(now-anchor.time>=95 &&
          anchor.x*direction.x+anchor.y*direction.y+anchor.z*direction.z<.24){
        anchor=direction;
        turns=turns.filter(time=>now-time<1450);
        turns.push(now);
        if(turns.length>=4){
          turns=[];anchor=rise=sideways=null;
          nextSpin=now+3800;nextLift=nextSway=now+2700;
          return {kind:'Dizzy'};
        }
      }
    }

    // A pickup starts with upward acceleration. A short tap, lowering the
    // tablet and the braking pulse at the end of a lift shouldn't count.
    if(vertical<-.075 && !rise) nextLift=Math.max(nextLift,now+500);
    const rising=now>=nextLift && vertical>.028 && vertical>lateral*.48;
    if(rising){
      rise??={start:now,peak:0,impulse:0};
      if(vertical>rise.peak){
        rise.peak=vertical;
        rise.side=Math.abs(right)>.035?Math.sign(right):0;
      }
      rise.impulse+=vertical*Math.min(gap,85);
    }
    if(rise){
      const elapsed=now-rise.start;
      // Slower sensors can sample only the initial push and the braking pulse.
      const braking=gap>=90 && elapsed<=290 && vertical<-.12 && rise.peak>.14;
      const quick=braking || (rising && rise.peak>.215 && elapsed>=38 && rise.impulse>=17);
      if(quick || (rising && elapsed>=115 && rise.impulse>=6)){
        const side=rise.side;
        nextLift=nextSway=now+2000;
        rise=sideways=null;
        return {kind:quick?'Fright':'Pickup',side};
      }
      if(!rising && (gap<90 || elapsed>250)) rise=null;
    }

    if(!rise && lateral>.085 && now>=nextSway){
      sideways??={start:now,right:0,forward:0};
      sideways.right+=right;sideways.forward+=forward;
      if(now-sideways.start>=75){
        const {right:r,forward:f}=sideways;
        sideways=null;
        if(Math.hypot(r,f)<.17) return;
        nextSway=now+440;
        if(Math.abs(r)>Math.abs(f)) return {kind:'Sway',side:Math.sign(r)};
        return {kind:'Sway',depth:Math.sign(f)};
      }
    }else sideways=null;
  };
}

export function watchMovement(sensor,send){
  let subscription,revision=0;
  return async active=>{
    const id=++revision;
    subscription?.remove();
    subscription=null;
    if(!active) return;
    try{
      const available=await sensor?.isAvailableAsync();
      if(id!==revision) return;
      if(!available){send({kind:'Unavailable'});return}
      const detect=createMovementDetector();
      sensor.setUpdateInterval(40);
      subscription=sensor.addListener(sample=>{
        if(id!==revision) return;
        const event=detect(sample);
        if(event) send(event);
      });
      send({kind:'Ready'});
    }catch{
      if(id===revision) send({kind:'Unavailable'});
    }
  };
}
