// Runs in a local worker. Accept only mono PCM. No recordings or transcription.
function listen(){
  const config=new Module.Config();
  config.push_back(['-kws_threshold','1e-10']);
  config.push_back(['-kws_delay','6']);
  const engine=new Module.Recognizer(config);
  config.delete();
  const words=new Module.VectorWords();
  words.push_back(['MILO','M AY L OW']);
  const ids=new Module.Integers();
  function check(result){
    if(result!==Module.ReturnType.SUCCESS) throw Error('Keyword recognizer failed');
  }
  check(engine.addWords(words));
  check(engine.addKeyword(ids,'MILO'));
  ids.delete();words.delete();
  const block=new Module.AudioBuffer();
  for(let i=0;i<1600;i++) block.push_back(0);
  let index=0,frames=0;
  check(engine.start());
  function reset(){
    engine.stop();
    check(engine.start());
    frames=index=0;
  }
  self.onmessage=({data})=>{
    if(data==='reset') return reset();
    const samples=new Int16Array(data);
    for(let i=0;i<samples.length;i++){
      block.set(index++,samples[i]);
      if(index<1600) continue;
      index=0;
      check(engine.process(block));
      if(engine.getHyp().includes('MILO')){
        postMessage('wake');
        reset();
      }else if(++frames>=600) reset();
    }
  };
  postMessage('ready');
}
