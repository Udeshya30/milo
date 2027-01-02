import {label} from './tasks.js';

function localTime(date){
  const pad=n=>String(n).padStart(2,'0');
  return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+
    pad(date.getHours())+':'+pad(date.getMinutes())+':'+pad(date.getSeconds());
}
export function question(text,intent,pending,now=new Date()){
  return {text:text.trim(),intent,pending,local:localTime(now),weekday:now.getDay()};
}
function invalid(){throw Error('Invalid assistant response')}
function title(value){
  if(typeof value!=='string'||!value.trim()||value.length>180||/^[\s]*\/|[\x00-\x1f]/.test(value)) invalid();
  return value.trim();
}
function item(raw,now){
  const task={title:title(raw.title),done:false,version:1};
  if(![0,1,7].includes(raw.repeat)) invalid();
  if(raw.when===null && !raw.repeat) return task;
  if(typeof raw.when!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(raw.when)) invalid();
  const date=new Date(raw.when);
  if(localTime(date)!==raw.when||+date<=now) invalid();
  return {...task,due:+date,repeat:raw.repeat};
}
// Treat every model response as untrusted. Never pass raw model actions to the store.
export function applyDecision(store,out,needsTime=false,now=Date.now()){
  switch(out.action){
    case 'hello':return {reply:'Hello',message:'Hi! What can I help with?'};
    case 'list':return {reply:'Checking',message:'Here’s your plan below.'};
    case 'cancel':return {cancel:true,message:'Cancelled.'};
    case 'time':{
      const pending=title(out.title);
      return {reply:'What time',pending,message:'When should I remind you to '+pending+'?'};
    }
    case 'answer':
      if(typeof out.text!=='string'||!out.text.trim()||out.text.length>800) invalid();
      return {reply:'Checking',message:out.text.trim()+'\nNo changes to your plan.'};
    case 'unsupported':return {reply:'Unable',message:'I can add tasks, set reminders and show your plan.'};
    case 'add':
    case 'remind':{
      if(!Array.isArray(out.items)||!out.items.length||out.items.length>20) invalid();
      const items=out.items.map(t=>item(t,now));
      const scheduled=items.every(t=>t.due);
      if(!scheduled && (needsTime||out.action==='remind')) invalid();
      const message='Saved · '+items.map(label).join(' · ');
      try{store.apply({type:'add',items})}
      catch{return {reply:'Unable',message:'Could not save. Check storage and your task list.'}}
      return {reply:scheduled?'Scheduled':'Saved',message};
    }
    default:invalid();
  }
}
