import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {open,seal} from '../planner/link.js';

export function bridge(key,run){
  const seen=new Map();
  let busy=false;
  const server=createServer(async(req,res)=>{
    function fail(code){res.writeHead(code);res.end()}
    if(req.method!=='POST'||req.url!=='/ask') return fail(404);
    let body='';
    try{
      for await(const chunk of req){
        body+=chunk;
        if(body.length>24000) return fail(413);
      }
      const {id,at,payload}=open(body,key);
      const now=Date.now();
      for(const [k,expires] of seen) if(expires<now) seen.delete(k);
      if(id!==body.split('.')[0]||!Number.isFinite(at)||Math.abs(now-at)>120000||seen.has(id)) return fail(403);
      if(busy||seen.size>=30) return fail(429);
      seen.set(id,now+240000);
      if(payload?.ping===true) return respond({ready:true});
      if(typeof payload?.text!=='string'||!payload.text.trim()||payload.text.length>4096) return fail(400);
      function respond(output){
        res.setHeader('Cache-Control','no-store');
        res.end(seal({for:id,output},key,randomBytes(24)));
      }
      busy=true;
      try{respond(await run(payload))}
      catch{fail(502)}
      finally{busy=false}
    }catch{fail(403)}
  });
  server.requestTimeout=15000;
  server.maxConnections=12;
  return server;
}
