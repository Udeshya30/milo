import {createAudioPlayer} from 'expo-audio';
import {getDocumentAsync} from 'expo-document-picker';

// Keep only the current session's selection. The OS picker grants file access.
export function music(web,active){
  let tracks=[],position=0,player,subscription,volume=.55,duck=false,running=false;
  let timeout,picking=false,disposed=false;
  function display(label){
    const title=tracks[position]?.name || '';
    const state={label,title,playing:running && confirmed,volume:Math.round(volume*100)};
    web.current?.injectJavaScript('window.musicStatus('+JSON.stringify(state)+');true;');
  }
  function level(){
    if(player) player.volume=volume*(duck?.15:1);
  }
  function release(){
    clearTimeout(timeout);
    subscription?.remove();
    player?.remove();
    player=subscription=null;
    running=false;
  }
  function pause(){
    clearTimeout(timeout);
    running=false;
    duck=false;
    player?.pause();
    level();
    if(tracks.length) display('Paused');
  }
  function fail(){
    release();
    display('Cannot play file');
  }
  function play(){
    try{
      if(!player){
        const current=player=createAudioPlayer({uri:tracks[position].uri});
        subscription=current.addListener('playbackStatusUpdate',status=>{
          if(player!==current) return;
          if(status.didJustFinish){
            const advance=running && active.current && position+1<tracks.length;
            release();
            if(advance){position++;play()}
            else{position=0;display('Queue ended')}
          }else if(status.playing && running){
            clearTimeout(timeout);
            if(!confirmed){confirmed=true;display('Playing')}
          }else if(confirmed && running && status.playing===false){
            confirmed=false;
            display(status.isBuffering?'Buffering':'Paused');
          }
        });
      }
      confirmed=false;
      running=true;
      level();
      display('Starting');
      clearTimeout(timeout);
      timeout=setTimeout(fail,10000);
      player.play();
    }catch{fail()}
  }
  let confirmed=false;
  async function command(action){
    if(disposed) return;
    if(action==='duck' || action==='restore'){
      duck=action==='duck';
      level();
      return;
    }
    if(!active.current || picking) return;
    if(action==='choose'){
      picking=true;
      pause();
      try{
        const result=await getDocumentAsync({type:'audio/*',multiple:true,copyToCacheDirectory:true});
        if(disposed || result.canceled || !result.assets.length) return;
        release();
        tracks=result.assets;
        position=0;
        display(tracks.length+' selected');
      }catch{display('Picker unavailable')}
      finally{picking=false}
      return;
    }
    if(action==='sleep') return pause();
    if(!tracks.length) return display('Choose songs first');
    if(action==='pause') return pause();
    if(action==='louder'||action==='softer'){
      volume=Math.max(.05,Math.min(1,volume+(action==='louder'?.1:-.1)));
      level();
      return display(running?'Playing':'Paused');
    }
    if(action==='next'||action==='previous'){
      release();
      position=(position+(action==='next'?1:-1)+tracks.length)%tracks.length;
    }else if(action!=='play'||running) return;
    play();
  }
  return {command,pause,dispose(){disposed=true;release()}};
}
