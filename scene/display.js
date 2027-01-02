const stats=document.createElement('div');
stats.id='stats';
stats.innerHTML=`
<style>
#stats,#stats *{background:transparent;pointer-events:none}
#stats{position:fixed;inset:0 auto 0 0;width:49%;color:#e5f5ff;font:500 clamp(13px,3.25vh,28px)/1.1 system-ui;font-variant-numeric:tabular-nums;transition:opacity .6s}
#stats [hidden]{display:none}
#sky.pending #degrees{font-size:.72em;color:#accece;max-width:18vw;white-space:normal}
#sky.pending #weatherIcon{opacity:.65}
#corner{position:absolute;bottom:3.1vh;left:2.3vw;display:flex;align-items:center;gap:1.8vw}
#clockTime{font-size:1.45em;font-weight:550;letter-spacing:-.035em}
#clockDate{font-size:.72em;color:#adc1ce;margin-top:.34em;letter-spacing:.035em}
#sky{display:flex;align-items:center;gap:.34em;font-size:1.07em}
#clockGroup:not([hidden])+#sky{border-left:1px solid #324951;padding-left:1.6vw}
#weatherIcon{height:1.8em;width:1.8em;overflow:visible;animation:drift 5s ease-in-out infinite}
#weatherIcon svg{width:100%;height:100%;overflow:visible}
#stats.sleepy{opacity:.46}
#stats.sleepy #weatherIcon{animation-play-state:paused}
@keyframes drift{0%,100%{transform:translateY(3%)}50%{transform:translateY(-4%)}}
#displaySettings{overflow:visible}
#displaySettings summary{font-weight:650;color:#83f1d7;padding:.7em 0}
#displaySettings section,#displaySettings small,#displaySettings>button{display:block;margin:.6em 0;width:100%;white-space:normal}
#displaySettings section{display:flex}
#displaySettings button[aria-pressed=true]{background:#15524f;border-color:#67e6c9;color:#cbfff6}
#displaySettings button[aria-pressed=false]{color:#8fa2b4}
#displaySettings input{background:#081521;border:1px solid #345567;border-radius:.6em;color:white;padding:.65em;width:60%;font:inherit;user-select:text}
#cityResults button{display:block;width:100%;white-space:normal;margin:.3em 0}
#weatherStatus{color:#8de0d9}
</style>
<div id="corner"><div id="clockGroup"><div id="clockTime"></div><div id="clockDate"></div></div>
<div id="sky" hidden><div id="weatherIcon"></div><div id="degrees"></div></div></div>`;
document.body.append(stats);
const stat=id=>document.getElementById(id);
const options=panel.querySelectorAll('[data-option]');
let displayPrefs={clock:true,date:true,battery:true,weather:true,reactions:true};
let forecastReading,clockTimeout;
function updateClock(){
  clearTimeout(clockTimeout);
  if(document.hidden) return;
  const now=new Date();
  stat('clockTime').textContent=now.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
  stat('clockDate').textContent=now.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
  if(displayPrefs.clock || displayPrefs.date) clockTimeout=setTimeout(updateClock,60010-Date.now()%60000);
}
document.addEventListener('visibilitychange',updateClock);
updateClock();
function skyIcon(sky,day){
  const sun='<g stroke="#ffcf66" stroke-width="2.6" stroke-linecap="round"><circle cx="24" cy="24" r="10" fill="#ffcf66"/>'+
    Array.from({length:8},(_,i)=>'<path transform="rotate('+i*45+' 24 24)" d="M24 4v4"/>').join('')+'</g>';
  const moon='<path fill="#ffe2a2" d="M33 36A18 18 0 0 1 14 6a18 18 0 1 0 25 26Z"/><path fill="#fff5d0" d="M32 6l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>';
  const cloud='<path fill="#cbdfef" d="M11 32a8 8 0 0 1 0-16 12 12 0 0 1 23-1 9 9 0 1 1 2 17Z"/>';
  const extra={
    Storm:'<path fill="#ffce53" d="M23 24h9l-7 10h5L17 47l4-11h-6Z"/>',
    Rain:'<path stroke="#61c6ff" stroke-width="3" stroke-linecap="round" d="M14 36l-3 6m14-6-3 6m14-6-3 6"/>',
    Fog:'<path stroke="#9dbbcc" stroke-width="2.8" stroke-linecap="round" d="M5 37h33M12 43h30"/>',
    Snow:'<g fill="#a4edff"><circle cx="12" cy="39" r="2.7"/><circle cx="24" cy="43" r="2.7"/><circle cx="36" cy="39" r="2.7"/></g>'
  };
  const body=sky==='Sun'?sun:sky==='Moon'?moon:sky==='Partly'?
    '<g transform="translate(15 -1) scale(.68)">'+(day?sun:moon)+'</g><g transform="translate(0 11) scale(.9)">'+cloud+'</g>':cloud+(extra[sky]||'');
  return '<svg viewBox="0 0 48 48" fill="none">'+body+'</svg>';
}
window.displayWeather=({prefs,place,reading,message,results,warning,weatherState})=>{
  displayPrefs=prefs;
  forecastReading=prefs.weather?reading:null;
  for(const button of options) button.setAttribute('aria-pressed',String(prefs[button.dataset.option]));
  stat('clockGroup').hidden=!prefs.clock && !prefs.date;
  stat('clockTime').hidden=!prefs.clock;
  stat('clockDate').hidden=!prefs.date;
  stat('sky').hidden=!prefs.weather;
  stat('sky').classList.toggle('pending',!forecastReading);
  if(forecastReading){
    stat('weatherIcon').innerHTML=skyIcon(reading.sky,reading.day);
    stat('degrees').textContent=reading.temperature+'°C';
  }else if(prefs.weather){
    stat('weatherIcon').innerHTML=skyIcon('Cloud',true);
    const hints={permission:'Allow location',location:'Check location',offline:'Offline',loading:'Updating…'};
    stat('degrees').textContent=place?(hints[weatherState]||'Updating…'):'Set location';
  }
  updateClock();
  stat('locationLabel').textContent=place||'Choose a city or use device location.';
  stat('weatherStatus').textContent=warning||message||(reading?'Updated '+new Date(reading.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'');
  stat('weatherRefresh').disabled=!place || !prefs.weather;
  stat('cityResults').replaceChildren();
  results.forEach((label,i)=>{
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=()=>{stat('cityName').value='';report('display:city:'+i)};
    stat('cityResults').append(button);
  });
};
for(const button of options) button.onclick=()=>report('display:'+button.dataset.option);
stat('citySearch').onclick=()=>{stat('cityName').blur();report('display:search:'+stat('cityName').value)};
stat('cityName').onkeydown=e=>{if(e.key==='Enter') stat('citySearch').click()};
stat('locateWeather').onclick=()=>report('display:device');
stat('weatherRefresh').onclick=()=>report('display:refresh');
stat('clearWeather').onclick=()=>{stat('cityName').value='';report('display:clear')};

// Weather only affects idle expressions. Never divert gaze from a tracked target.
function weatherPose(pose,now){
  if(!pose || !forecastReading || !displayPrefs.reactions) return pose;
  const t=now%36000;
  if(target.idle && t>5000 && t<6800) pose.weatherLook=lidCycle(t-5000,420,710,670);
  return weatherEyes(pose,forecastReading.mood,t,now);
}
function weatherEyes(pose,mood,t,now){
  const cue=lidCycle(t-7800,450,1400,680);
  switch(mood){
    case 'Sun': pose.smile=Math.min(1,pose.smile+.17);break;
    case 'Rain': pose.smile=Math.min(1,pose.smile+.12);pose.tired=(pose.tired||0)+.1;break;
    case 'Storm': pose.startled=lidCycle(t-8000,130,250,540);break;
    case 'Cold': pose.lean+=.047*cue*Math.sin(now/48);break;
    case 'Hot': pose.tired=Math.min(.87,(pose.tired||0)+.28);pose.lift-=.07;break;
    case 'Fog': pose.lean+=.16*cue*Math.sin(now/370);break;
    case 'Moon': pose.tired=(pose.tired||0)+.095;break;
  }
  if(globalThis.auditionCue && cue && mood){
    pose.weatherKind=mood;
    if(globalThis.auditionCue(mood,null)) pose.weatherCue=mood;
  }
  if(pose.startled) pose.weatherCue='surprise';
  else if(pose.weatherLook) pose.weatherCue='curious';
  else if(cue && mood==='Cold') pose.weatherCue='sigh';
  else if(cue && mood==='Fog') pose.weatherCue='curious';
  return pose;
}
