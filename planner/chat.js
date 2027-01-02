import {label,openTasks,parseTask,taskHelp} from './tasks.js';

export function chatAction(text,now){
  if(text.startsWith('plan:')){
    const [,kind,id,version]=text.split(':');
    if(kind==='page') return {type:'list',page:Number(id)||0};
    if(kind==='later') return {type:'later'};
    if(!['done','undo','snooze','tomorrow'].includes(kind)) return null;
    return {type:kind,ids:[+id],version:+version,delay:600000};
  }
  if(/^\/(help|info)$|^(help|info)$/i.test(text)) return {type:'help'};
  return parseTask(text,now);
}
const button=(text,data)=>({text,callback_data:'plan:'+data});
const action=(t,kind,text)=>button(text,kind+':'+t.id+':'+t.version);
export function card(p,heading='',page=0,event=null){
  const pending=openTasks(p);
  const items=pending.concat(p.items.filter(t=>t.done).reverse());
  const rows=[];
  const lines=[];
  if(event?.id){
    const t=pending.find(t=>t.id===event.id);
    if(!t) return;
    lines.push('🔔 Reminder · #'+t.id,label(t));
    rows.push([action(t,'done','✓ Done'),action(t,'snooze','+10 min'),action(t,'tomorrow','Tomorrow 9 AM')]);
  }else{
    if(event?.check){
      if(!pending.length || !p.interval) return;
      heading='How’s it going? Tap a task you finished.';
    }
    if(heading) lines.push(heading);
    lines.push('Milo · '+pending.length+' pending · '+(items.length-pending.length)+' done');
    if(!items.length) lines.push('Send /add followed by a task.');
    const start=Math.max(0,Math.min(page,Math.floor((items.length-1)/6)))*6;
    for(const t of items.slice(start,start+6)){
      lines.push((t.done?'✓ ':'○ ')+'#'+t.id+' '+label(t));
      rows.push([action(t,t.done?'undo':'done',t.done?'Undo #'+t.id:'✓ Done #'+t.id),
        ...(!t.done?[action(t,'snooze','+10 min'),action(t,'tomorrow','Tomorrow')]:[])]);
    }
    const nav=[];
    if(start) nav.push(button('‹ Back','page:'+(start/6-1)));
    if(start+6<items.length) nav.push(button('Next ›','page:'+(start/6+1)));
    if(nav.length) rows.push(nav);
    if(event?.check) rows.push([button('Ask in 1 hour','later')]);
  }
  return {text:lines.join('\n'),...(rows.length?{reply_markup:JSON.stringify({inline_keyboard:rows})}:{})};
}
export function taskReply(plan,action,heading,cameraHelp){
  if(action.type==='help') return {text:[taskHelp,cameraHelp].filter(Boolean).join('\n\n')};
  return card(plan,heading,action.page);
}
