import {requireOptionalNativeModule} from 'expo';
import viewer from './generated/viewer';

const server=requireOptionalNativeModule('MiloViewer');
let generation=0;
export const tabletViewerAvailable=!!server;

export function openTabletView(inject,notify,display){
  const id=Date.now()+'-'+(++generation);
  let closed=false,joined=false,heartbeat;
  let timer=setTimeout(()=>close('Could not start the viewer.'),10000);
  const failure=()=>close('Live connection failed. Check the tablet Wi-Fi and try again.');
  const subscription=server.addListener('viewerEvent',msg=>{
    if(closed || msg.session!==id) return;
    if(msg.type==='closed') return close();
    if(msg.type==='joined'){
      joined=true;
      display('Live connecting');
      clearTimeout(timer);
      timer=setTimeout(()=>close(),600000);
      heartbeat=setInterval(()=>server.heartbeat(id).catch(failure),10000);
    }
    if(msg.type==='offer' && joined){
      inject('window.startView('+JSON.stringify({type:'offer',sdp:msg.sdp})+')');
    }
  });
  function close(reason){
    if(closed) return;
    closed=true;
    clearInterval(heartbeat);
    clearTimeout(timer);
    subscription.remove();
    server.stopViewer(id).catch(()=>{});
    inject('window.endView()');
    display('');
    if(reason) notify(reason);
  }
  display('Link pending');
  server.startViewer(id,viewer.html,viewer.js).then(link=>{
    if(closed) return;
    clearTimeout(timer);
    timer=setTimeout(()=>close(),120000);
    notify('Milo live · one viewer · same trusted Wi-Fi only. Open in Chrome or Safari within 2 minutes. Keep this link private.\n'+link);
  }).catch(failure);
  return {close,get closed(){return closed},signal(raw){
    if(closed || !joined) return;
    const msg=JSON.parse(raw);
    if(msg.type==='answer') server.answer(id,msg.sdp).catch(failure);
    if(msg.type==='connected') display('LIVE');
    if(msg.type==='failed') failure();
  }};
}
