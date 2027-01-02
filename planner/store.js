import {change,checkDue,emptyPlan,openTasks,parseTask,ready} from './tasks.js';
import {card,chatAction,taskReply} from './chat.js';

const key='milo.plan.v1';
// Each command and its Telegram receipt commit together before the UI or chat is updated.
export function createPlanner(storage,render,react){
  let plan=JSON.parse(storage.getItemSync(key))||emptyPlan();
  let sending=null,retry=0;
  render(plan);
  function commit(next){
    storage.setItemSync(key,JSON.stringify(next));
    plan=next;
    render(plan);
  }
  function copy(){return JSON.parse(JSON.stringify(plan))}
  function apply(action,receipt){
    const next=copy();
    const heading=change(next,action,Date.now());
    if(receipt) next.seen=[receipt,...next.seen.slice(0,149)];
    if(!next.interval || !openTasks(next).length || action.type==='later')
      next.outbox=next.outbox.filter(e=>!e.check);
    commit(next);
    if(action.type==='done') react(openTasks(next).length?'Hello':'Hand heart');
    return heading;
  }
  function command(text,update,at,account,cameraHelp){
    const receipt=account.chat.id+':'+account.tasksSince+':'+update;
    if(plan.seen.includes(receipt)) return true;
    if(/^(active|off)$/i.test(text)) return null;
    let action;
    try{action=chatAction(text,at)}catch(e){return e.message}
    if(!action) return text.startsWith('/') && !/^\/(done|snooze|checkin|delete|undo|tomorrow)\b/i.test(text)?
      null:'Try /tasks, /add Buy milk or /help.';
    if(action.type==='help'||action.type==='list') return taskReply(plan,action,'',cameraHelp);
    let heading;
    try{heading=apply(action,receipt)}catch(e){
      if(/^(Delete one|Task not found|Already updated|List full|Check-ins are off)/.test(e.message)) return e.message;
      throw e;
    }
    return taskReply(plan,action,heading);
  }
  function tick(account,deliver,alert){
    const now=Date.now();
    const recipient=account?.tasksSince?account.chat.id+':'+account.tasksSince:null;
    const pending=plan.items.some(t=>ready(t,now));
    const quiet=new Date(now).getHours()<8 || new Date(now).getHours()>=22;
    if(pending || (!quiet && plan.nextCheck && plan.nextCheck<=now) || plan.outbox.some(e=>e.recipient!==recipient)){
      const next=copy();
      const events=checkDue(next,now);
      next.outbox=next.outbox.filter(e=>e.recipient===recipient);
      if(events.length || next.outbox.length!==plan.outbox.length){
        if(recipient) for(const event of events){
          if(event.check && next.outbox.some(e=>e.check)) continue;
          next.outbox.push({...event,recipient,at:now});
        }
        commit(next);
        if(events.length) alert(events[0]);
      }
    }
    if(!recipient || sending || now<retry || !plan.outbox.length) return;
    const event=plan.outbox.find(e=>!e.check||!quiet);
    if(!event) return;
    const body=card(plan,'',0,event);
    const controller=new AbortController();
    sending=controller;
    Promise.resolve(body && deliver(body,controller)).then(()=>{
      if(controller.signal.aborted) return;
      const next=copy();
      next.outbox=next.outbox.filter(e=>e.recipient!==event.recipient||e.at!==event.at||e.id!==event.id);
      commit(next);
      retry=0;
    }).catch(()=>{retry=Date.now()+30000}).finally(()=>{sending=null});
  }
  return {command,tick,apply,add(text){
    const a=parseTask(text,Date.now(),true);
    if(a?.type!=='add') throw Error('Enter a task or reminder.');
    return apply(a);
  },stop(){sending?.abort()}};
}
