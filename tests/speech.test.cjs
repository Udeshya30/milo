const test=require('node:test');
const assert=require('node:assert/strict');
const {utterance,transcribe}=require('../planner/speech.js');
const speech=Int16Array.from({length:1600},(_,i)=>i%2?900:-900);
const quiet=new Int16Array(1600);
test('command capture ignores silence and a single short noise',()=>{
  const collect=utterance();
  collect(speech,16000);
  assert.throws(()=>{for(let i=0;i<60;i++)collect(quiet,16000)},/No speech/);
});
test('command capture preserves short pauses and writes mono PCM WAV',()=>{
  const collect=utterance();
  for(const chunk of [speech,speech,quiet,quiet,speech]) assert.equal(collect(chunk,16000),undefined);
  for(let i=0;i<13;i++) assert.equal(collect(quiet,16000),undefined);
  const wav=Buffer.from(collect(quiet,16000));
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.readUInt32LE(24),16000);
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt32LE(40),19*3200);
  assert.equal(wav.readInt16LE(44),-12000);
});
test('continuous audio ends at 20 seconds',()=>{
  const collect=utterance();
  for(let i=0;i<199;i++) assert.equal(collect(speech,16000),undefined);
  assert.equal(collect(speech,16000).length,44+640000);
});
test('transcription sends one multipart clip and rejects empty transcripts',async t=>{
  const signal=new AbortController().signal;
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');
    assert.equal(options.signal,signal);
    const form=await new Response(options.body,{headers:options.headers}).formData();
    assert.equal(form.get('model'),'gpt-transcribe');
    assert.equal(form.get('file').name,'request.wav');
    return {ok:true,json:async()=>({text:'   '})};
  });
  await assert.rejects(transcribe('test',new Uint8Array(20),signal),/No words/);
});
test('soft speech above a quiet room is detected and amplified',()=>{
  const levels=[];
  const collect=utterance(10,(seconds,heard)=>levels.push(heard));
  for(let i=0;i<5;i++) collect(speech.map(x=>x/30),16000);
  let wav;
  for(let i=0;i<14;i++) wav=collect(quiet,16000);
  assert.ok(levels.includes(true));
  assert.equal(new DataView(wav.buffer).getInt16(44,true),-480);
});
test('Send now accepts low speech and avoids sending digital silence',()=>{
  const collect=utterance(100);
  for(let i=0;i<4;i++) collect(speech.map(x=>x/15),16000);
  assert.equal(collect.finish().length,44+4*3200);
  const empty=utterance();
  for(let i=0;i<4;i++) empty(quiet,16000);
  assert.throws(()=>empty.finish(),/silence/);
});
test('a pause with steady background noise ends recording',()=>{
  const collect=utterance(200);
  for(let i=0;i<6;i++)collect(speech,16000);
  let wav;
  for(let i=0;i<14;i++) wav=collect(speech.map(x=>x/4),16000);
  assert.ok(wav);
});
test('hands-free speech keeps exact shortcuts separate from free-form tasks',()=>{
  const {spokenCommand}=require('../planner/wake.js');
  const commands=require('../scripts/commands.json');
  assert.equal(spokenCommand('Hi Milo, next song!',commands).action,'next');
  assert.equal(spokenCommand('Hello Millo, wink.',commands).action,'wink');
  assert.equal(spokenCommand('Remind me to play music tomorrow',commands),null);
});
