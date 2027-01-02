// Collect only an explicitly started command. Keep PCM in memory and bound it
// by audio duration, even when the tablet delivers irregular buffer sizes.
export function utterance(ambient=0,onProgress){
  let rate=0,total=0,voiced=0,quiet=0,peak=0,level=0,last=-1;
  let floor=Math.max(8,ambient);
  const chunks=[];
  function collect(pcm,hz){
    if(!pcm.length) return;
    if(rate && rate!==hz) throw Error('Microphone changed. Try again.');
    rate=hz;
    let energy=0,sum=0;
    for(const x of pcm){energy+=x*x;sum+=x;peak=Math.max(peak,Math.abs(x))}
    const rms=Math.sqrt(Math.max(0,energy/pcm.length-(sum/pcm.length)**2));
    // Adapt to the room and the actual frame duration. A fixed cutoff missed
    // soft speech on tablets and treated a steady fan as uninterrupted speech.
    const duration=pcm.length/rate;
    level=Math.max(rms,level*Math.exp(-duration/1.4));
    const speech=rms>Math.max(16,floor*1.8,level*.09);
    if(speech){voiced+=pcm.length;quiet=0}
    else quiet+=pcm.length;
    if(!speech) floor+=(rms-floor)*(1-Math.exp(-duration/(rms<floor ? .12 : .65)));
    total+=pcm.length;
    chunks.push(pcm.slice());
    const started=voiced>=rate*.15;
    const tick=Math.floor(total/rate*4);
    if(tick!==last){last=tick;onProgress?.(total/rate,started)}
    if(!started && total>=rate*6) throw Error('No speech heard above room noise. Try closer or tap Send now.');
    if(started && (quiet>=rate*1.35 || total>=rate*20)) return finish();
  }
  function finish(){
    if(!rate || total<rate*.25) throw Error('Recording too short. Say a full sentence before sending.');
    if(peak<8) throw Error('The microphone returned silence. Check Android microphone access.');
    const wav=new Uint8Array(44+total*2);
    const v=new DataView(wav.buffer);
    function tag(offset,s){for(let i=0;i<s.length;i++) wav[offset+i]=s.charCodeAt(i)}
    tag(0,'RIFF');v.setUint32(4,wav.length-8,true);tag(8,'WAVEfmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
    v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);
    v.setUint16(32,2,true);v.setUint16(34,16,true);
    tag(36,'data');v.setUint32(40,total*2,true);
    let offset=44;
    for(const chunk of chunks){wav.set(new Uint8Array(chunk.buffer),offset);offset+=chunk.byteLength}
    // Lift quieter recordings without clipping or amplifying silence unboundedly.
    if(peak<8000){
      const samples=new Int16Array(wav.buffer,44);
      const gain=Math.min(16,12000/peak);
      for(let i=0;i<samples.length;i++) samples[i]=Math.round(samples[i]*gain);
    }
    return wav;
  }
  collect.finish=finish;
  return collect;
}

export async function transcribe(key,wav,signal){
  // React Native accepts a binary request body. Avoid a temporary audio file.
  const boundary='milo-'+Date.now().toString(36);
  const encoder=new TextEncoder();
  const head=encoder.encode('--'+boundary+'\r\nContent-Disposition: form-data; name="model"\r\n\r\ngpt-transcribe\r\n--'+boundary+
    '\r\nContent-Disposition: form-data; name="file"; filename="request.wav"\r\nContent-Type: audio/wav\r\n\r\n');
  const tail=encoder.encode('\r\n--'+boundary+'--\r\n');
  const body=new Uint8Array(head.length+wav.length+tail.length);
  body.set(head);body.set(wav,head.length);body.set(tail,head.length+wav.length);
  let response;
  try{
    response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',signal,body,
      headers:{Authorization:'Bearer '+key,'Content-Type':'multipart/form-data; boundary='+boundary}});
  }catch{throw Error('Transcription interrupted. Check your connection and retry.')}
  if(!response.ok){
    const detail=({400:'Check the audio format.',401:'Check your OpenAI key.',403:'Check transcription permissions.',
      404:'Check access to gpt-transcribe.',429:'Check OpenAI API quota or retry later.'})[response.status];
    throw Error('Transcription failed (HTTP '+response.status+'). '+(detail||'Try again.'));
  }
  const text=(await response.json()).text?.trim();
  if(!text) throw Error('No words detected. Tap Speak and try again.');
  return text;
}
