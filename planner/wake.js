// Keep exact short commands available when free-form dictation owns the wake word.
export function spokenCommand(transcript,commands){
  const phrase=transcript.trim().toLowerCase().replace(/[.,!?]+/g,'')
    .replace(/^(?:(?:hi|hey|hello)\s+)?(?:milo|millo|meelo)\s+/,'').trim();
  for(const [action,phrases] of Object.entries(commands)){
    if(phrases.includes(phrase)) return {action,phrase};
  }
  return null;
}
