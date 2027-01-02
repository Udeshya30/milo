import {instructions} from '../planner/instructions.js';
import {CopilotClient,RuntimeConnection} from '@microsoft/copilot-sdk';
import {homedir,networkInterfaces} from 'node:os';
import {join} from 'node:path';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {bridge} from './bridge.js';

const dir=join(homedir(),'.milo-assistant');
await mkdir(dir,{recursive:true,mode:0o700});
async function setting(name,initial){
  const file=join(dir,name);
  try{await writeFile(file,initial,{flag:'wx',mode:0o600})}
  catch(e){if(e.code!=='EEXIST') throw e}
  return readFile(file,'utf8');
}
const token=parseEnv(await setting('.env','COPILOT_GITHUB_TOKEN=\n')).COPILOT_GITHUB_TOKEN?.trim();
if(!token){
  console.log('Set COPILOT_GITHUB_TOKEN in '+join(dir,'.env')+' and start again.');
  process.exit(1);
}
const secret=(await setting('pairing',randomBytes(32).toString('base64'))).trim();
const runtimeDir=join(dir,'runtime');
await mkdir(runtimeDir,{recursive:true,mode:0o700});
const client=new CopilotClient({mode:'empty',
  runtime:RuntimeConnection.forSpawnedStdio({baseDirectory:runtimeDir}),
  github:{token,useLoggedInUser:false}});
async function run(input){
  const session=await client.createSession({model:'auto',tools:{availableTools:[]},
    permissions:{onRequest:async()=>({kind:'denied-by-rules'})}});
  try{
    const reply=await session.sendAndWait({prompt:instructions+'\nInput: '+JSON.stringify(input)},45000);
    return JSON.parse(reply.data.content.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));
  }finally{await session.disconnect()}
}
const server=bridge(Buffer.from(secret,'base64'),run);
server.listen(8788,'0.0.0.0',()=>{
  console.log('Private Milo pairing code · paste in My plan → AI settings');
  for(const addr of Object.values(networkInterfaces()).flat()){
    if(/^((192\.168|172\.(1[6-9]|2\d|3[01]))\.|10\.)/.test(addr.address))
      console.log('http://'+addr.address+':8788#'+secret);
  }
});
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{
  server.close();
  await client.stop();
  process.exit();
});
