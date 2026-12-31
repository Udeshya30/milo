import {tabletViewerAvailable,openTabletView} from './TabletLive';
import Constants from 'expo-constants';

// The Expo host serves only the viewer and the WebRTC handshake on the LAN.
const host=Constants.expoConfig?.hostUri?.split(':')[0];
const localHost=!!host && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)[0-9.]+$/.test(host);
if(__DEV__) console.info('[Milo] live LAN host '+(localHost?'available':'missing'));
export function openLive(inject,notify,display){
  if(tabletViewerAvailable) return openTabletView(inject,notify,display);
  if(!localHost){
    notify('Live requires an Expo host on a private Wi-Fi network.');
    return null;
  }
  const address=host+':8791';
  const socket=new WebSocket('ws://'+address+'/connect');
  let closed=false,joined=false,ready=false;
  let timer=setTimeout(()=>close('Live server unavailable. Check npm run live on the Expo computer.'),8000);
  function close(reason){
    if(closed) return;
    closed=true;
    clearTimeout(timer);
    inject('window.endView()');
    display('');
    socket.close();
    if(reason) notify(reason);
  }
  display('Link pending');
  socket.onopen=()=>{if(!closed)socket.send('{"type":"host"}')};
  socket.onmessage=e=>{
    if(closed) return;
    try{
      const msg=JSON.parse(e.data);
      if(msg.type==='ready' && !ready && /^[a-f0-9]{48}$/.test(msg.id)){
        ready=true;
        clearTimeout(timer);
        timer=setTimeout(()=>close(),120000);
        notify('Milo live · one viewer · same trusted Wi-Fi only. Open in Chrome or Safari within 2 minutes. Keep this link private.\nhttp://'+address+'/#'+msg.id);
      }else if(msg.type==='joined' && ready && !joined){
        joined=true;
        display('Live connecting');
        clearTimeout(timer);
        timer=setTimeout(()=>close(),600000);
      }else if(joined && msg.type==='offer' && typeof msg.sdp==='string'){
        inject('window.startView('+JSON.stringify({type:'offer',sdp:msg.sdp})+')');
      }
    }catch{close('Live connection failed.')}
  };
  socket.onerror=()=>close('Live server unavailable. Check Wi-Fi and npm run live.');
  socket.onclose=()=>close(ready?null:'Could not reach the live server.');
  return {close,get closed(){return closed},signal(raw){
    if(closed || !joined) return;
    const msg=JSON.parse(raw);
    if(msg.type==='answer' && socket.readyState===1) socket.send(raw);
    if(msg.type==='connected') display('LIVE');
    if(msg.type==='failed') close('Live connection failed. Try the same Wi-Fi in Chrome or Safari.');
  }};
}
