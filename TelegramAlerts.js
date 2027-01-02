import {openLive} from './LiveView';
import {defaults,help,within,parseCommand} from './monitor';
import {pollOwner} from './remote';
import React,{useEffect,useRef,useState} from 'react';
import Planner from './planner/Planner';
import {AppState,Modal,Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {getRandomBytes} from 'expo-crypto';
import {File} from 'expo-file-system';
import {toByteArray} from 'base64-js';
import {motionClip} from './MotionClip';
import {telegram,privateRecipient,photoBody} from './telegram';

const key='milo.telegram.v1';
function Button({label,press,disabled}){
  return <Pressable disabled={disabled} onPress={press}
    style={{backgroundColor:'#15384a',padding:12,borderRadius:14,opacity:disabled?.5:1}}>
    <Text style={{fontWeight:'700',color:'#83f1d7',textAlign:'center'}}>{label}</Text>
  </Pressable>;
}
export default function TelegramAlerts({bridge,web,active,camera,cameraAvailable,setVideoMode,liveMic,showPower,configuring,assistant,capture,finishCapture,dictate,cancelDictation}){
  const [visible,show]=useState(false);
  const [account,setAccount]=useState(null);
  const [loaded,setLoaded]=useState(false);
  const planner=useRef(null);
  const [taskOnly,showTaskOnly]=useState(false);
  const [connection,setConnection]=useState('');
  const [foreground,setForeground]=useState(true);
  const [token,setToken]=useState('');
  const [pair,setPair]=useState(null);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(true);
  const [armed,setArmed]=useState(false);
  const [sharing,setSharing]=useState('');
  const session=useRef(null),upload=useRef(null);
  const config=useRef({...defaults});
  const [settings,setSettings]=useState(defaults);
  const cameraSince=useRef(null),until=useRef(0),oneshot=useRef(null),enrolling=useRef(null);
  const liveSession=useRef(null),liveAccess=useRef(false);
  const [liveLabel,setLiveLabel]=useState('');
  function displayLive(label){
    if(liveMic) liveMic.current=label==='Live connecting'||label==='LIVE';
    setLiveLabel(label || (liveAccess.current?'Live allowed':''));
  }
  function stopLive(revoke=false){
    if(revoke) liveAccess.current=false;
    liveSession.current?.close();
    liveSession.current=null;
    displayLive('');
  }
  const [remote,setRemote]=useState('');
  const faces=useRef([]),[count,setCount]=useState(0);
  function inject(code){web.current?.injectJavaScript(code+';true;')}
  function syncSettings(){
    const c=config.current;
    inject('window.monitorSettings('+JSON.stringify(c.filter)+','+c.cooldown+','+JSON.stringify(faces.current)+')');
  }
  function configure(patch){
    const c=config.current={...config.current,...patch};
    setSettings(c);
    syncSettings();
    if(session.current){
      session.current.duration=c.duration;
      session.current.cooldown=c.cooldown;
      if(session.current.lastSent) session.current.next=session.current.lastSent+c.cooldown*1000-250;
    }
    // Timers and permission to capture are always session-only.
    SecureStore.setItemAsync(key+'.prefs',JSON.stringify({...c,schedule:null}))
      .catch(()=>setNotice('Settings could not be saved'));
  }
  function status(label){
    inject('window.alertState('+!!session.current+','+JSON.stringify(label)+')');
  }
  function stopCapture(){
    session.current?.clip?.abort();
    session.current=null;
    oneshot.current?.abort();
    oneshot.current?.answer?.(null);
    oneshot.current=null;
    setVideoMode(false);
    upload.current?.abort();
    setArmed(false);
    setSharing('');
    status('Off');
  }
  function disarm(){
    stopLive(true);
    cameraSince.current=null;
    setRemote('');
    until.current=0;
    clearTimeout(enrolling.current);
    enrolling.current=null;
    if(config.current.schedule) configure({schedule:null});
    stopCapture();
  }
  useEffect(()=>{
    let live=true;
    Promise.all([key,key+'.prefs',key+'.faces'].map(k=>SecureStore.getItemAsync(k)))
      .then(([user,prefs,refs])=>{
        if(!live) return;
        setAccount(JSON.parse(user));
        if(prefs){
          config.current={...defaults,...JSON.parse(prefs),schedule:null};
          setSettings(config.current);
        }
        if(refs){
          faces.current=JSON.parse(refs);
          setCount(faces.current.length);
        }
      }).catch(()=>setNotice('Unable to read saved settings')).finally(()=>{if(live){setBusy(false);setLoaded(true)}});
    const clock=setInterval(()=>bridge.current?.tick(),1000);
    return ()=>{
      liveSession.current?.close();
      live=false;clearInterval(clock);clearTimeout(enrolling.current);
      cameraSince.current=null;
      session.current?.clip?.abort();session.current=null;
      oneshot.current?.abort();upload.current?.abort();
    };
  },[]);
  async function setup(){
    setBusy(true);
    setNotice('');
    try{
      if(account){
        disarm();
        await SecureStore.deleteItemAsync(key);
        await saveFaces([]);
        setAccount(null);
      }else if(!pair){
        if(!/^\d+:[\w-]{25,}$/.test(token.trim())) return setNotice('Paste the full token from BotFather');
        const bot=await telegram(token.trim(),'getMe');
        const code=Array.from(getRandomBytes(6),v=>v.toString(16).padStart(2,'0')).join('');
        setPair({code,username:bot.username});
      }else{
        const updates=await telegram(token.trim(),'getUpdates');
        const chat=privateRecipient(updates,pair.code);
        if(!chat) return setNotice('No matching private message yet. Send the exact command and try again.');
        const saved={token:token.trim(),chat};
        await SecureStore.setItemAsync(key,JSON.stringify(saved));
        setAccount(saved);
        setToken('');
        setPair(null);
      }
    }catch{setNotice('Setup failed. Check network, token and bot settings. Use a new dedicated bot.')}
    finally{setBusy(false)}
  }
  async function recordClip(run,signal){
    // Switching CameraX modes remounts the view. Only use a ready video handle.
    for(let i=0;i<100;i++){
      if(signal.aborted || !active.current) return 'Cancelled';
      if(camera.current?.recordAsync) return motionClip(camera.current,run,signal);
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    return 'Camera did not start recording. Retry the camera in Milo.';
  }
  async function photo(encoded,continued){
    const run=session.current;
    if(!run || !active.current || upload.current || oneshot.current || Date.now()<run.next) return;
    // The scene applies the configurable cooldown at frame time. Allow for
    // a small amount of bridge jitter on this second, native-side guard.
    run.lastSent=Date.now();
    run.next=run.lastSent+run.cooldown*1000-250;
    const controller=upload.current=new AbortController();
    setSharing(run.video?'Recording':'Photo');
    const clip=run.video ? recordClip(run,run.clip.signal) : null;
    status(clip?'Recording…':'Sending…');
    let sent=false;
    let file,stage='Camera';
    try{
      // Prefer the larger still, but keep the triggering frame in memory as fallback.
      let jpeg;
      try{
        const still=!run.video && await camera.current?.takePictureAsync?.({quality:.82,shutterSound:false});
        if(still?.uri){
          file=new File(still.uri);
          jpeg=await file.bytes();
        }
      }catch{ /* Camera busy or file unreadable. Use the frame below. */ }
      if(session.current!==run || !active.current) return;
      if(jpeg?.[0]!==255 || jpeg[1]!==216) jpeg=toByteArray(encoded);
      const label={motion:'Motion',person:'Person',unknown:'Possible unfamiliar face'}[run.filter];
      const body=photoBody(run.chat.id,jpeg,'Milo · '+label+(continued?' still detected':' detected'));
      stage='Upload';
      await telegram(run.token,'sendPhoto',body,controller);
      sent=true;
      if(session.current===run){
        setNotice('');
        status(clip?'Photo sent · video pending':'Sent · '+new Date().toLocaleTimeString());
      }
    }catch(error){
      if(session.current===run){
        const timedOut=controller.signal.aborted;
        const known=/^(Telegram |Unblock |Check the bot)/.test(error.message);
        const reason=timedOut?'Upload timed out':stage==='Camera'?'Camera capture failed':
          known?error.message:'Upload failed · check network';
        status(reason);
        setNotice(reason);
      }
    }finally{
      try{if(file?.exists) file.delete()}catch{setNotice('Could not remove cached photo')}
      if(clip){
        const result=await clip;
        if(session.current===run){
          const label=(sent?'Photo sent':'Photo failed')+' · '+result;
          setNotice(label);
          status(label);
        }
      }
      upload.current=null;
      setSharing('');
    }
  }
  function begin(video){
    if(!active.current || !account) return 'Milo must be open';
    if(video && !cameraAvailable) return 'Camera unavailable. Turn on or retry Camera in Milo.';
    if(config.current.filter==='unknown' && !faces.current.length) return 'Save a familiar face on the tablet first';
    stopCapture();
    session.current={...account,...config.current,video,clip:video?new AbortController():null,next:Date.now()+2500};
    setVideoMode(video);
    setNotice('');
    setArmed(true);
    syncSettings();
    status(video?'Photo + video':'Armed');
  }
  function arm(video){
    until.current=0;
    configure({media:video?'both':'photo',schedule:null});
    const error=begin(video);
    if(error) setNotice(error);
    else close();
  }
  function tick(){
    if(!active.current || !cameraSince.current) return;
    if(until.current && Date.now()>=until.current){
      until.current=0;
      stopCapture();
    }
    const c=config.current;
    if(!c.schedule) return;
    const shouldRun=within(c.schedule,new Date());
    if(shouldRun && !session.current && !oneshot.current){
      const error=begin(c.media==='both');
      if(error) setNotice(error);
    }else if(!shouldRun && session.current) stopCapture();
  }
  function summary(){
    const c=config.current;
    const hours=c.schedule?'Daily '+c.schedule.join('–'):until.current?'Until '+new Date(until.current).toLocaleTimeString():'Manual';
    return [session.current?'Armed':'Off',hours,c.filter,c.media,c.duration+'s clip',c.cooldown+'s cooldown',
      'Tablet '+new Date().toLocaleTimeString()].join(' · ');
  }
  function notify(text){
    if(!cameraSince.current || !account) return;
    const body=new FormData();
    body.append('chat_id',String(account.chat.id));
    body.append('text',text);
    body.append('link_preview_options',JSON.stringify({is_disabled:true}));
    telegram(account.token,'sendMessage',body).catch(()=>{});
  }
  async function requestMedia(cmd){
    const controller=oneshot.current=new AbortController();
    const signal=controller.signal;
    setSharing(cmd.type==='video'?'Recording':'Photo');
    status(cmd.type==='video'?'Remote video…':'Remote photo…');
    try{
      if(cmd.type==='video'){
        if(!session.current?.video) setVideoMode(true);
        const result=await recordClip({...account,duration:cmd.duration||config.current.duration},signal);
        if(!signal.aborted && result!=='Video sent') notify(result);
      }else{
        const encoded=await new Promise(resolve=>{
          const timer=setTimeout(()=>resolve(null),5000);
          controller.answer=data=>{clearTimeout(timer);resolve(data)};
          inject('window.requestSnapshot()');
        });
        if(signal.aborted || !active.current) return;
        if(!encoded) return notify('No live frame. Check the camera on Milo.');
        await telegram(account.token,'sendPhoto',photoBody(account.chat.id,toByteArray(encoded),'Milo · Requested photo'),controller);
      }
    }catch{if(cameraSince.current && oneshot.current===controller) notify('Capture or upload failed. Check Milo.')}
    finally{
      if(oneshot.current===controller){
        oneshot.current=null;
        setSharing('');
        setVideoMode(!!session.current?.video);
        status(session.current?'Armed':'Remote');
      }
    }
  }
  function command(text){
    if(!cameraSince.current || !active.current) return 'Remote control is off';
    const cmd=parseCommand(text);
    if(!cmd || cmd.type==='help') return help;
    const kind=cmd.type;
    if(kind==='status') return summary()+(liveLabel?' · '+liveLabel:'');
    if(kind==='stoplive'){stopLive();return 'Live view closed. Motion alerts unchanged.'}
    if(kind==='live'){
      if(!liveAccess.current) return 'On Milo, open Telegram settings and tap Allow live camera and microphone.';
      if(liveSession.current && !liveSession.current.closed) return 'A link is already open. Send /stoplive before requesting another.';
      liveSession.current=openLive(inject,notify,displayLive);
      return liveSession.current?'Preparing a private link…':'Live viewer unavailable.';
    }
    if(kind==='active'){
      if(!cameraAvailable) return 'Camera unavailable. Turn on or retry Camera in Milo.';
      until.current=0;
      configure({media:'both',schedule:null});
      const error=session.current?.video ? null : begin(true);
      return error || 'Active · photo + '+config.current.duration+'s video on motion';
    }
    if(kind==='duration'){
      configure({duration:cmd.duration});
      return 'Video length saved · '+cmd.duration+' seconds starting with the next clip.';
    }
    if(kind==='photo'||kind==='video'){
      if(oneshot.current || upload.current) return 'Busy sending media. Try again shortly.';
      if(kind==='video' && !cameraAvailable) return 'Camera unavailable. Turn on or retry Camera in Milo.';
      requestMedia(cmd);
      return kind==='video'?'Requesting a silent clip…':'Requesting a photo…';
    }
    if(kind==='disarm'){
      stopLive();
      until.current=0;configure({schedule:null});stopCapture();
      return 'Monitoring off. Schedule cleared. Remote commands remain enabled.';
    }
    if(kind==='filter' && cmd.filter==='unknown' && !faces.current.length)
      return 'Save a familiar face locally on Milo before choosing unknown.';
    if((cmd.media==='both' || (['arm','schedule'].includes(kind) && config.current.media==='both')) && !cameraAvailable)
      return 'Camera unavailable. Turn on or retry Camera in Milo.';
    if(kind==='arm'){
      configure({schedule:null});
      until.current=cmd.minutes?Date.now()+cmd.minutes*60000:0;
      const error=begin(config.current.media==='both');
      if(error){until.current=0;return error}
    }else if(kind==='schedule'){
      until.current=0;
      configure({schedule:cmd.schedule});
      tick();
    }else{
      configure({[kind]:cmd[kind]});
      if(kind==='media' && session.current) return begin(cmd.media==='both') || summary();
    }
    return summary();
  }
  function enableRemote(){
    if(!active.current || cameraSince.current) return;
    clearTimeout(enrolling.current);enrolling.current=null;
    setRemote('Connecting');
    if(!session.current) status('Remote');
    cameraSince.current=Math.floor(Date.now()/1000);
  }
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>setForeground(state==='active'));
    return ()=>sub.remove();
  },[]);
  const polling=!!account?.tasksSince || !!remote;
  useEffect(()=>{
    if(!account || !foreground || !polling) return;
    return pollOwner(account,(text,date)=>{
      if(!active.current || !cameraSince.current || date<=cameraSince.current) return;
      return bridge.current.command(text);
    },setConnection,(text,id,at)=>{
      if(!active.current || !planner.current) throw Error('Planner unavailable');
      return planner.current.command(text,id,at,account,cameraSince.current?help:null);
    });
  },[account,foreground,polling]);
  async function toggleTasks(){
    setBusy(true);
    setNotice('');
    try{
      const updated={...account,tasksSince:account.tasksSince?0:Math.floor(Date.now()/1000)};
      await SecureStore.setItemAsync(key,JSON.stringify(updated));
      setAccount(updated);
    }catch{setNotice('Could not save task sync settings.')}
    finally{setBusy(false)}
  }
  async function saveFaces(list){
    try{
      if(list.length) await SecureStore.setItemAsync(key+'.faces',JSON.stringify(list));
      else await SecureStore.deleteItemAsync(key+'.faces');
      faces.current=list;
      setCount(list.length);
      if(!list.length && config.current.filter==='unknown') configure({filter:'motion'});
      syncSettings();
      setNotice(list.length?'Familiar sample saved locally':'Familiar samples deleted');
    }catch{setNotice('Unable to save face settings')}
  }
  function enroll(){
    clearTimeout(enrolling.current);
    setNotice('Look straight at Milo, with only one face in view.');
    enrolling.current=setTimeout(()=>{enrolling.current=null;setNotice('No clear face. Move closer and try again.')},12000);
    inject('window.enrollLocal()');
  }
  function receive(data){
    const [,kind,value]=data.split(':');
    if(kind==='snapshot') return oneshot.current?.answer?.(value);
    if(kind==='enroll' && enrolling.current && !cameraSince.current && !session.current){
      clearTimeout(enrolling.current);enrolling.current=null;
      const print=JSON.parse(value);
      if(print.length===256) saveFaces([...faces.current,print].slice(-4));
    }
    if(kind==='photo'||kind==='continued') photo(value,kind==='continued');
  }
  useEffect(()=>{
    inject('document.getElementById("stopAll").hidden='+!(armed||remote));
  },[armed,remote]);
  bridge.current={hide:()=>close(),liveSignal:raw=>liveSession.current?.signal(raw),open:(tasks=false)=>{showTaskOnly(tasks);show(true)},receive,disarm,tick,command};
  const close=()=>{clearTimeout(enrolling.current);enrolling.current=null;show(false);if(!busy){setToken('');setPair(null)}};
  return <>
    {loaded && <Planner assistant={assistant} capture={capture} finishCapture={finishCapture} dictate={dictate} cancelDictation={cancelDictation} control={planner} active={active} web={web} account={account} diagnostics={configuring && !visible} hidden={configuring||visible} connection={connection}/>}
    {(!!sharing || liveLabel==='LIVE' || liveLabel==='Live connecting') && <Pressable accessibilityRole="button" accessibilityLabel="Stop sharing" onPress={disarm}
      hitSlop={10} style={{position:'absolute',left:showPower?52:12,top:10,backgroundColor:'#230f12',padding:8,borderRadius:16}}>
      <Text style={{color:'#ff938d',fontWeight:'600'}}>● {liveLabel.startsWith('Live connecting')||liveLabel==='LIVE'?'Live':sharing} · Stop</Text>
    </Pressable>}
    <Modal visible={visible} transparent onRequestClose={close} supportedOrientations={['landscape']}>
      <View style={{flex:1,backgroundColor:'#000c',alignItems:'center',justifyContent:'center'}}>
        <ScrollView keyboardShouldPersistTaps="handled" style={{width:'82%',maxWidth:590,maxHeight:'92%',backgroundColor:'#0d1926',borderRadius:20}}
          contentContainerStyle={{gap:12,padding:20}}>
          <Text style={{color:'white',fontSize:21,fontWeight:'700'}}>Telegram · Milo</Text>
          {account ? <>
            <Text style={{color:'white'}}>Private chat · {account.chat.name} ({account.chat.id})</Text>
            <Text style={{color:'#bad2df'}}>Task sync shares this tablet’s list and reminders with the paired chat while Milo is open. Works with the camera off. Anyone using this tablet can open the list.</Text>
            <Button disabled={busy} label={account.tasksSince?'Task sync · '+(connection||'Connecting')+' · Turn off':'Enable task sync'} press={toggleTasks}/>
            {!!account.tasksSince && <Text style={{color:'#83f1d7'}}>Send /tasks or /help. Keep Milo open for reminders.</Text>}
            {!taskOnly && <>
            <Text style={{color:'#bad2df'}}>Send a camera photo on movement, at most once every {settings.cooldown} seconds. Only while Milo is open. Telegram stores delivered photos. Use where everyone pictured agrees.</Text>
            <Text style={{color:'#83f1d7'}}>{summary()} {liveLabel}</Text>
            {remote ? <Button label={'Camera · '+(connection||remote)+' · Stop camera access'} press={disarm}/> : <>
              <Text style={{color:'#bad2df'}}>Allow this private chat to request photos and silent video even when motion alerts are off. Access ends when Milo leaves the foreground.</Text>
              <Button label="Enable Telegram commands" press={enableRemote}/>
            </>}
            {!!remote && <>
              <Text style={{color:'#bad2df'}}>Optional live view shares this camera and enabled mic for up to 10 minutes per request. Anyone with the one-use link on your trusted Wi-Fi can join. Only enable with everyone’s consent.</Text>
              <Button label={liveLabel?'Disable live access':'Allow live camera and microphone'} press={()=>{
                if(liveAccess.current) stopLive(true);
                else{liveAccess.current=true;displayLive('')}
              }}/>
            </>}
            {!!remote && <Text style={{color:'#bad2df'}}>Send /help or /info to see all commands. Use /live for a viewing link.</Text>}
            {armed ? <Button label="Disarm" press={()=>{disarm();close()}}/> : <>
              <Button label="Arm motion photos" press={()=>arm(false)}/>
              <Button label="Arm photo + video" press={()=>arm(true)}/>
              <Text style={{color:'#bad2df'}}>Video mode sends a preview photo and up to {settings.duration} seconds of silent video. Recording starts when motion is detected. Uses more data and battery.</Text>
            </>}
            {!armed && !remote && <>
              <Text style={{color:'#bad2df'}}>Unfamiliar-face filter · experimental. Only save consenting faces, one at a time. Keeps up to four local samples. Lighting and angle can cause mistakes.</Text>
              <Button label={'Save visible face ('+count+'/4)'} press={enroll}/>
              {!!count && <Button label="Delete all face samples" press={()=>saveFaces([])}/>}
            </>}
            </>}
          </> : pair ? <>
            <Text style={{color:'white'}}>Send this command in a private Telegram chat with @{pair.username}, then verify below.</Text>
            <Text selectable style={{color:'#83f1d7',fontSize:21}}>/start {pair.code}</Text>
          </> : <>
            <Text style={{color:'#bad2df'}}>Create a dedicated bot with @BotFather using /newbot. Paste its token here. Pairing saves it in Android secure storage. Use a trusted development machine and network.</Text>
            <TextInput secureTextEntry value={token} onChangeText={setToken} autoCapitalize="none" autoCorrect={false}
              placeholder="Bot token" placeholderTextColor="#8fa9bd" style={{color:'white',borderWidth:1,borderColor:'#527591',borderRadius:10,padding:12}}/>
          </>}
          {!!notice && <Text style={{color:'#ffbd83'}}>{notice}</Text>}
          <Button disabled={busy} label={busy?'Please wait…':account?'Disconnect and remove credentials':pair?'Verify private chat':'Connect bot'} press={setup}/>
          <Button label="Close" press={close}/>
        </ScrollView>
      </View>
    </Modal>
  </>;
}
