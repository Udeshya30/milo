// Local wall time selects a mood. Animation progress uses the monotonic frame clock.
function periodAt(hour){
  if(hour<6 || hour>=22) return 'Night';
  if(hour<12) return 'Morning';
  return hour<18?'Afternoon':'Evening';
}

function daytimePose(period,t,blink){
  const pulse=(start,length)=>Math.sin(Math.PI*Math.max(0,Math.min(1,(t-start)/length)))**2;
  if(period==='Morning'){
    const stretch=lidCycle(t-140,580,460,840);
    const brighten=pulse(1310,1660);
    return {close:Math.max(blink,stretch),lift:.19*stretch+.08*brighten,
      stretch:.12*stretch,smile:.65*brighten+.11*(1+Math.sin(t/980))};
  }
  if(period==='Afternoon'){
    const side=Math.floor(t/14300)%2?-1:1;
    t=t%14300;
    const hop=pulse(350,520)+.72*pulse(905,480);
    const grin=pulse(110,2060);
    return {close:blink,lift:.19*hop,lean:side*.095*grin,smile:.18+.72*grin,
      side,wink:lidCycle(t-805,125,195,240)};
  }
  if(period==='Evening'){
    const sway=Math.sin(t/1080);
    return {close:blink,lift:.043*Math.sin(t/740),lean:.085*sway,
      smile:.32+.16*sway,tired:.21+.055*sway,roundLids:true};
  }
  const slowBreath=Math.sin(t/940);
  t=t%19200;
  const nod=pulse(570,2650);
  return {close:Math.max(blink,lidCycle(t-990,610,275,800)),
    tired:.47+.09*slowBreath,lift:-.07-.14*nod,smile:0};
}

let localPeriod,checkClockAt=0,periodStart=0,displayPeriod;
function updateDaytime(now){
  // No background timer. Standby keeps its still frame until the next wake.
  if(now>=checkClockAt || !localPeriod){
    const next=periodAt(new Date().getHours());
    if(next!==localPeriod){
      localPeriod=next;
      periodStart=undefined;
      document.getElementById('localPeriod').textContent=next;
    }
    checkClockAt=now+10000;
  }
  const display=reaction?.previewPeriod || localPeriod;
  stats.classList.toggle('sleepy',rest.asleep || display==='Night');
  if(displayPeriod!==display){
    displayPeriod=display;
    canvas.style.opacity=display==='Night'?'.62':display==='Evening'?'.9':'1';
  }
}
document.addEventListener('visibilitychange',()=>{checkClockAt=0});
function daytimeIdle(now,blink){
  if(!panel.hidden || touching || down || now<manualUntil || target.mood!=='neutral' ||
     listening || now-searchStart<3400) return;
  periodStart??=now;
  const pose=daytimePose(localPeriod,now-periodStart,blink);
  pose.period=localPeriod;
  if(!blinks){pose.close=0;pose.wink=0}
  return pose;
}
