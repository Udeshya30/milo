import React,{useEffect,useRef,useState} from 'react';
import {Modal,View,Text,TextInput,Pressable,ScrollView} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {getRandomBytes} from 'expo-crypto';
import {configurationLock} from './configurationLock';

const lock=configurationLock(SecureStore,getRandomBytes);
const titles={create:'Set a configuration password',unlock:'Unlock configuration',change:'Change password'};
const empty={password:'',current:'',repeat:''};

export default function ConfigurationPassword({control,active,onUnlock}){
  const [mode,setMode]=useState(null);
  const [fields,setFields]=useState(empty);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const generation=useRef(0);
  function cancel(){
    generation.current++;
    setMode(null);setFields(empty);setError('');setBusy(false);
  }
  async function request(change=false){
    const id=++generation.current;
    setFields(empty);setError('');setBusy(false);
    try{
      const exists=await lock.configured();
      if(active.current && generation.current===id) setMode(exists?(change?'change':'unlock'):'create');
    }catch{
      if(active.current && generation.current===id) setMode('unavailable');
    }
  }
  control.current={request,cancel};
  useEffect(()=>()=>{generation.current++},[]);
  async function submit(){
    if(busy || !mode || mode==='unavailable') return;
    const id=generation.current;
    const valid=()=>active.current && id===generation.current;
    setBusy(true);setError('');
    try{
      const failure=await lock.verify({mode,...fields},valid);
      if(!valid()) return;
      if(failure){setError(failure);setBusy(false);return}
      cancel();
      onUnlock();
    }catch{
      if(valid()){setError('Could not access secure storage. Try again.');setBusy(false)}
    }
  }
  const inputs=mode==='unlock'?['password']:mode==='change'?['current','password','repeat']:['password','repeat'];
  return <Modal visible={!!mode} transparent onRequestClose={cancel} supportedOrientations={['landscape']}>
    <View style={{flex:1,backgroundColor:'#000d',justifyContent:'center',alignItems:'center'}}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{width:'86%',maxWidth:438,maxHeight:'95%',borderRadius:22,backgroundColor:'#101d29'}}
        contentContainerStyle={{padding:22,gap:12}}>
        <Text style={{color:'#79e9d4',fontWeight:'700',letterSpacing:3}}>MILO</Text>
        <Text style={{color:'white',fontWeight:'700',fontSize:22}}>{titles[mode]||'Secure storage unavailable'}</Text>
        {mode==='create' && <Text style={{color:'#b1c7db'}}>Choose at least 8 characters. Keep a copy somewhere safe. There is no recovery code.</Text>}
        {mode!=='unavailable' && inputs.map((name,i)=>{
          const label=name==='current'?'Current password':name==='repeat'?'Confirm password':mode==='unlock'?'Password':'New password';
          return <TextInput key={name} secureTextEntry autoCorrect={false} autoCapitalize="none" autoComplete="off"
            accessibilityLabel={label} placeholder={label} placeholderTextColor="#92a8bb" editable={!busy}
            value={fields[name]} onChangeText={v=>setFields(old=>({...old,[name]:v}))}
            onSubmitEditing={i===inputs.length-1?submit:undefined}
            style={{backgroundColor:'#07121c',color:'white',padding:13,fontSize:17,borderRadius:12}}/>;
        })}
        {!!error && <Text accessibilityLiveRegion="polite" style={{color:'#ffb997'}}>{error}</Text>}
        <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
          <Pressable onPress={cancel} style={{padding:12}}><Text style={{color:'#c4daeb'}}>Cancel</Text></Pressable>
          {mode!=='unavailable' && <Pressable disabled={busy} onPress={submit} style={{backgroundColor:'#79e9d4',padding:14,borderRadius:12}}>
            <Text style={{fontWeight:'700',color:'#051723'}}>{busy?'Please wait…':mode==='unlock'?'Unlock':'Save password'}</Text>
          </Pressable>}
        </View>
      </ScrollView>
    </View>
  </Modal>;
}
