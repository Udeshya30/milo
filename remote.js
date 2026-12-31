import {telegram} from './telegram';
import {ownerCommand} from './monitor';

// A new tablet authorization starts at the end of the queue. Never replay a
// camera command sent while remote control was off or during a long outage.
export function pollOwner(account,handle,health){
  let closed=false,offset=-1,timer,current;
  const since=Math.floor(Date.now()/1000);
  async function poll(){
    let delay=150;
    try{
      current=new AbortController();
      const request=new FormData();
      request.append('offset',String(offset));
      request.append('timeout',offset===-1?'0':'12');
      request.append('allowed_updates','["message"]');
      const updates=await telegram(account.token,'getUpdates',request,current);
      if(closed) return;
      const starting=offset===-1;
      if(starting) offset=0;
      health('Connected');
      for(const update of updates){
        if(closed) return;
        if(update.update_id<offset) continue;
        offset=update.update_id+1;
        if(starting) continue;
        const command=ownerCommand(update,account.chat.id,since,Math.floor(Date.now()/1000));
        if(!command) continue;
        const answer=handle(command);
        const reply=new FormData();
        reply.append('chat_id',String(account.chat.id));
        reply.append('text',answer);
        telegram(account.token,'sendMessage',reply).catch(()=>{if(!closed)health('Reply failed')});
      }
    }catch{
      if(!closed) health('Reconnecting');
      delay=5000;
    }
    if(!closed) timer=setTimeout(poll,delay);
  }
  poll();
  return ()=>{closed=true;clearTimeout(timer);current?.abort()};
}
