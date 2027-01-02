// Calendar arithmetic follows the tablet's local clock, including DST changes.
const minute=60000, hour=60*minute;
const days=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
export const taskHelp=[
  'Milo · My plan',
  'Send a numbered list, one task per line, or /add Buy milk',
  'Remind me in 20 minutes to stretch',
  'Remind me to call Rahul tomorrow at 6 pm',
  '/remind every Monday at 09:00 Submit report',
  '/tasks · see and update your list',
  '/done 1 3 · /undo 1 · /delete 2',
  '/snooze 2 10m · /tomorrow 2',
  '/checkin 3h · /checkin off',
  'Times follow the tablet. Keep Milo open for delivery.'
].join('\n');

export function emptyPlan(){
  return {items:[],next:1,interval:3,nextCheck:0,seen:[],outbox:[]};
}
export function stamp(ms){
  const d=new Date(ms),pad=v=>String(v).padStart(2,'0');
  return pad(d.getDate())+'/'+pad(d.getMonth()+1)+' '+pad(d.getHours())+':'+pad(d.getMinutes());
}
function duration(input){
  const m=input.match(/^(\d+)\s*(m(?:in(?:ute)?s?)?|h(?:ou)?rs?|h|days?|d)$/i);
  if(!m) return 0;
  const ms=Number(m[1])*({m:minute,h:hour,d:24*hour}[m[2][0].toLowerCase()]);
  return ms<=365*24*hour?ms:0;
}
function fail(message){throw new Error(message)}
function timing(input,now){
  if(/\bevery\b(?! (?:day|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b)|\b(?:weekly|monthly|weekdays)\b/i.test(input))
    fail('Use “every day” or a weekday like “every Monday”.');
  const relative=input.match(/\bin\s+(\d+\s*(?:minutes?|mins?|m|hours?|hrs?|h|days?|d))\b/i);
  if(relative){
    const delta=duration(relative[1]);
    if(!delta) fail('Choose a delay between one minute and one year.');
    return {due:now+delta,title:input.replace(relative[0],'')};
  }
  const date=input.match(/\b(today|tomorrow|daily|every (?:day|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|\d{4}-\d\d-\d\d)\b/i);
  const day=date?.[0].toLowerCase();
  const rest=date?input.replace(date[0],''):input;
  const clock=rest.match(/(?:\bat\s+|^|\s)(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if(!clock || (!clock[2] && !clock[3] && !/at/i.test(clock[0])))
    fail('What time? Try “Remind me at 6 pm to call Rahul” or “/remind in 10m Stretch”.');
  const h=Number(clock[1]),m=Number(clock[2]||0);
  if(m>59 || (clock[3]?h<1||h>12:h>23)) fail('Use a valid time like 18:30 or 6:30 pm.');
  const d=new Date(now);
  d.setHours(clock[3]?h%12+(/pm/i.test(clock[3])?12:0):h,m,0,0);
  let repeat=0;
  if(day==='tomorrow') d.setDate(d.getDate()+1);
  if(day?.includes('-')){
    const [y,mo,dt]=day.split('-').map(Number);
    d.setFullYear(y,mo-1,dt);
    if(d.getMonth()!==mo-1 || d.getDate()!==dt) fail('Check the calendar date.');
  }
  if(day==='daily'||day==='every day') repeat=1;
  else if(day?.startsWith('every ')){
    repeat=7;
    d.setDate(d.getDate()+(days.indexOf(day.slice(6))-d.getDay()+7)%7);
  }
  if(+d<=now && (!day||repeat)) d.setDate(d.getDate()+(repeat||1));
  if(+d<=now) fail('That time has passed. Choose a future time.');
  return {due:+d,repeat,title:rest.replace(clock[0],' ')};
}
function entry(line,now){
  const reminder=/^(?:\/remind|remind me)\b/i.test(line);
  let title=line.replace(/^(?:\/remind|remind me|\/add|add task|add|todo|task)\s*:?\s+/i,'').trim();
  const timed=reminder || /\bat\s+\d|\bin\s+\d+\s*(?:minutes?|mins?|hours?|hrs?|[mh])\b/i.test(title);
  const info=timed?timing(title,now):{};
  if(timed) title=info.title.trim().replace(/^to\s+/i,'').replace(/\s+/g,' ');
  if(timed && /\b(?:today|tomorrow|yesterday|next week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(title))
    fail('Use today, tomorrow, YYYY-MM-DD or every Monday with a time.');
  if(!title || title.length>180 || title.startsWith('/') || /^(?:remind me|add|add task|task|todo)$/i.test(title))
    fail('Include a task of 1–180 characters, e.g. /add Buy milk.');
  return {...info,title,done:false,version:1};
}
export function parseTask(text,now=Date.now(),local=false){
  const s=text.trim();
  if(!s) fail('Enter a task.');
  if(/^\/?(?:tasks|list|today|todos|what[’']?s pending\??)$/i.test(s)) return {type:'list'};
  const normalized=s.replace(/\s+and\s+(?=\d)/ig,' ').replace(/^(?:mark|complete)\s+(?:tasks?\s+)?([\d,\s]+?)\s+(?:as\s+)?done$/i,'done $1');
  let m=normalized.match(/^\/?(done|completed?|undo|delete|tomorrow)\s+(?:tasks?\s+)?([\d,\s]+)$/i);
  if(m){
    const ids=[...new Set(m[2].split(/[,\s]+/).map(Number))];
    return {type:/^complete/i.test(m[1])?'done':m[1].toLowerCase(),ids};
  }
  m=s.match(/^(?:i (?:completed|finished)|done with)\s+(.+?)\.?$/i);
  if(m) return {type:'done',name:m[1]};
  m=s.match(/^\/snooze\s+(\d+)\s+(.+)$/i);
  if(m && duration(m[2])) return {type:'snooze',ids:[+m[1]],delay:duration(m[2])};
  m=s.match(/^\/checkin\s+(off|[1-9]|1\d|2[0-4])h?$/i);
  if(m) return {type:'interval',value:Number(m[1])||0};
  if(s.startsWith('/')&&!/^\/(add|remind)\b/i.test(s)) return null;
  const list=s.replace(/^(?:milo[,!]?\s+)?(?:(?:these are |here are |my |today[’']s |my list of )*(?:my )?(?:tasks?|to-?dos?|list|today)\b[^:\n]*:(?!\d)|\/add\s*\n)\s*/i,'');
  const lines=list.split(/\n+|\s+(?=\d+[.)]\s)/).map(v=>v.trim()).filter(Boolean);
  const header=lines.length>1 && /^(?:milo[,!]?\s+)?(?:these are|my tasks|tasks for|to-?do list|today's tasks)/i.test(lines[0]);
  if(header) lines.shift();
  if(!lines.length) fail('Send /add followed by a task.');
  if(!local && list===s && !header && lines.length===1 && !/^(?:\/add|\/remind|add|task|todo|remind me)\b/i.test(s) && !/^[-•*]\s|^\d+[.)]\s/.test(lines[0])) return null;
  if(lines.length>25) fail('Send up to 25 tasks at once.');
  return {type:'add',items:lines.map(v=>entry(v.replace(/^(?:[-•*]|\d+[.)])\s+/,'').trim(),now))};
}
export function label(item){
  return item.title+(item.due?' · '+stamp(item.due):'')+
    (item.repeat===1?' · daily':item.repeat===7?' · weekly':'');
}
export function openTasks(plan){
  return plan.items.filter(t=>!t.done).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)||a.id-b.id);
}
function nextCheck(p,now){
  p.nextCheck=p.interval && openTasks(p).length?now+p.interval*hour:0;
}
function occurrence(t,now){
  const next=new Date(t.anchor||t.due);
  const advance=()=>next.setDate(next.getDate()+t.repeat);
  advance();
  while(+next<=now) advance();
  return +next;
}
export function ready(t,now){
  return !t.done && t.due<=now && (!t.notified || t.again<=now);
}
export function change(p,action,now){
  const {type}=action;
  let ids=action.ids||[];
  if(action.name){
    const matches=p.items.filter(t=>!t.done && t.title.toLowerCase()===action.name.toLowerCase());
    if(matches.length!==1) fail('Task not found uniquely. Send /tasks and use the number.');
    ids=[matches[0].id];
  }
  if(type==='list') return '';
  if(type==='interval'){
    p.interval=action.value;
    nextCheck(p,now);
    return p.interval?'Check-ins every '+p.interval+'h':'Check-ins off';
  }
  if(type==='later'){
    if(!p.interval) fail('Check-ins are off.');
    p.nextCheck=now+hour;
    return 'I’ll check back in an hour.';
  }
  if(type==='add'){
    if(p.items.length+action.items.length>300) fail('List full. Delete finished tasks first.');
    for(const item of action.items) p.items.push({...item,id:p.next++,created:now});
    if(!p.nextCheck || p.nextCheck<=now) nextCheck(p,now);
    return 'Added '+action.items.length;
  }
  if(type==='delete' && ids.length>1) fail('Delete one task at a time.');
  const tasks=ids.map(id=>p.items.find(t=>t.id===id));
  if(!tasks.length || tasks.some(t=>!t)) fail('Task not found. Send /tasks for the latest list.');
  if(action.version && action.version!==tasks[0].version) fail('Already updated. Send /tasks for the latest list.');
  for(const t of tasks){
    if(type==='done' && t.done) continue;
    if(type==='delete') p.items.splice(p.items.indexOf(t),1);
    else if(type==='done' && t.repeat){
      t.anchor=t.due=occurrence(t,now);
      t.notified=false;
    }else if(type==='done'||type==='undo'){
      t.done=type==='done';
      if(!t.done) t.notified=false;
    }else if(type==='snooze'||type==='tomorrow'){
      if(t.repeat) t.anchor=t.anchor||t.due;
      const d=new Date(now);
      d.setDate(d.getDate()+1);
      d.setHours(9,0,0,0);
      t.due=type==='tomorrow'?+d:now+action.delay;
      t.done=t.notified=false;
    }else fail('Unknown task action.');
    t.version++;
  }
  p.outbox=p.outbox.filter(e=>!ids.includes(e.id));
  if(!openTasks(p).length || !p.nextCheck) nextCheck(p,now);
  return 'Updated '+ids.map(id=>'#'+id).join(', ');
}
export function checkDue(p,now){
  const pending=openTasks(p);
  const due=pending.filter(t=>ready(t,now));
  const h=new Date(now).getHours();
  const today=new Date(now);today.setHours(23,59,59,999);
  const relevant=pending.filter(t=>!t.due||t.due<=+today);
  const follow=!due.length && p.nextCheck && p.nextCheck<=now && h>=8 && h<22 && relevant.length;
  if(!due.length && !follow) return [];
  for(const t of due){
    if(t.repeat){
      if(t.notified){
        t.version++;
        t.anchor=t.due=t.again;
        p.outbox=p.outbox.filter(e=>e.id!==t.id);
      }
      // One catch-up notification, even when several occurrences were missed.
      const next=occurrence(t,now);
      if(!t.anchor || t.due===t.anchor){
        const latest=new Date(next);
        latest.setDate(latest.getDate()-t.repeat);
        t.due=+latest;
      }
      t.again=next;
    }
    t.notified=true;
  }
  nextCheck(p,now);
  return follow?[{check:true}]:due.map(t=>({id:t.id}));
}
