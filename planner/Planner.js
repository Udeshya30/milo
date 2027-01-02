import React,{useEffect,useRef,useState} from 'react';
import {Alert,Animated,AppState,Modal,Pressable,ScrollView,Text,TextInput,View,StyleSheet} from 'react-native';
import {Storage} from 'expo-sqlite/kv-store';
import {telegram} from '../telegram';
import {label,openTasks} from './tasks';
import {isRunningInExpoGo,requireOptionalNativeModule} from 'expo';
import * as SecureStore from 'expo-secure-store';
import {AssistantError,openAI,provider} from './direct';
import {getRandomBytes} from 'expo-crypto';
import {sendRequest,pairing} from './link';
import {question,applyDecision} from './model';
import commands from '../scripts/commands.json';
import {spokenCommand} from './wake';
import {transcribe} from './speech';
import {askPlanner} from './assistant';
import {createPlanner} from './store';

// Expo Go test credentials never overwrite the saved device configuration.
// Some Android Expo Go clients report "bare" through expo-constants.
const expoPreview=__DEV__ && (isRunningInExpoGo() || !requireOptionalNativeModule('MiloViewer'));
const expoKey=__DEV__ && expoPreview
  ? process.env.EXPO_PUBLIC_MILO_OPENAI_KEY?.trim() : '';
const pairingKey='milo.assistant.v1';
const mint='#75f4d5';
function Chip({children,press,selected,danger}){
  return <Pressable accessibilityRole="button" onPress={press} style={({pressed})=>[s.chip,
    selected&&{backgroundColor:mint},pressed&&{opacity:.55}]}>
    <Text style={{fontWeight:'600',color:selected?'#082826':danger?'#ffa69c':mint}}>{children}</Text>
  </Pressable>;
}
function ToolButton({label,press,hold,active,children}){
  const [scale]=useState(()=>new Animated.Value(1));
  function resize(toValue){
    Animated.spring(scale,{toValue,useNativeDriver:true,stiffness:390,damping:25,mass:.65}).start();
  }
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    onPress={press} onLongPress={hold} onPressIn={()=>resize(.9)} onPressOut={()=>resize(1)}>
    <Animated.View style={[s.badge,active && s.micActive,{transform:[{scale}]}]}>
      {children}
    </Animated.View>
  </Pressable>;
}
export default function Planner({control,active,web,account,hidden,diagnostics,connection,assistant,capture,finishCapture,dictate,cancelDictation}){
  const [plan,render]=useState(null),[visible,show]=useState(false);
  const [input,edit]=useState(''),[error,report]=useState(''),[notice,announce]=useState(null);
  const [remove,confirm]=useState(null);
  const timer=useRef();
  const [answer,setAnswer]=useState(''),[recording,setRecording]=useState(false);
  const pendingTime=useRef(''),request=useRef(0),busy=useRef(false);
  const [savedCode,setCode]=useState(null),[setup,setSetup]=useState(false),[draft,setDraft]=useState('');
  const code=expoKey||savedCode;
  const status=expoKey?'OpenAI · Expo env':code===null?'Loading…':provider(code);
  const cloudVoice=!!capture && !dictate && provider(code)==='OpenAI' &&
    expoPreview;
  const [voiceKey,setVoiceKey]=useState(null);
  const enabled=cloudVoice && voiceKey===code;
  const [capturing,setCapturing]=useState(false);
  const network=useRef(null);
  const [voiceNotice,notifyVoice]=useState('');
  const noticeTimer=useRef(null);
  const armed=!!(dictate||enabled) && !setup && !!plan && (!hidden || diagnostics);
  function syncWake(){
    web.current?.injectJavaScript('window.armVoice?.('+armed+');true;');
  }
  useEffect(()=>{syncWake()},[armed]);
  useEffect(()=>()=>clearTimeout(noticeTimer.current),[]);
  function thinking(value){
    web.current?.injectJavaScript('window.thinking?.('+value+');true;');
  }
  function feedback(message){
    clearTimeout(noticeTimer.current);
    notifyVoice(message);
    if(message) noticeTimer.current=setTimeout(()=>notifyVoice(''),5500);
  }
  const previewActive=useRef(false);
  function trace(update){
    if(!diagnostics || !active.current) return;
    web.current?.injectJavaScript('window.voiceTrace?.('+JSON.stringify(update)+');true;');
  }
  useEffect(()=>{
    previewActive.current=diagnostics;
    if(!diagnostics) return;
    return ()=>{
      previewActive.current=false;
      cancelSpeech();
    };
  },[diagnostics]);
  useEffect(()=>{
    if(diagnostics) trace({mode:status+' · '+(dictate?'Android speech':enabled?'Voice on':
      cloudVoice?'Enable hands-free or tap Test voice':'Speech needs an OpenAI key in Expo Go'),enabled,canArm:cloudVoice && !enabled});
  },[diagnostics,status,enabled,cloudVoice,!!dictate]);
  useEffect(()=>{
    let live=true;
    if(!expoKey) SecureStore.getItemAsync(pairingKey).then(value=>{if(live) setCode(provider(value)==='Local commands'?'':value)})
      .catch(()=>{if(live){setCode('');report('Could not read AI settings. Using local commands.')}});
    return ()=>{live=false;network.current?.abort()};
  },[]);
  async function remote(value,payload){
    const controller=new AbortController();
    network.current=controller;
    const timeout=setTimeout(()=>controller.abort(),payload.ping?25000:60000);
    try{
      if(expoKey || provider(value)!=='Copilot') return await openAI(value,payload,controller.signal);
      return await sendRequest(value,payload,getRandomBytes(24),controller.signal)}
    finally{clearTimeout(timeout);if(network.current===controller) network.current=null}
  }
  async function configure(value){
    if(busy.current) return;
    cancelSpeech();
    const id=request.current;
    busy.current=true;
    setRecording(true);
    report('');
    try{
      if(value){
        if(!expoKey && provider(value)==='Copilot') pairing(value);
        setAnswer('Checking the connection…');
        const result=await remote(value,{ping:true});
        if(id!==request.current || !active.current) return;
        if(!result.ready) throw Error();
        if(expoKey){setAnswer('OpenAI connection verified.');return}
        await SecureStore.setItemAsync(pairingKey,value);
      }else await SecureStore.deleteItemAsync(pairingKey);
      setVoiceKey(null);setCode(value);setDraft('');
      if(id===request.current) setAnswer(value?provider(value)+' connected and saved.':'Using local commands.');
    }catch(e){
      if(id===request.current) setAnswer(e instanceof AssistantError?e.message:'Could not save. Check the connection and device storage.');
    }finally{
      if(id===request.current){busy.current=false;setRecording(false)}
    }
  }
  function reply(line){
    if(active.current) web.current?.injectJavaScript('window.assistantReply?.('+JSON.stringify(line)+');true;');
  }
  function cancelSpeech(){
    request.current++;
    setCapturing(false);
    network.current?.abort();
    thinking(false);feedback('');
    if(busy.current) cancelDictation?.();
    busy.current=false;
    setRecording(false);
    pendingTime.current='';
    setAnswer('');
  }
  async function ask(text,intent='ask'){
    if(!control.current || busy.current || !active.current || code===null) return;
    if(!text.trim()){setAnswer('What would you like me to do?');return}
    // Configuration exercises the same parser and validation without writing to SQLite.
    const store=diagnostics?{apply(){}}:control.current;
    let result,action='';
    trace({step:code?'AI':'Parser',stage:code?'Asking '+provider(code)+'…':'Parsing locally…',busy:true});
    if(code){
      const id=++request.current;
      busy.current=true;
      setRecording(true);
      setAnswer('Asking '+(expoKey?'OpenAI':provider(code))+'…');
      report('');
      try{
        const output=await remote(code,question(text,intent,pendingTime.current));
        if(id!==request.current || !active.current) return;
        action=output.action;
        result=applyDecision(store,output,intent==='reminder'||!!pendingTime.current);
      }catch(e){
        if(id!==request.current || !active.current) return;
        result={reply:'Retry',message:'No changes made. '+(e instanceof AssistantError?e.message:action?'Invalid task or time returned. Try a future date.':'Check AI settings or rephrase your request.'),pending:pendingTime.current};
      }finally{
        if(id===request.current){busy.current=false;setRecording(false)}
      }
    }else result=askPlanner(store,text,intent,pendingTime.current);
    pendingTime.current=result.pending||'';
    if(diagnostics){
      const error=['Retry','Unable'].includes(result.reply);
      const message=result.message.replace(/^Saved · /,'Would save · ');
      trace({stage:(error?'Request failed':result.pending?'Waiting for a time':'Preview complete')+
        (action?' · '+action:''),result:message+' · Cue: '+(result.cancel?'none':result.reply),busy:false,error});
      if(!result.cancel) reply(result.reply);
      return result;
    }
    setAnswer(result.message);
    report('');
    if(result.reply!=='Retry' && result.reply!=='Unable') edit('');
    if(!result.cancel) reply(result.reply);
    return result;
  }
  async function cloudDictation(id){
    const controller=new AbortController();
    network.current=controller;
    const timer=setTimeout(()=>controller.abort(),55000);
    try{
      setCapturing(true);
      let wav;
      try{
        wav=await capture(controller.signal,(seconds,heard)=>{
          if(id!==request.current) return;
          const stage=seconds.toFixed(1)+'s · '+(heard?'Voice detected · pause or send':'Listening · speak now');
          if(diagnostics) trace({stage,canSend:seconds>=.25});
          else setAnswer(stage);
        });
      }finally{if(id===request.current) setCapturing(false)}
      if(id!==request.current || !active.current || controller.signal.aborted) throw Error('Listening cancelled.');
      thinking(true);
      trace({step:'Transcription',stage:'Transcribing with OpenAI…'});
      setAnswer('Transcribing with OpenAI…');
      return await transcribe(code,wav,controller.signal);
    }finally{
      clearTimeout(timer);
      if(network.current===controller) network.current=null;
    }
  }
  function tapMic(){
    if(capturing) return finishCapture?.();
    if(busy.current) return cancelSpeech();
    if(!control.current || code===null) return feedback('Milo is still starting. Try again in a moment.');
    if(!dictate && !cloudVoice) return feedback('Add an OpenAI key in AI settings to use voice in Expo Go.');
    startSpeech('ask',false,true);
  }
  function startSpeech(intent='ask',armOnly=false,fromMain=false){
    if(!cloudVoice || enabled) return listen(intent,false,fromMain);
    const current=request.current;
    Alert.alert('Use OpenAI voice in Expo Go?',
      'For this session, saying “Milo”, “Hi Milo” or “Hello Milo” starts recording just like Speak or Test voice. The next request and any time follow-up go to OpenAI. Wait for the green bars before speaking. Clips last up to 20 seconds. API charges apply.',
      [{text:'Cancel',style:'cancel'},{text:armOnly?'Enable hands-free':'Enable & listen',onPress:()=>{
        if(!active.current || busy.current || current!==request.current || (diagnostics && !previewActive.current)) return;
        setVoiceKey(code);
        if(!armOnly) listen(intent,true,fromMain);
      }}]);
  }
  async function listen(intent='ask',approved=false,handsFree=false){
    if(code===null || (!dictate && !(cloudVoice && (enabled||approved))) || busy.current || !active.current || !control.current) return;
    if(handsFree) feedback('');
    let id=++request.current;
    busy.current=true;
    setRecording(true);
    report('');
    trace({step:'Mic',stage:'Listening · speak now, then pause',transcript:'',result:'',busy:true});
    setAnswer('Listening on this tablet…');
    try{
      const transcript=await (dictate?dictate():cloudDictation(id));
      if(id!==request.current || !active.current) return;
      if(!transcript.trim()) throw Error('No words recognized. Try again.');
      trace({transcript});
      if(handsFree && !pendingTime.current){
        const short=spokenCommand(transcript,commands);
        if(short){
          const {action,phrase}=short;
          if(['ask','tasks','reminder'].includes(action)){
            thinking(false);
            busy.current=false;
            return listen(action,approved,true);
          }
          if(action!=='showPlan'){
            if(diagnostics) trace({stage:'Command recognized',result:phrase,busy:false});
            else web.current?.injectJavaScript('runCommand('+JSON.stringify(action)+','+JSON.stringify(phrase)+');true;');
            return;
          }
          if(!diagnostics) show(true);
        }
      }
      thinking(true);
      busy.current=false;
      const task=ask(transcript,intent);
      id=request.current;
      const result=await task;
      if(id!==request.current || !active.current) return;
      thinking(false);
      if(!diagnostics && result){
        setAnswer('Heard “'+transcript+'”\n'+result.message);
        if(handsFree && !visible) feedback(result.message);
      }
      if(result?.pending && result.reply==='What time' && intent!=='time'){
        // Allow the recorded prompt to finish before starting one follow-up.
        await new Promise(resolve=>setTimeout(resolve,2500));
        if(id===request.current && active.current && pendingTime.current) return listen('time',approved,handsFree);
      }
    }catch(e){
      if(id!==request.current || !active.current) return;
      const reason={MILO_unavailable:'On-device speech needs Android 12+ and an offline recognizer.',
        MILO_language:'Download the English speech model in Android settings.',
        MILO_permission:'Allow microphone access in Android settings.'}[e.code];
      const message=reason||(!e.code?e.message:'I didn’t catch that. Try again.');
      trace({stage:'Voice failed',result:message,error:true,busy:false});
      setAnswer(message);
      if(handsFree && !diagnostics && !visible) feedback(message);
      reply(reason?'Unable':'Retry');
    }finally{
      if(id===request.current){thinking(false);busy.current=false;setRecording(false)}
    }
  }
  useEffect(()=>{
    assistant.current=(intent,preview=false)=>{
      if(intent==='syncWake') return syncWake();
      if(intent==='wake'){
        if(armed && preview===diagnostics && !busy.current && active.current) return listen('ask',false,true);
        return;
      }
      if(intent==='settings' && !busy.current && active.current){
        setDraft('');setAnswer('');setSetup(true);return;
      }
      if(setup || !active.current) return;
      if(preview){
        if(!diagnostics || !previewActive.current) return;
        if(intent==='armVoice' && cloudVoice && !enabled && !busy.current) return startSpeech('ask',true);
        if(intent==='finishTest'){finishCapture?.();return}
        if(['stopTest','clearTest','voiceOff'].includes(intent)){
          cancelSpeech();
          if(intent==='voiceOff') setVoiceKey(null);
          trace({stage:intent==='stopTest'?'Cancelled.':'Tap Test voice and wait for Listening.',busy:false,transcript:'',result:''});
          return;
        }
        if(busy.current) return;
        if(!control.current || code===null){
          trace({stage:'Planner unavailable. Check storage or reopen Milo.',error:true});return;
        }
        if(intent==='showPlan') return ask('show my tasks');
        if(!dictate && !enabled && !(cloudVoice && intent==='test')){
          trace({stage:cloudVoice?'Tap Test voice to enable transcription.':'Open AI settings and add an OpenAI key.',error:true});
          return;
        }
        return startSpeech(intent==='test'?'ask':intent);
      }
      if(hidden || busy.current || !control.current || !active.current) return;
      show(true);
      announce(null);
      if(intent==='showPlan') return ask('show my tasks');
      if(dictate || enabled) return listen(intent);
      if(cloudVoice){setAnswer('Tap Speak to enable voice for this Expo session.');return}
      setAnswer('Type a request below and tap Ask Milo. Offline dictation requires the Android app.');
      reply('Ready');
    };
    return ()=>{assistant.current=null};
  });
  useEffect(()=>()=>{request.current++;if(busy.current) cancelDictation?.()},[]);
  function react(kind,line){
    if(active.current) web.current?.injectJavaScript('window.planReaction?.('+JSON.stringify(kind)+','+JSON.stringify(line)+');true;');
  }
  useEffect(()=>{
    try{control.current=createPlanner(Storage,render,react)}
    catch{report('Could not open your saved list. Restart Milo to retry.')}
    return ()=>{control.current?.stop();control.current=null;clearTimeout(timer.current)};
  },[]);
  useEffect(()=>{
    function deliver(message,controller){
      const body=new FormData();
      body.append('chat_id',String(account.chat.id));
      for(const [k,v] of Object.entries(message)) body.append(k,v);
      return telegram(account.token,'sendMessage',body,controller);
    }
    function tick(){
      if(!active.current || AppState.currentState!=='active') return;
      try{control.current?.tick(account,deliver,event=>{
        announce(event);
        react('Hello','Reminder');
        clearTimeout(timer.current);
        timer.current=setTimeout(()=>announce(null),30000);
      })}catch{report('Could not save reminder status. Check tablet storage.')}
    }
    const interval=setInterval(tick,3000);
    const sub=AppState.addEventListener('change',state=>{
      if(state!=='active'){cancelSpeech();setSetup(false);setDraft('');show(false);announce(null)}
      else tick();
    });
    tick();
    return ()=>{clearInterval(interval);sub.remove();control.current?.stop()};
  },[account]);
  if(setup){
    const dismiss=()=>{cancelSpeech();setSetup(false);setDraft('')};
    return <Modal transparent visible onRequestClose={dismiss}>
      <View style={{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#000b'}}>
        <ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight:'92%',width:'88%',maxWidth:480,backgroundColor:'#091521',borderRadius:20}}
          contentContainerStyle={{padding:20,gap:14}}>
          <View style={[s.row,{justifyContent:'space-between'}]}>
            <Text style={[s.title,{fontSize:22}]}>AI settings</Text>
            <Chip press={dismiss}>Close</Chip>
          </View>
          <Text style={{color:mint}}>{status}</Text>
          {!!expoKey && <>
            <Text style={s.hint}>Using .env.development.local for Expo Go. Clear the key and reload to return to device settings.</Text>
            {!recording && <Chip selected press={()=>configure(expoKey)}>Test connection</Chip>}
          </>}
          {!expoKey && <>
          <Text style={s.hint}>Paste your OpenAI API key. Requests use your API credits. Milo sends your request text, pending reminder and tablet time directly to OpenAI. Expo voice sends command audio only when enabled.</Text>
          <TextInput secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!recording}
            style={[s.input,{flex:0,minHeight:48}]} value={draft} onChangeText={setDraft} accessibilityLabel="OpenAI API key"
            placeholder="OpenAI API key" placeholderTextColor="#94acbc"/>
          <View style={s.row}>
            {!recording && code!==null && !!draft.trim() && <Chip selected press={()=>configure(draft.trim())}>Test &amp; save</Chip>}
            {!recording && !!code && <Chip press={()=>configure('')}>Remove key · Use local</Chip>}
          </View>
          </>}
          {!!answer && <Text accessibilityLiveRegion="polite" style={{color:mint}}>{answer}</Text>}
        </ScrollView>
      </View>
    </Modal>;
  }
  if(hidden) return null;
  function submit(action){
    if(!action && !code && (pendingTime.current || /^(?:(?:hi |hey |hello )?milo\b|(?:make|create) (?:a )?(?:to[ -]?do )?list\b|remind me\b)/i.test(input.trim()) && !input.includes('\n'))) return ask(input);
    cancelSpeech();
    report('');confirm(null);
    try{
      if(action) control.current.apply(action);
      else{control.current.add(input);edit('');reply('Saved')}
      announce(null);
    }catch(e){report(e.message)}
  }
  const pending=plan?openTasks(plan):[],finished=plan?.items.filter(t=>t.done).reverse()||[];
  const due=pending.find(t=>t.id===notice?.id);
  const close=()=>{cancelSpeech();setSetup(false);setDraft('');show(false);confirm(null);if(plan) report('')};
  return <>
    <View style={s.tools} pointerEvents="box-none">
      <ToolButton label={'My tasks, '+pending.length+' pending'} press={()=>{show(true);announce(null)}}>
        <View style={s.listIcon}>
          {[0,1,2].map(n=><View key={n} style={s.listLine}>
            <View style={s.listDot}/><View style={[s.listBar,n===2 && {width:9}]}/>
          </View>)}
        </View>
        {pending.length>0 && <View style={s.count}>
          <Text style={s.countText}>{pending.length>99?'99+':pending.length}</Text>
        </View>}
      </ToolButton>
      <ToolButton label={capturing?'Send voice request now':recording?'Cancel voice request':'Talk to Milo'}
        press={tapMic} hold={recording?cancelSpeech:undefined} active={recording}>
        {recording ? <View style={capturing?s.stop:s.cancelIcon}>
          {!capturing && <Text style={{fontSize:22,color:'#082826',lineHeight:23}}>×</Text>}
        </View> : <View style={s.micIcon}>
          <View style={s.capsule}/><View style={s.cradle}/><View style={s.stem}/>
        </View>}
      </ToolButton>
    </View>
    {!visible && !!voiceNotice && <Pressable style={s.toast} onPress={()=>feedback('')}>
      <Text accessibilityLiveRegion="polite" style={s.title} numberOfLines={3}>{voiceNotice}</Text>
    </Pressable>}
    {!visible && !voiceNotice && (due||notice?.check) && <View style={s.toast}>
      <Text style={s.title} numberOfLines={2}>{due?due.title:'How’s your list going?'}</Text>
      <View style={s.row}>
        {due && <Chip selected press={()=>submit({type:'done',ids:[due.id]})}>Done</Chip>}
        {due && <Chip press={()=>submit({type:'snooze',ids:[due.id],delay:600000})}>+10 min</Chip>}
        <Chip press={()=>{announce(null);show(true)}}>Open list</Chip>
        <Chip press={()=>announce(null)}>Dismiss</Chip>
      </View>
    </View>}
    <Modal transparent visible={visible} onRequestClose={close} animationType="fade">
      <View style={{flex:1,flexDirection:'row',backgroundColor:'#0008'}}>
        <Pressable accessibilityLabel="Close tasks" onPress={close} style={{flex:1}}/>
        <View style={s.panel}>
          <View style={[s.row,{justifyContent:'space-between'}]}>
            <Text style={[s.title,{fontSize:23}]}>My plan</Text>
            <Chip press={close}>Close</Chip>
          </View>
          <Text style={s.hint}>{pending.length} pending  ·  {finished.length} done  ·  {account?.tasksSince?'Telegram '+(connection||'connecting'):'Tablet only'}</Text>
          <View style={{height:4,borderRadius:4,backgroundColor:'#233845'}}>
            <View style={{height:4,backgroundColor:mint,width:(100*finished.length/(plan?.items.length||1))+'%'}}/>
          </View>
          {!!error && <Text style={{color:'#ffa69c'}}>{error}</Text>}
          {plan && <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12,paddingBottom:28}}>
            <View style={s.row}>
              <TextInput editable={!recording} multiline value={input} onChangeText={edit} style={s.input} maxLength={4096}
                placeholder="Add a task or list…" placeholderTextColor="#94acbc" accessibilityLabel="New task or reminder"/>
              {!recording && <Chip selected press={()=>submit()}>＋ Add</Chip>}
            </View>
            <View style={s.row}>
              {!recording && code!==null && <Chip press={()=>ask(input)}>Ask Milo</Chip>}
              {capturing && <Chip selected press={finishCapture}>Send now</Chip>}
              {(dictate||cloudVoice||recording) && <Chip selected press={()=>recording?cancelSpeech():startSpeech()}>{recording?'Cancel':'Speak'}</Chip>}
              {!recording && enabled && <Chip press={()=>{cancelSpeech();setVoiceKey(null)}}>Disable voice</Chip>}
              {!recording && !!pendingTime.current && <Chip press={cancelSpeech}>Cancel reminder</Chip>}
            </View>
            {!!answer && <Text accessibilityLiveRegion="polite" style={{color:mint}}>{answer}</Text>}
            <View style={s.row}>
              <Text style={s.hint}>{status}{enabled?' · Voice on':''}</Text>
              {!recording && <Chip press={()=>{setDraft('');setAnswer('');setSetup(true)}}>AI settings</Chip>}
            </View>
            <Text style={s.hint}>Ask Milo “Make a list buy milk and call Rahul by 6 pm”. {cloudVoice?(enabled?'Say “Milo”, “Hi Milo” or “Hello Milo”. Speak when the green bars appear.':'Tap Speak to allow OpenAI transcription for this session.'):dictate?'Or say “Milo” and wait for the green bars.':'Offline speech requires the Android app.'}</Text>
            <Text style={s.hint}>One per line. Try “Call Rahul at 6 pm” or “Remind me in 10 minutes to stretch”.</Text>
            {!account?.tasksSince && <Text style={s.hint}>To sync, hold Milo’s eyes and open Telegram · Tasks in Configuration. Enable task sync there.</Text>}
            {plan.outbox.length>0 && <Text style={s.hint}>Waiting to send {plan.outbox.length} Telegram alert(s)…</Text>}
            <Text style={s.hint}>Check-ins · tablet time · quiet from 10 pm to 8 am</Text>
            <View style={s.row}>{[0,1,3,4,6].map(value=><Chip key={value} selected={value===plan.interval}
              press={()=>submit({type:'interval',value})}>{value?value+'h':'Off'}</Chip>)}</View>
            {pending.concat(finished).map(t=><View key={t.id} style={s.item}>
              <Pressable accessibilityRole="checkbox" accessibilityState={{checked:t.done}}
                onPress={()=>submit({type:t.done?'undo':'done',ids:[t.id]})}>
                <Text style={[s.title,t.done&&{color:'#89a4b2',textDecorationLine:'line-through'}]}>
                  {t.done?'☑':t.notified?'🔔':'☐'}  #{t.id}  {label(t)}
                </Text>
              </Pressable>
              <View style={s.row}>
                {!t.done && <Chip press={()=>submit({type:'snooze',ids:[t.id],delay:600000})}>+10 min</Chip>}
                {!t.done && <Chip press={()=>submit({type:'tomorrow',ids:[t.id]})}>Tomorrow 9 am</Chip>}
                <Chip danger press={()=>remove===t.id?submit({type:'delete',ids:[t.id]}):confirm(t.id)}>
                  {remove===t.id?'Confirm delete':'Delete'}
                </Chip>
              </View>
            </View>)}
          </ScrollView>}
        </View>
      </View>
    </Modal>
  </>;
}
const s=StyleSheet.create({
  tools:{position:'absolute',bottom:16,right:16,alignItems:'center',gap:10},
  badge:{height:52,width:52,borderRadius:26,alignItems:'center',justifyContent:'center',
    backgroundColor:'#0a2330',borderWidth:1,borderColor:'#25606b',borderTopColor:'#50958f'},
  listIcon:{gap:4},
  listLine:{flexDirection:'row',gap:4,alignItems:'center'},
  listDot:{width:4,height:4,borderRadius:2,backgroundColor:mint},
  listBar:{width:14,height:2.5,borderRadius:2,backgroundColor:mint},
  count:{position:'absolute',right:-3,top:-3,minWidth:20,height:20,borderRadius:10,paddingHorizontal:4,
    backgroundColor:mint,borderWidth:1,borderColor:'#0a2330',alignItems:'center',justifyContent:'center'},
  countText:{fontSize:11,fontWeight:'800',color:'#052631'},
  micActive:{backgroundColor:mint,borderColor:'#bafff1'},
  micIcon:{width:22,height:24,alignItems:'center'},
  capsule:{width:10,height:15,borderRadius:6,backgroundColor:mint},
  cradle:{width:18,height:10,borderWidth:2,borderTopWidth:0,borderColor:mint,
    borderBottomLeftRadius:10,borderBottomRightRadius:10,marginTop:-6},
  stem:{width:2,height:5,backgroundColor:mint},
  stop:{backgroundColor:'#082826',height:15,width:15,borderRadius:4},
  cancelIcon:{alignItems:'center',justifyContent:'center'},
  toast:{position:'absolute',bottom:18,alignSelf:'center',maxWidth:'76%',padding:18,backgroundColor:'#102432',borderRadius:20,gap:12},
  panel:{width:'66%',maxWidth:475,backgroundColor:'#091521',padding:18,gap:10,borderLeftWidth:1,borderColor:'#224050'},
  row:{flexDirection:'row',alignItems:'center',gap:7,flexWrap:'wrap'},
  chip:{backgroundColor:'#1a3340',borderRadius:14,paddingVertical:11,paddingHorizontal:12},
  input:{flex:1,color:'white',padding:12,maxHeight:108,backgroundColor:'#132838',borderRadius:14},
  item:{padding:13,gap:10,backgroundColor:'#102332',borderRadius:17},
  title:{fontSize:17,color:'#ecfffd',fontWeight:'600'},
  hint:{color:'#a4bfce',fontSize:14,lineHeight:20}
});
