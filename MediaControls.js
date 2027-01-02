import React,{useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,ToastAndroid,View} from 'react-native';
import {requireOptionalNativeModule} from 'expo';

const media=requireOptionalNativeModule('MiloViewer');
const buttons=['previous','toggle','next'];
const idle={visible:false,playing:false,title:'',flash:''};
const center={alignItems:'center',justifyContent:'center'};
const dock={position:'absolute',right:18,marginRight:64,bottom:14,alignItems:'flex-end',maxWidth:'46%'};
const tray={...center,flexDirection:'row',gap:5,padding:5,borderRadius:42,
  backgroundColor:'#071529',borderWidth:1,borderColor:'#254764',borderTopColor:'#487490'};
const primary={...center,width:58,height:58,borderRadius:29,backgroundColor:'#57e9d5',
  borderWidth:2,borderTopColor:'#eefffc',borderColor:'#87fff3',borderBottomColor:'#229cac'};
const satellite={...center,width:48,height:48,borderRadius:24,backgroundColor:'#102e49',
  borderWidth:1,borderColor:'#214968',borderTopColor:'#397394'};
const glint={position:'absolute',top:5,left:13,width:13,height:4,borderRadius:4,
  backgroundColor:'#ffffff90',transform:[{rotate:'-20deg'}]};

function SymbolMark({action,playing}){
  const main=action==='toggle',color=main?'#081c35':'#bafbf5';
  const bar={width:main?6:4,height:main?21:17,borderRadius:3,backgroundColor:color};
  const triangle={borderTopWidth:main?12:9,borderBottomWidth:main?12:9,
    borderLeftWidth:main?19:14,borderColor:'transparent',borderLeftColor:color,marginLeft:main?4:0};
  return <View style={{...center,flexDirection:'row',gap:main?5:2,
    transform:[{scaleX:action==='previous'?-1:1}]}}>
    {main && playing?<View style={bar}/>:<View style={triangle}/>}
    {(!main || playing) && <View style={bar}/>}
  </View>;
}

export default function MediaControls({hidden,web,cuePlayback}){
  const [state,set]=useState(idle);
  const controls=useRef(null);
  useEffect(()=>{
    if(!media?.musicActive || !media.pressMediaKey) return;
    let generation=0,retry,flashTimer;
    const signal=value=>web?.current?.injectJavaScript('window.tabletMusic?.('+value+');true;');
    function cancel(){
      generation++;
      clearTimeout(retry);
      clearTimeout(flashTimer);
      controls.current=null;
      if(cuePlayback) cuePlayback.current=null;
    }
    function change(status){
      cancel();
      if(status!=='active'){
        signal(false);
        set(idle);
        return;
      }
      const id=generation;
      let request=0,confirmed=false,candidate=false;
      async function check(){
        const seq=++request;
        clearTimeout(retry);
        try{
          const playing=!!(await media.musicActive());
          if(id!==generation || seq!==request) return;
          // Require two positive observations before showing controls or
          // interrupting a reaction. Clear playback on the first negative.
          if(playing && !confirmed && !candidate){
            candidate=true;
            retry=setTimeout(check,450);
            return;
          }
          confirmed=playing;
          candidate=false;
          signal(playing);
          set(old=>playing ? (old.playing?old:{...idle,playing:true,visible:true}) : idle);
          retry=setTimeout(check,playing?600:1200);
          if(playing && media.spotifyTitle){
            const title=await media.spotifyTitle().catch(()=>'');
            if(id===generation && seq===request) set(old=>old.title===title?old:{...old,title});
          }
        }catch{
          if(id!==generation || seq!==request) return;
          confirmed=candidate=false;
          signal(false);
          set(idle);
          retry=setTimeout(check,2000);
        }
      }
      // Android counts WebView speech as music. Discard any poll already in
      // flight and sample again after the output buffer drains. The duration
      // timeout restores polling even if the WebView reloads mid-sentence.
      if(cuePlayback) cuePlayback.current=duration=>{
        candidate=false;
        request++;
        clearTimeout(retry);
        retry=setTimeout(check,duration>0?Math.min(duration+1500,15000):400);
      };
      controls.current=async action=>{
        if(AppState.currentState!=='active') return;
        clearTimeout(flashTimer);
        set(old=>({...old,flash:action}));
        flashTimer=setTimeout(()=>set(old=>({...old,flash:''})),320);
        try{
          await media.pressMediaKey(action);
          if(id!==generation) return;
          // Re-read Android after dispatch rather than guessing Spotify's state.
          request++;
          clearTimeout(retry);
          retry=setTimeout(check,180);
        }catch{ToastAndroid.show('Could not control playback',ToastAndroid.SHORT)}
      };
      check();
    }
    const subscription=AppState.addEventListener('change',change);
    change(AppState.currentState);
    return ()=>{cancel();subscription.remove()};
  },[web,cuePlayback]);
  if(hidden || !state.visible) return null;
  return <View style={dock} pointerEvents="box-none">
    {state.title && state.playing?<Text numberOfLines={1} ellipsizeMode="tail" style={{
      color:'#ccfff7',fontSize:15,fontWeight:'600',marginRight:9,marginBottom:7,
      textShadowColor:'#000',textShadowRadius:4}}>♫  {state.title}</Text>:null}
    <View style={tray}>
      {buttons.map(action=>{
        const main=action==='toggle',lit=state.flash===action;
        const label=main?(state.playing?'Pause':'Play'):action==='next'?'Next track':'Previous track';
        return <Pressable key={action} accessibilityRole="button" accessibilityLabel={label}
          onPress={()=>controls.current?.(action)}
          style={({pressed})=>[main?primary:satellite,(pressed || lit) && {
            backgroundColor:main?'#edfffa':'#197684',borderColor:'#aafff5',
            transform:[{scale:pressed ? .87 : .95}]}]}>
          <View style={glint}/>
          <SymbolMark action={action} playing={state.playing}/>
        </Pressable>;
      })}
    </View>
  </View>;
}
