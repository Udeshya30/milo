// Measure short changes in energy as well as sustained sounds. Subtract the
// DC offset so even a microphone with a biased signal can still detect quiet.
export function createSoundDetector(onLevel){
  let floor=0,primed=false,recentPeak=0,strongSeconds=0;
  return function detect(pcm,rate){
    if(pcm.length<2) return false;
    const size=Math.max(2,Math.round(rate*.01));
    let energy=0,peak=0;
    for(let i=0;i<pcm.length;i+=size){
      const end=Math.min(pcm.length,i+size);
      let sum=0,squares=0;
      for(let j=i;j<end;j++){
        sum+=pcm[j];
        squares+=pcm[j]*pcm[j];
      }
      const n=end-i;
      const power=Math.max(0,squares-sum*sum/n);
      energy+=power;
      peak=Math.max(peak,Math.sqrt(power/n));
    }
    const rms=Math.sqrt(energy/pcm.length);
    // During playback only a transient well above the recent speaker level
    // should interrupt Milo. Decay in sample time, independent of buffer size.
    const standout=primed && peak>Math.max(270,recentPeak*2.25);
    recentPeak=Math.max(peak,recentPeak*Math.exp(-pcm.length/(rate*2)));
    // Keep faint sounds available to the local name detector, but require a
    // sustained rise or an unmistakably loud peak before waking the eyes.
    const duration=pcm.length/rate;
    const strong=primed && rms>Math.max(155,1.65*floor);
    strongSeconds=strong?Math.min(.3,strongSeconds+duration):Math.max(0,strongSeconds-duration*2);
    const confirmed=primed && ((strong && strongSeconds>=.12) || peak>Math.max(450,4*floor));
    onLevel?.(rms,standout,confirmed);
    if(!primed){
      floor=rms;
      primed=true;
      return false;
    }
    const audible=rms>Math.max(65,2.15*floor) || peak>Math.max(135,3.4*floor);
    const speed=rms<floor ? .22 : audible ? .035 : .09;
    floor+=(rms-floor)*speed;
    return audible;
  };
}
