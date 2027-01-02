// Keep wake detection independent of adaptation to the previous command.
function listen(){
  const config=new Module.Config();
  // Keep the short-command decoder at its original frame rate. Tune the two
  // name spotters independently without adding more concurrent decoders.
  function wakeConfig(rate){
    const settings=new Module.Config();
    settings.push_back(['-kws_threshold','1e-18']);
    settings.push_back(['-kws_delay','6']);
    settings.push_back(['-frate',String(rate)]);
    return settings;
  }
  const primaryConfig=wakeConfig(87),alternateConfig=wakeConfig(85);
  const spotter=new Module.Recognizer(primaryConfig);
  let engine=spotter;
  const words=new Module.VectorWords();
  const pronunciations={
    listen:'L IH S AH N',tasks:'T AE S K S',task:'T AE S K',add:'AE D',make:'M EY K',list:'L IH S T',do:'D UW',
    remind:'R IY M AY N D',reminder:'R IY M AY N D ER',set:'S EH T',show:'SH OW',my:'M AY',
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
  let direct=false,wakeId=primary,second=null,secondRunning=false;
  function stop(){
    check(engine.stop());
    if(secondRunning){check(second.stop());secondRunning=false}
  }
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
    if(!command) check(engine.switchSearch(direct?primary:wakeId));
    // Use both pronunciations only during hands-free sessions. Release the
    // extra decoder before loading a manual command grammar on smaller devices.
    if(direct && !command){
      if(!second){
        second=new Module.Recognizer(alternateConfig);
        check(second.addWords(words));
        check(second.addKeyword(ids,'MEELO'));
        check(second.switchSearch(ids.get(0)));
      }
      check(second.start());
      secondRunning=true;
    }
    check(engine.start());
    frames=index=quiet=heard=energy=0;
  }
  start(false);
  self.onmessage=({data})=>{
    if(typeof data==='string'){
      stop();
      if(data==='armed') direct=true;
      if(data==='legacy') direct=false;
      if(second && (!direct || data==='listen')){second.delete();second=null}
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
      if(secondRunning) check(second.process(block));
      frames++;
      if(frames%10===1) postMessage('processing');
      if(listening){
        const guess=engine.getHyp().trim().toLowerCase();
        if(guess && guess!==partial){
          partial=guess;
          postMessage({partial});
        }
        if(rms>95){heard++;quiet=0}else quiet++;
        if(frames>=45 || (heard>=2 && quiet>=7) || (frames>=14 && heard<2)){
          stop();
          const phrase=engine.getHyp().trim().toLowerCase();
          postMessage({phrase,action:heard>=2?actions.get(phrase):undefined});
          start(false);
        }
      }else if(/MILO|MEELO/.test(engine.getHyp()) || (secondRunning && /MEELO/.test(second.getHyp()))){
        stop();
        // The keyword spotter matches the name anywhere, including after Hi or Hello.
        // With dictation armed, skip the short-command grammar entirely.
        start(!direct);
        postMessage('wake');
      }else if(frames>=600){
        stop();
        start(false);
      }
    }
  };
  postMessage('ready');
}
