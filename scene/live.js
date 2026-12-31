// Forward just the oriented camera and enabled mic. Never capture the eyes or controls.
let broadcast;
function liveSignal(type,extra={}){
  report('live:'+JSON.stringify({type,...extra}));
}
window.endView=()=>{
  const current=broadcast;
  broadcast=null;
  if(!current) return;
  clearTimeout(current.timer);
  for(const track of current.stream.getTracks()) track.stop();
  current.peer.close();
  current.audio?.close().catch(()=>{});
};
window.startView=async offer=>{
  window.endView();
  try{
    const peer=new RTCPeerConnection({iceServers:[]});
    const surface=document.createElement('canvas');
    surface.width=192;surface.height=144;
    const stream=surface.captureStream(10);
    const current=broadcast={peer,surface,stream,ctx:surface.getContext('2d'),next:0};
    const fail=()=>{
      if(current!==broadcast) return;
      window.endView();
      liveSignal('failed');
    };
    current.timer=setTimeout(fail,20000);
    wake(performance.now());
    peer.onconnectionstatechange=()=>{
      if(current!==broadcast) return;
      if(peer.connectionState==='connected'){
        clearTimeout(current.timer);
        liveSignal('connected');
      }else if(['closed','failed','disconnected'].includes(peer.connectionState)) fail();
    };
    peer.onicecandidate=e=>{
      if(current===broadcast && !e.candidate) liveSignal('answer',{sdp:peer.localDescription.sdp});
    };
    await peer.setRemoteDescription(offer);
    if(current!==broadcast) return;
    const audio=current.audio=new AudioContext({sampleRate:16000});
    const destination=current.destination=audio.createMediaStreamDestination();
    await audio.resume();
    if(current!==broadcast) return;
    stream.addTrack(destination.stream.getAudioTracks()[0]);
    for(const track of stream.getTracks()) peer.addTrack(track,stream);
    await peer.setLocalDescription(await peer.createAnswer());
  }catch{
    window.endView();
    liveSignal('failed');
  }
};
function liveFrame(frame,now){
  if(!broadcast) return;
  wake(now);
  const {surface,ctx}=broadcast;
  const width=frame.videoWidth||frame.width,height=frame.videoHeight||frame.height;
  if(surface.width!==width || surface.height!==height){
    surface.width=width;surface.height=height;
  }
  ctx.drawImage(frame,0,0);
}
function liveAudio(pcm,rate){
  const current=broadcast;
  if(!current?.destination || !micOn || document.hidden) return;
  const {audio,destination}=current;
  const sample=audio.createBuffer(1,pcm.length,rate);
  const floats=sample.getChannelData(0);
  for(let i=0;i<pcm.length;i++) floats[i]=pcm[i]/32768;
  const source=audio.createBufferSource();
  source.buffer=sample;
  source.connect(destination);
  if(current.next<audio.currentTime || current.next>audio.currentTime+.45) current.next=audio.currentTime+.06;
  source.start(current.next);
  current.next+=sample.duration;
}
