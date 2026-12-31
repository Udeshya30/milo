// macOS local release signing. Never log the signing password or put it in a shell argument.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {homedir}=require('node:os');
process.umask(0o077);
const folder=path.join(homedir(),'.android','milo-release');
const file=path.join(folder,'milo.p12');
const service='com.milo.peteyes.release';
const alias='milo-release';
const credentials=['-s',service,'-a',alias];
const keytool=path.join(process.env.JAVA_HOME,'bin','keytool');
const signer=path.join(process.env.ANDROID_HOME,'build-tools','37.0.0','apksigner');
function password(){
  return execFileSync('/usr/bin/security',['find-generic-password',...credentials,'-w'],{encoding:'utf8'}).trim();
}
if(process.argv[2]==='--initialize'){
  fs.mkdirSync(folder,{recursive:true});
  if(fs.existsSync(file)) throw Error('Signing key already exists');
  const secret=randomBytes(32).toString('hex');
  execFileSync('/usr/bin/security',['-i'],{input:'add-generic-password -s '+service+' -a '+alias+' -w '+secret+'\n',stdio:['pipe','ignore','ignore']});
  if(password()!==secret) throw Error('Could not confirm Keychain storage');
  execFileSync(keytool,['-genkeypair','-alias',alias,'-keyalg','RSA','-keysize','3072','-validity','10000',
    '-storetype','PKCS12','-keystore',file,'-storepass:env','MILO_SIGNING_PASSWORD','-dname','CN=Milo Android Release'],
    {env:{...process.env,MILO_SIGNING_PASSWORD:secret}});
  console.info('Created release key',file);
}else{
  const input=process.argv[2]||'android/app/build/outputs/apk/release/app-release.apk';
  fs.mkdirSync('releases',{recursive:true});
  const output='releases/Milo-'+require('../app.json').expo.version+'.apk';
  execFileSync(signer,['sign','--ks',file,'--ks-key-alias',alias,'--ks-pass','stdin','--out',output,input],
    {input:password()+'\n'});
  execFileSync(signer,['verify','--print-certs',output],{stdio:'inherit'});
  console.info('Verified',output);
}
