// Quick close, a brief fully shut pose, then a softer reopening.
function lidCycle(elapsed,closing,hold,opening){
  const ease=t=>t*t*(3-2*t);
  if(elapsed<=0 || elapsed>=closing+hold+opening) return 0;
  if(elapsed<closing) return ease(elapsed/closing);
  if(elapsed<closing+hold) return 1;
  return 1-ease((elapsed-closing-hold)/opening);
}

function paintEyes(c,w,h,x,y,{happy,sad,surprise,grumpy},blink,time,pose){
  if(pose) happy=Math.max(happy,pose.smile*.78);
  const hush=pose?.inward||0;
  x*=1-hush;
  y=y*(1-hush)+.22*hush;
  grumpy*=1-hush;
  sad*=1-hush;
  surprise*=1-hush;
  c.fillStyle='#000';
  c.fillRect(0,0,w,h);
  const r=Math.min(w*.166,h*.31);
  const breathing=Math.sin(time*.002);
  function oval(x,y,a,b,color){
    c.beginPath();c.ellipse(x,y,a,b,0,0,2*Math.PI);
    c.fillStyle=color;c.fill();
  }
  for(const side of [-1,1]){
    c.save();
    c.translate(w/2+side*r*1.44,h/2+r*(.018*breathing+.06*y-.055*happy-(pose?.lift||0)));
    c.scale(r,r*(1+.013*breathing+.09*surprise-.09*happy));
    c.rotate(side*(sad*.29-grumpy*.27));
    const lid=pose?Math.max(pose.close,pose.side===side?pose.wink:0):blink;
    // Slide the lids across the iris without changing pupil proportions.
    const wink=pose?.side===side && pose.wink>0;
    const edge=wink ? .24 : -.04;
    const mid=wink?-.20:.16;
    if(lid>.65){
      // Both lids meet on the same arc. Leave a visible lash on black.
      c.save();
      c.globalAlpha=Math.min(1,(lid-.65)/.32);
      c.strokeStyle='#ecfbff';
      c.lineWidth=wink ? .104 : .075;
      c.lineCap='round';
      c.beginPath();
      c.moveTo(-.86,edge);
      c.quadraticCurveTo(0,2*mid-edge,.86,edge);
      c.stroke();
      c.restore();
    }
    if(lid>=.999){
      c.restore();
      continue;
    }
    if(lid>0){
      const gap=1.22*(1-lid);
      // Narrow the opening first at the corners, preserving a rounded lid.
      const cornerGap=gap*(1-Math.min(1,1.8*lid));
      const centerGap=2*gap-cornerGap;
      const end=mid+(edge-mid)/(.86*.86);
      const bend=2*mid-end;
      c.beginPath();
      c.moveTo(-1,end*lid-cornerGap);
      c.quadraticCurveTo(0,bend*lid-centerGap,1,end*lid-cornerGap);
      c.lineTo(1,end*lid+cornerGap);
      c.quadraticCurveTo(0,bend*lid+centerGap,-1,end*lid+cornerGap);
      c.closePath();
      c.clip();
    }
    const shell=c.createRadialGradient(-.12,-.21,.48,0,0,1.09);
    shell.addColorStop(0,'#fffef7');
    shell.addColorStop(.78,'#f1fbff');
    shell.addColorStop(1,'#b6dee9');
    c.beginPath(); c.ellipse(0,0,1,1.045,0,0,Math.PI*2); c.clip();
    c.beginPath();
    const top=-1.14+.61*grumpy+.42*sad;
    const bottom=1.14-.49*happy;
    c.moveTo(-1.2,top); c.quadraticCurveTo(0,top+.37*sad,1.2,top);
    c.lineTo(1.2,bottom);c.quadraticCurveTo(0,bottom-1.05*happy,-1.2,bottom);c.closePath();
    c.clip();c.fillStyle=shell;c.fillRect(-1.2,-1.2,2.4,2.4);
    c.translate(.36*x-side*(.045+.17*hush),.32*y-.08*happy+.12*sad);
    const size=.78+.05*sad-.15*surprise+.025*Math.sin(time*.003);
    c.scale(size,size);
    const iris=c.createLinearGradient(0,-1,0,1);
    ['#091326','#134362','#1faab8','#66f7de'].forEach((color,i)=>iris.addColorStop(i/3,color));
    oval(0,0,1,1,'#081626');
    oval(0,0,.95,.95,iris);
    const pupil=c.createLinearGradient(0,-.8,0,.8);
    pupil.addColorStop(0,'#101c32');pupil.addColorStop(.6,'#030916');pupil.addColorStop(1,'#082338');
    oval(0,-.045,.79,.815,pupil);
    oval(-.31,-.43,.224,.224,'#fff');
    oval(.17,-.61,.084,.084,'#e5ffff');
    oval(.42,.39,.103,.103,'#9cf6ff');
    if(sad>.01) oval(-.08,.57,.36,.09,'rgba(168,234,255,'+sad*.75+')');
    c.restore();
  }
}
