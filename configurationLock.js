import bcrypt from 'bcryptjs';

const key='milo.configuration.v1';
// Initial password is 'test'. Only an absent record uses this verifier.
const initialHash='$2b$10$Idz2mEch63jtp8iGq57ljeu.P9JQNduWbrbfdN0ofJMjeBXYAopjG';
export function configurationLock(store,randomBytes){
  bcrypt.setRandomFallback(n=>Array.from(randomBytes(n)));
  let checking=false;
  async function read(){
    const saved=await store.getItemAsync(key);
    if(saved===null) return {hash:initialHash};
    const record=JSON.parse(saved);
    if(!record?.hash) throw Error('Invalid lock record');
    return record;
  }
  async function verify({mode,current,password,repeat},valid){
    if(checking) return 'Please wait';
    checking=true;
    try{
      const saved=await read();
      if(!valid()) return 'Cancelled';
      if(mode!=='unlock' && mode!=='change') return 'Invalid password request.';
      if(saved.until>Date.now()) return 'Try again in '+Math.ceil((saved.until-Date.now())/1000)+' seconds.';
      const matches=await bcrypt.compare(mode==='change'?current:password,saved.hash);
      if(!valid()) return 'Cancelled';
      if(!matches){
        const failures=(saved.failures||0)+1;
        const wait=failures>=5?30000:0;
        await store.setItemAsync(key,JSON.stringify({hash:saved.hash,failures,until:Date.now()+wait}));
        return wait?'Too many attempts. Wait 30 seconds.':'Incorrect password.';
      }
      let hash=saved.hash;
      if(mode!=='unlock'){
        if(password.trim().length<8) return 'Use at least 8 characters.';
        if(bcrypt.truncates(password)) return 'Password exceeds 72 bytes.';
        if(password!==repeat) return 'Passwords do not match.';
        hash=await bcrypt.hash(password,10);
      }
      if(!valid()) return 'Cancelled';
      if(mode!=='unlock' || saved.failures) await store.setItemAsync(key,JSON.stringify({hash}));
      return null;
    }finally{checking=false}
  }
  return {verify};
}
