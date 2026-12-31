// Android can pause charging while the cable is still connected.
export function watchCharging(battery,onReaction,onStatus,onLow){
  const {UNPLUGGED,CHARGING,FULL,NOT_CHARGING}=battery.BatteryState;
  let previous,level,low,fullSeen=false,revision=0,levelRevision=0,disposed=false;
  function updateLow(){
    const next=previous===UNPLUGGED && level!==undefined && level<.15;
    if(next!==low){low=next;onLow(low)}
  }
  function markFull(){
    if(!fullSeen) onReaction('Full');
    fullSeen=true;
  }
  function readLevel(){
    const id=++levelRevision;
    battery.getBatteryLevelAsync().then(value=>{
      if(disposed || id!==levelRevision || !Number.isFinite(value) || value<0 || value>1) return;
      const rising=level!==undefined && level<1;
      level=value;
      updateLow();
      if(previous!==undefined && previous!==UNPLUGGED && value===1){
        if(rising) markFull();
        else fullSeen=true;
      }
    }).catch(()=>{});
  }
  function update(state){
    if(disposed || ![UNPLUGGED,CHARGING,FULL,NOT_CHARGING].includes(state)) return;
    revision++;
    if(previous===state) return;
    const from=previous;
    previous=state;
    onStatus(state===UNPLUGGED ? null : state===FULL ? 'Full' :
      state===NOT_CHARGING ? 'Paused' : 'Charging');
    updateLow();
    if(from===undefined){
      fullSeen=state===FULL;
    }else if(state===UNPLUGGED){
      fullSeen=false;
      onReaction('Unplug');
    }else if(from===UNPLUGGED){
      fullSeen=state===FULL || level===1;
      onReaction('Charge');
    }else if(state===FULL) markFull();
    readLevel();
  }
  const listener=battery.addBatteryStateListener(({batteryState})=>update(batteryState));
  const levels=battery.addBatteryLevelListener(readLevel);
  function refresh(){
    const id=++revision;
    battery.getBatteryStateAsync().then(state=>{
      if(disposed || id!==revision) return;
      if(state===previous) readLevel();
      else update(state);
    }).catch(()=>{});
  }
  refresh();
  return {refresh,remove(){disposed=true;listener.remove();levels.remove()}};
}
