import * as SecureStore from 'expo-secure-store';

// One small encrypted entry per profile. These keys are independent of Telegram.
export function greetingStore(store=SecureStore){
  const profiles={};
  const slots=['Owner','Friend1','Friend2'];
  const key=slot=>'milo.greetings.v1.'+slot;
  const valid=value=>typeof value==='string' && /^[A-Za-z0-9+/]{1024}(?:\.[A-Za-z0-9+/]{512})?$/.test(value);
  let busy=false;
  async function sync(send,command){
    if(busy) return;
    busy=true;
    let message='';
    try{
      if(command===undefined){
        const entries=await Promise.all(slots.map(slot=>store.getItemAsync(key(slot))));
        entries.forEach((value,i)=>{
          if(valid(value)) profiles[slots[i]]=value;
          else delete profiles[slots[i]];
        });
      }else{
        const {slot,value}=JSON.parse(command);
        if(!slots.includes(slot)) throw Error();
        if(value===null){
          await store.deleteItemAsync(key(slot));
          delete profiles[slot];
          message='Profile deleted.';
        }else{
          if(!valid(value)) throw Error();
          await store.setItemAsync(key(slot),value);
          profiles[slot]=value;
          message='Saved on this device.';
        }
      }
      send(profiles,message);
    }catch{
      send(profiles,'Could not access saved greetings. Try again.');
    }finally{busy=false}
  }
  return sync;
}
