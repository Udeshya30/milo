// Each camera session gets a fresh gate. Ignore startup exposure changes.
function motionGate(){
  let readyAt=Infinity,lastSent=-Infinity;
  return (now,moving,armed,interval=30000)=>{
    if(!armed){readyAt=Infinity;lastSent=-Infinity;return false}
    if(readyAt===Infinity) readyAt=now+2500;
    if(!moving || now<readyAt || now-lastSent<interval) return false;
    lastSent=now;
    return true;
  };
}
let alertsArmed=false,armVersion=0;
const alertButton=document.getElementById('alerts');
alertButton.onclick=()=>report('alerts:open');
window.alertState=(armed,label)=>{
  if(armed!==alertsArmed) armVersion++;
  alertsArmed=armed;
  alertButton.textContent='Telegram · '+label;
};
function motionPhoto(frame,kind='photo'){
  // Only the camera image, never the screen, markers or debug controls.
  const photo=document.createElement('canvas');
  photo.width=frame.videoWidth || frame.width;
  photo.height=frame.videoHeight || frame.height;
  photo.getContext('2d').drawImage(frame,0,0);
  report('alerts:'+kind+':'+photo.toDataURL('image/jpeg',.86).split(',')[1]);
}

let alertFilter='motion',alertInterval=30000,knownFaces=[],enrollUntil=0,snapshotUntil=0;
window.monitorSettings=(filter,seconds,refs)=>{
  alertFilter=filter;
  alertInterval=seconds*1000;
  knownFaces=refs;
};
window.requestSnapshot=()=>{snapshotUntil=performance.now()+4500};
window.enrollLocal=()=>{enrollUntil=performance.now()+12000;wake(performance.now())};
function watchScene(){
  const due=motionGate();
  let version=-1,recentRegions=[];
  let lastMotion=-Infinity,lastAlert=-Infinity,continuous=false,lastPrint=-Infinity,unknown=0;
  return (frame,now,regions,points)=>{
    if(document.hidden) return;
    if(snapshotUntil>now){
      snapshotUntil=0;
      motionPhoto(frame,'snapshot');
    }
    if(enrollUntil>now && points){
      const print=facePrint(frame,points);
      if(print){
        enrollUntil=0;
        report('alerts:enroll:'+JSON.stringify(print));
      }
    }
    if(version!==armVersion){
      version=armVersion;
      due(now,false,false);
      lastMotion=lastAlert=-Infinity;
      continuous=false;
      unknown=0;
    }
    if(!alertsArmed){
      due(now,false,false);
      lastMotion=lastAlert=-Infinity;
      continuous=false;
      return;
    }
    if(now-lastMotion>2200){continuous=false;unknown=0}
    if(regions.length){lastMotion=now;recentRegions=regions}
    const moving=now-lastMotion<1300;
    let match=moving && alertFilter==='motion';
    const onFace=points && recentRegions.some(p=>Math.abs(p.x-points[1].x)<Math.abs(points[454].x-points[234].x)*.85 &&
      Math.abs(p.y-points[1].y)<Math.abs(points[152].y-points[10].y)*.85);
    if(moving && alertFilter==='person') match=onFace || bodyVisible(frame,now,recentRegions);
    if(moving && alertFilter==='unknown' && points && (onFace || bodyVisible(frame,now,recentRegions)) && knownFaces.length && now-lastPrint>=240){
      lastPrint=now;
      const print=facePrint(frame,points);
      unknown=print && !looksFamiliar(print,knownFaces)?unknown+1:0;
      match=unknown>=2;
    }
    if(due(now,match,true,alertInterval)){
      const follow=continuous && Number.isFinite(lastAlert);
      motionPhoto(frame,follow?'continued':'photo');
      continuous=true;
      lastAlert=now;
    }
  };
}
