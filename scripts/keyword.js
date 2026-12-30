// Keep wake detection independent of adaptation to the previous command.
function listen(){
  const config=new Module.Config();
  config.push_back(['-kws_threshold','1e-17']);
  config.push_back(['-kws_delay','6']);
  const spotter=new Module.Recognizer(config);
  let engine=spotter;
  const words=new Module.VectorWords();
  const pronunciations={
    milo:'M AY L OW',meelo:'M IY L OW',play:'P L EY',music:'M Y UW Z IH K',some:'S AH M',a:'AH',
    song:'S AO NG',resume:'R IH Z UW M',continue:'K AH N T IH N Y UW',
    gaana:'G AA N AA',chalao:'CH AH L AA AW',stop:'S T AA P',pause:'P AO Z',
    bas:'B AH S',karo:'K AH R OW',next:'N EH K S T',skip:'S K IH P',
    change:'CH EY N JH',the:'DH AH',agla:'AH G L AA',previous:'P R IY V IY AH S',
    go:'G OW',back:'B AE K',volume:'V AA L Y UW M',up:'AH P',down:'D AW N',
    louder:'L AW D ER',softer:'S AO F T ER',increase:'IH N K R IY S',
    decrease:'D IH K R IY S',wink:'W IH NG K',at:'AE T',me:'M IY',
    smile:'S M AY L',thank:'TH AE NG K',you:'Y UW',hello:'HH AH L OW',
    look:'L UH K',left:'L EH F T',right:'R AY T',to:'T UW',sleep:'S L IY P',
    good:'G UH D',night:'N AY T',cancel:'K AE N S AH L',never:'N EH V ER',mind:'M AY N D'
  };
  for(const [word,phones] of Object.entries(pronunciations)) words.push_back([word.toUpperCase(),phones]);
  const ids=new Module.Integers();
  function check(result){
    if(result!==Module.ReturnType.SUCCESS) throw Error('Speech engine failed');
  }
  check(engine.addWords(words));
  check(engine.addKeyword(ids,'MILO'));
  const primary=ids.get(0);
  check(engine.addKeyword(ids,'MEELO'));
  const alternate=ids.get(0);
  let wakeId=primary;
  const transitions=new Module.VectorTransitions();
  let states=2;
  const actions=new Map();
  for(const [action,phrases] of Object.entries(commands)){
    for(const phrase of phrases){
      actions.set(phrase,action);
      let from=0;
      const tokens=phrase.split(' ');
      tokens.forEach((token,i)=>{
        const to=i===tokens.length-1?1:states++;
        transitions.push_back({from,to,word:token.toUpperCase(),logp:0});
        from=to;
      });
    }
  }
  function commandDecoder(){
    const decoder=new Module.Recognizer(config);
    check(decoder.addWords(words));
    check(decoder.addGrammar(ids,{start:0,end:1,numStates:states,transitions}));
    return decoder;
  }
  const block=new Module.AudioBuffer();
  for(let i=0;i<1600;i++) block.push_back(0);
  let index=0,frames=0,listening=false,quiet=0,heard=0,energy=0;
  let partial="";
  function start(command){
    partial="";
    listening=command;
    if(engine!==spotter) engine.delete();
    engine=command?commandDecoder():spotter;
    if(!command) check(engine.switchSearch(wakeId));
    check(engine.start());
    frames=index=quiet=heard=energy=0;
  }
  start(false);
  self.onmessage=({data})=>{
    if(typeof data==='string'){
      check(engine.stop());
      if(data==='my') wakeId=primary;
      if(data==='mee') wakeId=alternate;
      return start(data==='listen');
    }
    const samples=new Int16Array(data);
    for(const sample of samples){
      block.set(index++,sample);
      energy+=sample*sample;
      if(index<1600) continue;
      const rms=Math.sqrt(energy/1600);
      energy=index=0;
      check(engine.process(block));
      frames++;
      if(frames%10===1) postMessage('processing');
      if(listening){
        const guess=engine.getHyp().trim().toLowerCase();
        if(guess && guess!==partial){
          partial=guess;
          postMessage({partial});
        }
        if(rms>95){heard++;quiet=0}else quiet++;
        if(frames>=45 || (heard>=2 && quiet>=7)){
          check(engine.stop());
          const phrase=engine.getHyp().trim().toLowerCase();
          postMessage({phrase,action:heard>=2?actions.get(phrase):undefined});
          start(false);
        }
      }else if(/MILO|MEELO/.test(engine.getHyp())){
        check(engine.stop());
        start(true);
        postMessage('wake');
      }else if(frames>=600){
        check(engine.stop());
        start(false);
      }
    }
  };
  postMessage('ready');
}
