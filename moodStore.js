import * as SecureStore from 'expo-secure-store';

const key='milo.mood.v1';
const fields=['happiness','energy','curiosity','affection'];
function parseRecord(value){
  const record=JSON.parse(value);
  if(!Number.isSafeInteger(record?.at) || record.at<0 ||
    !fields.every(k=>Number.isFinite(record[k]) && record[k]>=0 && record[k]<=100)) throw Error();
  return {at:record.at,...Object.fromEntries(fields.map(k=>[k,record[k]]))};
}

export function moodStore(store=SecureStore){
  // Serialize resets, writes and WebView reloads in arrival order.
  let pending=Promise.resolve();
  return (send,command)=>{
    pending=pending.then(async()=>{
      const reset=command==='reset';
      try{
        if(command===undefined){
          const value=await store.getItemAsync(key);
          send('loadPersonality',value===null?null:parseRecord(value),false);
          return;
        }
        if(reset) await store.deleteItemAsync(key);
        else await store.setItemAsync(key,JSON.stringify(parseRecord(command)));
        send('memoryResult',true,reset);
      }catch{
        if(command===undefined) send('loadPersonality',null,true);
        else send('memoryResult',false,reset);
      }
    });
    return pending;
  };
}
