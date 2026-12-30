const id=location.hash.slice(1);
history.replaceState(null,'',location.pathname);
const video=document.querySelector('video'),join=document.querySelector('#join');
const sound=document.querySelector('#sound'),leave=document.querySelector('#leave');
const state=document.querySelector('#state'),detail=document.querySelector('#detail');
let socket,peer,timer,ended=false;
function end(message){
  if(ended) return;
  ended=true;
  clearTimeout(timer);
  socket?.close();
  peer?.close();
  video.srcObject=null;
  join.hidden=leave.hidden=sound.hidden=true;
  state.textContent='View ended';
  detail.textContent=message+' Send /live in Telegram for a fresh link.';
}
if(!/^[a-f0-9]{48}$/.test(id)) end('Missing or invalid link.');
join.onclick=()=>{
  join.hidden=true;
  leave.hidden=false;
  state.textContent='Connecting…';
  detail.textContent='Waiting for Milo’s camera.';
  timer=setTimeout(()=>end('Connection timed out. Check Wi-Fi and try Chrome or Safari.'),25000);
  socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/connect');
  socket.onopen=()=>socket.send(JSON.stringify({type:'join',id}));
  socket.onclose=()=>end('The link expired, was used, or Milo disconnected.');
  socket.onmessage=async e=>{
    try{
      const data=JSON.parse(e.data);
      if(data.type==='joined'){
        peer=new RTCPeerConnection({iceServers:[]});
        const stream=new MediaStream();
        video.srcObject=stream;
        peer.ontrack=e=>stream.addTrack(e.track);
        peer.onconnectionstatechange=()=>{
          if(peer.connectionState==='failed') end('Cannot reach the tablet.');
        };
        peer.addTransceiver('video',{direction:'recvonly'});
        peer.addTransceiver('audio',{direction:'recvonly'});
        peer.onicecandidate=event=>{
          if(!event.candidate && !ended) socket.send(JSON.stringify(peer.localDescription));
        };
        await peer.setLocalDescription(await peer.createOffer());
      }else if(data.type==='answer') await peer.setRemoteDescription(data);
    }catch{end('This browser could not connect. Try Chrome or Safari.')}
  };
};
video.onplaying=()=>{
  clearTimeout(timer);
  state.textContent='Live · 10 min maximum';
  sound.hidden=false;
  detail.textContent='Sound is available when Milo’s microphone is on.';
};
sound.onclick=async()=>{
  video.muted=!video.muted;
  await video.play();
};
video.onvolumechange=()=>sound.textContent=video.muted?'Enable sound':'Mute';
leave.onclick=()=>end('You ended the session.');
window.addEventListener('pagehide',()=>end('Page closed.'));
