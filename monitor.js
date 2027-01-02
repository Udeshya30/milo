// All times follow the tablet's clock. End times are exclusive.
export const defaults={duration:5,filter:'motion',media:'photo',cooldown:30,schedule:null};
export const help=[
  'Milo · Telegram controls',
  '',
  'Motion alerts',
  '/active — start photo + video alerts (or type active)',
  '/off — stop alerts, timers and live viewing (or type off)',
  '/duration 15 — save clip length: 5, 10, 15, 20, 25 or 30 seconds',
  '/status — show settings and tablet time',
  '',
  'View now',
  '/photo — request a snapshot',
  '/video — request a silent clip at the saved length',
  '/video 10 — request one 10-second clip',
  '/live — get a single-use camera and sound link on the same Wi-Fi. Enable live access on the tablet first.',
  '/stoplive — end viewing without changing alerts',
  '',
  'Schedule and filters',
  '/arm or /on — use the saved alert settings',
  '/arm 30m or /on 2h — monitor for a set time, up to 24 hours',
  '/schedule 22:00 07:00 — repeat daily in tablet time',
  '/schedule off or /disarm — stop monitoring and clear the schedule',
  '/cooldown 30 — minimum seconds between alerts (10–3600)',
  '/mode motion — any movement',
  '/mode person — movement near a person',
  '/mode unknown — possible unfamiliar faces after local enrollment',
  '/media photo — photos only',
  '/media both — photos and silent clips',
  '',
  '/help or /info — show this guide',
  'Manual arming replaces schedules. Remote commands remain available after /off. Stop camera access on the tablet to revoke it. Task sync is separate.'
].join('\n');
export function within(schedule,date){
  if(!schedule) return false;
  const [start,end]=schedule.map(t=>Number(t.slice(0,2))*60+Number(t.slice(3)));
  const now=date.getHours()*60+date.getMinutes();
  return start<end?now>=start && now<end:now>=start || now<end;
}
export function ownerCommand(update,id,since,now){
  const m=update.message;
  if(!m || m.chat?.type!=='private' || m.chat.id!==id || m.from?.id!==id ||
    m.from.is_bot || m.forward_origin || m.via_bot || !Number.isInteger(m.date) ||
    m.date<since || m.date<now-60 || m.date>now+30 || typeof m.text!=='string') return;
  const text=m.text.trim().toLowerCase();
  if(text==='active' || text==='off') return '/'+text;
  if(text==='info' || text==='help') return '/help';
  if(text.startsWith('/')) return text;
}
export function parseCommand(text){
  const [cmd,arg,end,...extra]=text.split(/\s+/);
  if(extra.length || (end && cmd!=='/schedule')) return;
  if(cmd==='/info' && !arg) return {type:'help'};
  if(cmd==='/active' && !arg) return {type:'active'};
  if(!arg && ['/status','/help','/live','/stoplive','/photo','/disarm','/off'].includes(cmd))
    return {type:cmd==='/off'?'disarm':cmd.slice(1)};
  if(cmd==='/arm'||cmd==='/on'){
    if(!arg) return {type:'arm',minutes:0};
    if(!/^[1-9]\d{0,3}[mh]$/.test(arg)) return;
    const minutes=parseInt(arg,10)*(arg.endsWith('h')?60:1);
    if(minutes<=1440) return {type:'arm',minutes};
  }
  if(cmd==='/schedule'){
    if(arg==='off' && !end) return {type:'disarm'};
    if(arg!==end && [arg,end].every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v)))
      return {type:'schedule',schedule:[arg,end]};
  }
  if(cmd==='/video' && !arg) return {type:'video'};
  if(['/duration','/video'].includes(cmd) && ['5','10','15','20','25','30'].includes(arg))
    return {type:cmd.slice(1),duration:Number(arg)};
  if(cmd==='/cooldown' && /^\d{2,4}$/.test(arg) && +arg>=10 && +arg<=3600)
    return {type:'cooldown',cooldown:+arg};
  if(cmd==='/mode' && ['motion','person','unknown'].includes(arg)) return {type:'filter',filter:arg};
  if(cmd==='/media' && ['both','photo'].includes(arg)) return {type:'media',media:arg};
}
