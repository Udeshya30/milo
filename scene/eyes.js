// Quick close, a brief fully shut pose, then a softer reopening.
function lidCycle(elapsed,closing,hold,opening){
  const ease=t=>t*t*(3-2*t);
  if(elapsed<=0 || elapsed>=closing+hold+opening) return 0;
  if(elapsed<closing) return ease(elapsed/closing);
  if(elapsed<closing+hold) return 1;
  return 1-ease((elapsed-closing-hold)/opening);
}

function paintEyes(c,w,h,x,y,{happy,sad,surprise},blink,time,pose){
  if(pose) happy=Math.max(happy,pose.smile*.78);
  if(pose?.lookWeight){
    x+=(pose.lookX-x)*pose.lookWeight;
    y+=((pose.lookY||0)-y)*pose.lookWeight;
  }
  if(pose?.up) y+=(-1-y)*pose.up;
  if(pose?.weatherLook){
    x+=(-.83-x)*pose.weatherLook;
    y+=(.92-y)*pose.weatherLook;
  }
  if(pose?.startled) surprise=Math.max(surprise,pose.startled);
  const joy=pose?.joy||0;
  const bolt=pose?.bolt||0;
  if(joy){
    sad*=1-joy;surprise*=1-joy;
    happy=happy*(1-joy)+pose.smile*joy;
    x*=1-joy;y*=1-joy;
  }
  let grumpy=pose?.annoyed||0;
  if(grumpy){
    const a=grumpy;
    happy*=1-a;sad*=1-a;surprise*=1-a;
    x=x*(1-a)+(pose.glare||0);y+=(.24-y)*a;
  }
  // Evening relaxes the entire oval so the upper contour stays curved.
  // Keep the lower edge anchored as the eyes soften.
  const relax=pose?.roundLids ? .32*pose.tired : 0;
  const tired=pose?.roundLids ? 0 : pose?.tired||0;
  if(pose?.pout){
    const a=pose.pout;
    happy*=1-a;grumpy*=1-a;surprise*=1-a;sad+=(1-sad)*a;
    x*=1-a;y+=(.29-y)*a;
  }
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
    const tilt=side*(pose?.curious||0);
    c.translate(w/2+r*(side*1.44+(pose?.lean||0)),h/2+r*(relax+.11*tilt+.018*breathing+.06*y-.055*happy-(pose?.lift||0)));
    c.scale(r,r*(1-relax+.013*breathing+.09*surprise-.09*happy+(pose?.stretch||0)));
    if(tilt) c.scale(1-.075*tilt,1-.075*tilt);
    c.rotate(side*(sad*.29-grumpy*.27+.1*(pose?.dream||0)));
    const lid=pose?Math.max(pose.close,pose.side===side?pose.wink:0):blink;
    // Slide the lids across the iris without changing pupil proportions.
    const wink=joy>0 || (pose?.side===side && pose.wink>0);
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
    const top=-1.14+.61*grumpy+.42*sad+.89*tired;
    const bottom=1.14-.49*happy;
    c.moveTo(-1.2,top); c.quadraticCurveTo(0,top+.37*sad+.18*tired,1.2,top);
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
    if(pose?.spiral){
      c.save();
      c.rotate(side*pose.spin);
      c.globalAlpha=pose.spiral;
      c.lineWidth=.075;c.lineCap='round';c.strokeStyle='#9ffff2';
      c.beginPath();
      for(let j=0;j<=90;j++){
        const angle=j*.16,radius=.035+j*.0075;
        c.lineTo(radius*Math.cos(angle),radius*Math.sin(angle));
      }
      c.stroke();c.restore();
    }
    if(pose?.heart){c.save();c.globalAlpha=1-pose.heart}
    oval(-.31,-.43,.224,.224,'#fff');
    oval(.17,-.61,.084,.084,'#e5ffff');
    oval(.42,.39,.103,.103,'#9cf6ff');
    if(pose?.heart){
      c.restore();
      c.save();
      c.globalAlpha=pose.heart;
      const size=pose.heart*(.99+.045*Math.cos(pose.hearts/130));
      c.translate(0,-.015);c.scale(size,size);
      heartPath(c);
      const pink=c.createLinearGradient(0,-.8,0,.8);
      pink.addColorStop(0,'#ff82b9');
      pink.addColorStop(.48,'#ff286b');
      pink.addColorStop(1,'#e60042');
      c.fillStyle=pink;c.fill();
      c.lineWidth=.045;c.lineJoin='round';c.strokeStyle='#fff2f7';c.stroke();
      oval(-.43,-.52,.115,.075,'#fff');
      c.restore();
    }
    if(pose?.star){
      c.save();
      c.globalAlpha=pose.star;
      c.translate(0,-.055);
      c.rotate(side*(1-pose.star)*.65);
      c.beginPath();
      for(let i=0;i<10;i++){
        const angle=i*Math.PI/5-Math.PI/2;
        const length=(i%2 ? .29 : .61)*pose.star;
        c.lineTo(length*Math.cos(angle),length*Math.sin(angle));
      }
      c.closePath();c.lineJoin='round';c.lineWidth=.045;
      c.fillStyle='#ffdb58';c.strokeStyle='#fff6c3';c.fill();c.stroke();
      c.restore();
    }
    if(bolt){
      c.save();
      c.globalAlpha=bolt;
      c.scale(.65+.35*bolt,.65+.35*bolt);
      c.beginPath();
      c.moveTo(.19,-.61);c.lineTo(-.32,.03);c.lineTo(-.04,.03);
      c.lineTo(-.18,.46);c.lineTo(.34,-.19);c.lineTo(.06,-.19);c.closePath();
      c.fillStyle='#ffdb60';c.strokeStyle='#fff6bc';c.lineWidth=.04;c.lineJoin='round';
      c.fill();c.stroke();c.restore();
    }
    if(sad>.01) oval(-.08,.57,.36,.09,'rgba(168,234,255,'+sad*.75+')');
    c.restore();
  }
  if(pose?.sweat>0 && pose.sweat<1){
    const t=pose.sweat;
    c.save();
    c.translate(w/2+r*(2.43+pose.lean+.07*Math.sin(Math.PI*t)),h/2-r*(1.04-.75*t+pose.lift));
    const size=r*.18*lidCycle(t,.17,.55,.28);
    c.scale(size,size);
    c.rotate(.21);
    c.beginPath();c.moveTo(0,-1.2);
    c.bezierCurveTo(-.2,-.61,-.75,-.05,-.75,.34);
    c.bezierCurveTo(-.75,1.35,.75,1.35,.75,.34);
    c.bezierCurveTo(.75,-.05,.2,-.61,0,-1.2);
    c.fillStyle='#48ccff';c.fill();
    c.lineWidth=.075;c.strokeStyle='#b6f7ff';c.stroke();
    oval(-.32,.18,.15,.24,'#fff');
    c.restore();
  }
  if(pose?.bubbles!==undefined){
    for(let j=0;j<3;j++){
      const t=(pose.bubbles-j*630)/2330;
      if(t<=0 || t>=1) continue;
      const size=r*(.065+.115*t);
      c.save();
      c.globalAlpha=.8*Math.sin(Math.PI*t);
      c.translate(w/2-r*(1.65+.55*t+.1*Math.sin(7*t)),h/2-r*(.12+1.02*t));
      oval(0,0,size,size,'#103445');
      c.lineWidth=.012*r;c.strokeStyle='#6fdacc';c.stroke();
      oval(-size*.32,-size*.36,size*.23,size*.23,'#f4ffff');
      c.restore();
    }
  }
  if(pose?.sneeze>0 && pose.sneeze<1){
    const t=pose.sneeze;
    c.save();c.globalAlpha=Math.sin(Math.PI*t);
    for(const side of [-1,1]) for(let j=0;j<3;j++){
      const angle=.3+j*.42;
      const d=.85+.62*t;
      oval(w/2+side*r*(1.44+d*Math.cos(angle)),h/2+r*(.07+d*Math.sin(angle)),
        .043*r,.043*r,j===1?'#f3ffff':'#64e1eb');
    }
    c.restore();
  }
  if(pose?.angerMark) drawAngerMark(c,w,h,r,pose);
  if(pose?.blush) drawAffection(c,w,h,r,pose);
  if(pose?.twinkle!==undefined) drawChargeStars(c,w,h,r,pose.twinkle);
}

// Four rounded creases make the cartoon anger symbol above the right eye.
function drawAngerMark(c,w,h,r,pose){
  const size=r*.26*pose.angerMark*pose.pulse;
  c.save();
  c.translate(w/2+r*(2.04+pose.lean),h/2-r*(1.14+pose.lift));
  c.rotate(-.18+pose.lean*.42);
  c.scale(size,size);
  c.globalAlpha=pose.angerMark;
  c.lineCap='round';
  c.lineWidth=.22;
  c.strokeStyle='#ff5567';
  c.beginPath();
  for(let i=0;i<4;i++){
    c.moveTo(.18,.98);
    c.bezierCurveTo(.18,.41,.41,.18,.98,.18);
    c.rotate(Math.PI/2);
  }
  c.stroke();
  c.restore();
}

function drawChargeStars(c,w,h,r,time){
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const t=(time-290-i*420-(side===1?90:0))/1050;
      if(t<=0 || t>=1) continue;
      const size=r*Math.sin(Math.PI*t)*(i===1?.105:.165);
      c.save();
      c.translate(w/2+side*r*(2.39+.33*t-.28*(i%2)),h/2-r*(.32+.68*t+.32*(i%2)));
      c.rotate(side*(t-.5)*.8);
      c.scale(size,size);
      c.fillStyle=i===1?'#ffdc67':'#81ffe6';
      c.beginPath();c.moveTo(0,-1);
      for(let j=0;j<4;j++){
        c.quadraticCurveTo(.09,-.09,1,0);
        c.rotate(Math.PI/2);
      }
      c.fill();c.restore();
    }
  }
}

function drawAffection(c,w,h,r,pose){
  for(const side of [-1,1]){
    c.save();
    c.translate(w/2+r*(side*1.68+pose.lean),h/2+r*(.52-pose.lift));
    c.globalAlpha=pose.blush*.78;
    c.strokeStyle='#ff8d9c';c.lineWidth=.047*r;c.lineCap='round';
    c.beginPath();
    for(const x of [-.13,0,.13]){
      c.moveTo(r*(x-.035),r*.06);c.lineTo(r*(x+.035),-r*.06);
    }
    c.stroke();c.restore();
    if(pose.hearts===undefined) continue;
    for(let i=0;i<2;i++){
      const age=pose.hearts-i*560-(side===1?220:0);
      if(age<0) continue;
      const t=(age%1400)/1400;
      const size=r*(i ? .115 : .165)*Math.sin(Math.PI*t);
      c.save();
      c.translate(w/2+r*side*(1.74+.51*t+.09*Math.sin(t*7)),h/2-r*(.24+t*1.12));
      c.rotate(side*(.18+.15*Math.sin(t*6)));
      c.scale(size,size);c.globalAlpha=pose.blush;
      c.fillStyle=i?'#ffb7c5':'#ff6589';
      heartPath(c);
      c.fill();c.restore();
    }
  }
}

function heartPath(c){
  c.beginPath();c.moveTo(0,.8);
  c.bezierCurveTo(-.25,.56,-.88,.16,-.88,-.33);
  c.bezierCurveTo(-.88,-.88,-.26,-1,0,-.47);
  c.bezierCurveTo(.26,-1,.88,-.88,.88,-.33);
  c.bezierCurveTo(.88,.16,.25,.56,0,.8);
  c.closePath();
}
