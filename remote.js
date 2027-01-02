import {telegram} from './telegram';
import {ownerCommand} from './monitor';

// Tasks may catch up after a restart. Never replay camera commands from that backlog.
export function pollOwner(account,handle,health,assistant){
  const tasks=!!account.tasksSince && !!assistant;
  let closed=false,offset=tasks?0:-1,timer,current;
  const since=Math.floor(Date.now()/1000);
  async function poll(){
    let delay=150;
    try{
      current=new AbortController();
      const request=new FormData();
      request.append('offset',String(offset));
      request.append('timeout',offset===-1?'0':'12');
      request.append('allowed_updates',tasks?'["message","callback_query"]':'["message"]');
      const updates=await telegram(account.token,'getUpdates',request,current);
      if(closed) return;
      const starting=offset===-1;
      if(starting) offset=0;
      health('Connected');
      for(const update of updates){
        if(closed) return;
        if(update.update_id<offset) continue;
        const q=update.callback_query;
        const m=q?q.message:update.message;
        const sender=q?q.from:m?.from;
        const id=account.chat.id;
        let answer;
        if(tasks && m?.chat?.type==='private' && m.chat.id===id && sender?.id===id &&
          !sender.is_bot && !m.forward_origin && !m.via_bot && Number.isInteger(m.date) &&
          m.date>=account.tasksSince && m.date<=Date.now()/1000+30 &&
          (q?/^plan:(?:(?:done|undo|tomorrow|snooze):\d+:\d+|page:\d+|later)$/.test(q.data):typeof m.text==='string')){
          if(q){
            const ack=new FormData();
            ack.append('callback_query_id',q.id);
            telegram(account.token,'answerCallbackQuery',ack).catch(()=>{});
          }
          answer=assistant(q?q.data:m.text.trim(),update.update_id,q?Date.now():m.date*1000);
        }
        if(!answer && !starting && !q){
          const command=ownerCommand(update,id,since,Math.floor(Date.now()/1000));
          if(command) answer=handle(command,m.date);
        }
        offset=update.update_id+1;
        if(!answer || answer===true) continue;
        const reply=new FormData();
        reply.append('chat_id',String(id));
        for(const [key,value] of Object.entries(typeof answer==='string'?{text:answer}:answer)) reply.append(key,value);
        telegram(account.token,'sendMessage',reply).catch(()=>{if(!closed)health('Reply failed')});
      }
    }catch{
      if(closed) return;
      health('Reconnecting');
      delay=5000;
    }
    if(!closed) timer=setTimeout(poll,delay);
  }
  poll();
  return ()=>{closed=true;clearTimeout(timer);current?.abort()};
}
