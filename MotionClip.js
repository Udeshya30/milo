import {File} from 'expo-file-system';
import {telegram,videoBody} from './telegram';

// CameraView is muted before arming. Start recording immediately while the
// trigger photo uploads. Never upload an interrupted recording after disarm.
export async function motionClip(camera,run,signal){
  if(!camera || signal.aborted) return 'Video unavailable';
  const stop=()=>camera.stopRecording();
  signal.addEventListener('abort',stop);
  let file;
  try{
    const clip=await camera.recordAsync({maxDuration:run.duration||5,maxFileSize:Math.min(24000000,(run.duration||5)*1600000)});
    if(!clip?.uri) return 'No video';
    file=new File(clip.uri);
    if(signal.aborted) return 'Cancelled';
    const body=videoBody(run.chat.id,await file.bytes());
    if(signal.aborted) return 'Cancelled';
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel);
    try{
      await telegram(run.token,'sendVideo',body,controller);
      return 'Video sent';
    }catch{
      return 'Video upload failed';
    }finally{
      signal.removeEventListener('abort',cancel);
    }
  }catch{
    return 'Video capture failed';
  }finally{
    signal.removeEventListener('abort',stop);
    try{if(file?.exists) file.delete()}catch{console.warn('[Milo] Clip cache cleanup failed')}
  }
}
