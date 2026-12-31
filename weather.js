import * as SecureStore from 'expo-secure-store';
import {requireOptionalNativeModule} from 'expo';

const preferenceKey='milo.display.v1';
const defaults={clock:true,date:true,battery:true,weather:true,reactions:true};
const period=15*60*1000;
function coordinates({latitude,longitude}){
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180) throw Error();
  return {latitude:+latitude.toFixed(2),longitude:+longitude.toFixed(2)};
}
function forecast(current){
  if(!Number.isFinite(current?.temperature_2m)||!Number.isInteger(current.weather_code)) throw Error();
  const {temperature_2m:temp,weather_code:code,is_day:day}=current;
  const sky=code>=95?'Storm':code>=85 || (code>=71 && code<=77)?'Snow':
    code>=51?'Rain':code>=45?'Fog':code===3?'Cloud':code>0?'Partly':day?'Sun':'Moon';
  const mood=sky==='Storm'?'Storm':temp<=5 || sky==='Snow'?'Cold':temp>=33?'Hot':sky;
  return {temperature:Math.round(temp),sky,mood,day:!!day};
}
async function requestJSON(url){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(url,{signal:controller.signal});
    if(!response.ok) throw Error();
    return await response.json();
  }finally{clearTimeout(timeout)}
}
async function locate(prompt){
  if(!requireOptionalNativeModule('ExpoLocation')) throw Error();
  const location=require('expo-location');
  const permission=await (prompt?location.requestForegroundPermissionsAsync():location.getForegroundPermissionsAsync());
  if(!permission.granted) throw Error('permission');
  const recent=await location.getLastKnownPositionAsync({maxAge:period}).catch(()=>null);
  if(recent) return coordinates(recent.coords);
  let timeout;
  try{
    const fix=await Promise.race([
      location.getCurrentPositionAsync({accuracy:location.Accuracy.Low}),
      new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error()),15000)})
    ]);
    return coordinates(fix.coords);
  }finally{clearTimeout(timeout)}
}

export function weatherService(send,store=SecureStore,request=requestJSON,position=locate){
  let weatherState='',askOnce=false,deviceSetup=false;
  let prefs={...defaults},place=null,reading=null,message='',results=[],warning='';
  let active=false,loaded=false,disposed=false,revision=0,searchId=0,next=0,timer,writes=Promise.resolve();
  function render(){
    if(!disposed && loaded) send({prefs,place:place?.label,reading,message,warning,weatherState,results:results.map(x=>x.label)});
  }
  function save(){
    const value=JSON.stringify({prefs,place,deviceSetup});
    writes=writes.then(()=>store.setItemAsync(preferenceKey,value)).then(()=>{
      if(warning){warning='';render()}
    }).catch(()=>{warning='Display settings could not be saved.';render()});
  }
  function schedule(){
    clearTimeout(timer);
    if(!loaded || !active || !prefs.weather || !place || disposed) return;
    timer=setTimeout(()=>refresh(),Math.max(0,next-Date.now()));
  }
  async function refresh(prompt=false){
    clearTimeout(timer);
    if(!loaded || !active || !prefs.weather || !place || disposed) return;
    const id=++revision;
    let finding=place.device;
    if(finding && askOnce){
      prompt=true;
      askOnce=false;
      deviceSetup=true;
      save();
    }
    weatherState='loading';
    message=finding?'Finding location…':'Updating weather…';
    render();
    try{
      const point=coordinates(finding?await position(prompt):place);
      if(id!==revision) return;
      finding=false;
      const data=await request('https://api.open-meteo.com/v1/forecast?latitude='+point.latitude+
        '&longitude='+point.longitude+'&current=temperature_2m,weather_code,is_day&temperature_unit=celsius');
      if(id!==revision) return;
      reading={...forecast(data.current),at:Date.now()};
      weatherState='ready';
      message='';
      next=Date.now()+period;
    }catch(error){
      if(id!==revision) return;
      weatherState=finding?(error.message==='permission'?'permission':'location'):'offline';
      message=finding?'Location unavailable. Allow location or choose a city.':'Weather unavailable. Retrying in 1 minute.';
      reading=null;
      next=Date.now()+60000;
    }
    render();schedule();
  }
  async function search(query){
    const id=++searchId;
    results=[];
    if(query.length<2 || query.length>80){message='Type a city name.';render();return}
    message='Searching cities…';render();
    try{
      const data=await request('https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&name='+encodeURIComponent(query));
      if(id!==searchId) return;
      results=(data.results||[]).slice(0,5).map(city=>({...coordinates(city),
        label:[...new Set([city.name,city.admin1,city.country].filter(Boolean))].join(', ')}));
      message=results.length?'Choose a city below.':'No city found. Try another spelling.';
    }catch{if(id===searchId) message='City search failed. Check your connection.'}
    render();
  }
  async function load(){
    if(loaded){render();return}
    try{
      const value=JSON.parse(await store.getItemAsync(preferenceKey));
      for(const key in defaults) if(typeof value?.prefs?.[key]==='boolean') prefs[key]=value.prefs[key];
      deviceSetup=!!value?.deviceSetup;
      if(value?.place) place=value.place.device?{device:true,label:'Device location'}:
        {...coordinates(value.place),label:String(value.place.label)};
      if(!deviceSetup && !place && prefs.weather){
        place={device:true,label:'Device location'};
        askOnce=true;
      }
    }catch{warning='Could not restore display settings.'}
    loaded=true;render();schedule();
  }
  function command(action){
    if(!loaded || disposed) return;
    if(action.startsWith('search:')) return search(action.slice(7).trim());
    if(action==='refresh') return refresh();
    if(Object.prototype.hasOwnProperty.call(defaults,action)){
      prefs[action]=!prefs[action];
      if(action==='weather'){
        revision++;
        if(!prefs.weather){message='';reading=null}
        next=0;schedule();
      }
      save();render();return;
    }
    if(action==='device') place={device:true,label:'Device location'};
    else if(action==='clear') place=null;
    else if(/^city:[0-4]$/.test(action) && results[Number(action.slice(5))]) place=results[Number(action.slice(5))];
    else return;
    deviceSetup=true;askOnce=false;
    revision++;searchId++;results=[];reading=null;message='';next=0;
    if(place) prefs.weather=true;
    save();render();refresh(action==='device');
  }
  return {load,command,active(value){
    active=value;
    if(!value){revision++;clearTimeout(timer)}
    else{render();schedule()}
  },dispose(){disposed=true;revision++;searchId++;clearTimeout(timer)}};
}
