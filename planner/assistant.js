import {parseTask,label} from './tasks.js';

const numbers='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
function normalize(text){
  return text.trim().replace(/[.!?]+$/,'')
    .replace(/^(?:(?:hey|hi|hello)\s+)?milo\b[,!:. ]*/i,'')
    .replace(/^(?:can you |could you |i want you to |please )+/i,'')
    .replace(/([ap])\s*\.\s*m\.?/ig,'$1m')
    .replace(/\b(by|at|in)\s+([a-z]+)\b/ig,(all,prep,word)=>{
      const n=numbers.indexOf(word.toLowerCase());
      return n<0?all:prep+' '+n;
    })
    .replace(/\bby\s+(?=\d)/ig,'at ')
    .replace(/\b(?:at )?noon\b/ig,'at 12 pm')
    .replace(/\b(?:at )?midnight\b/ig,'at 12 am');
}
const clock=/\b(?:at\s+\d|\d{1,2}(?::\d\d|\s*[ap]m\b)|in\s+\d+\s*(?:m|h|d))/i;
const listPrefix=/^(?:(?:make|create|start|write)(?: me)? (?:a |my )?)?(?:to[ -]?do list|task list|tasks for today)(?: for me)?\b[\s,:.-]*/i;
const reminderPrefix=/^(?:remind me|set (?:a )?reminder(?: for me)?|\/remind)\b[\s,:]*/i;

function followUpTime(text){
  const bare=text.replace(/^(?:at |by )/i,'');
  const when=/^(in |today |tomorrow )/i.test(bare)?bare:normalize('at '+bare);
  return /^(?:(?:today|tomorrow) )?(?:at )?\d{1,2}(?::\d{2})?(?: *[ap]m)?(?: today| tomorrow)?$|^in \d+ *(?:minutes?|mins?|m|hours?|hrs?|h|days?|d)$/i.test(when)?when:null;
}
function makeList(text,now){
  let body=text.replace(listPrefix,'').replace(/^i (?:need|have|want) to /i,'');
  const suffix=body.match(/\s+((?:(?:today|tomorrow) )?at \d{1,2}(?::\d\d)?(?:\s*[ap]m)?(?: today| tomorrow)?)$/i);
  const shared=suffix && !clock.test(body.slice(0,suffix.index))?suffix[0]:'';
  if(shared) body=body.slice(0,suffix.index);
  const lines=body.split(/\s*(?:[,;\n]|\band then\b|\bthen\b|\band\b)\s*/i).filter(Boolean);
  if(!lines.length) throw Error('What should I add?');
  return parseTask(lines.map(line=>line+shared).join('\n'),now,true);
}

// Only the two creation intents can write. Never execute arbitrary commands
// or turn an unrecognized question into an item.
export function interpret(input,now=Date.now(),intent='ask',pending=''){
  const text=normalize(input);
  if(/^(cancel|never mind|stop)$/i.test(text)) return {reply:'Checking',message:'Cancelled.',cancel:true};
  if(/^(hi|hello|hey)( milo)?[.!]?$/i.test(input.trim()) || /^milo$/i.test(input.trim()))
    return {reply:'Hello',message:'Hi! What can I help with?'};
  if(/^(?:show |read |check )?(?:my )?(tasks|list|to[ -]?dos|to[ -]?do list|reminders|what[’']?s pending)$/i.test(text))
    return {reply:'Checking',message:'Here’s your plan.'};
  const list=listPrefix.test(text);
  const reminder=reminderPrefix.test(text);
  const add=/^(?:add|create a task|make a task)\b/i.test(text);
  let action;
  if(list || (intent==='tasks'&&!reminder)){
    action=makeList(text,now);
  }else if(reminder || intent==='reminder' || (pending && !add)){
    let body=text.replace(reminderPrefix,'').replace(/^(?:to|for)\s+/i,'');
    if(pending && !reminder && !add){
      const when=followUpTime(text);
      if(!when) return {reply:'What time',message:'Try “at 6 pm” or “in 20 minutes”.',pending};
      body=pending+' '+when;
    }
    if(!body) throw Error('What should I remind you about?');
    if(!clock.test(body)) return {reply:'What time',message:'When should I remind you to '+body+'?',pending:body};
    action=parseTask('Remind me '+body,now,true);
  }else if(add){
    action=parseTask(text.replace(/^(?:create|make) a task(?: to)? /i,'add ').replace(/ to my (?:task |to[ -]?do )?list$/i,''),now,true);
  }else return {reply:'Unable',message:'Try “Add buy milk” or “Remind me to call Rahul at 6 pm”.'};
  if(action?.type!=='add'||!action.items.length) throw Error('Please say the task again.');
  return {action,reply:action.items.every(t=>t.due)?'Scheduled':'Saved',
    message:'Saved · '+action.items.map(label).join(' · ')};
}

export function askPlanner(store,text,intent,pending,now=Date.now()){
  let result;
  try{result=interpret(text,now,intent,pending)}
  catch(e){return {reply:'Retry',message:e.message,pending}}
  if(result.action){
    try{store.apply(result.action)}
    catch{return {reply:'Unable',message:'Could not save. Check available space and your task list.'}}
  }
  return result;
}
