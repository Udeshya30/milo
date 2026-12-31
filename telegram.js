// Dedicated Telegram bot. Never include the bot URL or response body in errors.
export async function telegram(token,method,body,controller=new AbortController()){
  const timeout=setTimeout(()=>controller.abort(),method==='sendVideo'?60000:20000);
  try{
    const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
      method:'POST',body,signal:controller.signal
    });
    const data=await response.json().catch(()=>({}));
    if(data.ok) return data.result;
    if(response.status===401 || response.status===404) throw Error('Check the bot token');
    if(response.status===409) throw Error('Use a dedicated bot without a webhook');
    if(response.status===403) throw Error('Unblock the bot in Telegram');
    if(response.status===429) throw Error('Telegram rate limit · try later');
    if(/chat not found/i.test(data.description)) throw Error('Telegram chat not found · reconnect bot');
    if(response.status===400 && method==='sendPhoto') throw Error('Telegram rejected the photo');
    throw Error('Telegram request failed · HTTP '+response.status);
  }finally{clearTimeout(timeout)}
}

export function privateRecipient(updates,code){
  const matches=updates.map(u=>u.message).filter(m=>m?.chat?.type==='private' &&
    m.from?.id===m.chat.id && !m.from.is_bot && m.text?.trim()==='/start '+code);
  const chat=matches[0]?.chat;
  if(!chat || matches.some(m=>m.chat.id!==chat.id)) return null;
  return {id:chat.id,name:chat.username?'@'+chat.username:chat.first_name};
}

// Expo SDK 58 fetch reads bytes() for file parts. A URI alone is rejected.
export function photoBody(chatId,jpeg,caption='Milo · Motion detected'){
  if(!jpeg || jpeg[0]!==255 || jpeg[1]!==216) throw Error('Invalid JPEG');
  const body=new FormData();
  body.append('chat_id',String(chatId));
  body.append('caption',caption);
  body.append('photo',{name:'motion.jpg',type:'image/jpeg',bytes:async()=>jpeg});
  return body;
}

export function videoBody(chatId,mp4){
  if(!mp4 || mp4.length<12 || String.fromCharCode(...mp4.slice(4,8))!=='ftyp')
    throw Error('Invalid MP4');
  const body=new FormData();
  body.append('chat_id',String(chatId));
  body.append('caption','Milo · Motion clip');
  body.append('video',{name:'motion.mp4',type:'video/mp4',bytes:async()=>mp4});
  return body;
}
