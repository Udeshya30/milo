// This server pairs browsers with tablets. Only WebRTC signaling passes through it.
const http=require('node:http');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs');
const WebSocket=require('ws');

function liveServer(){
  const files=new Map([['/', ['text/html',fs.readFileSync(__dirname+'/index.html')]],
    ['/viewer.js',['text/javascript',fs.readFileSync(__dirname+'/viewer.js')]]]);
  const server=http.createServer((req,res)=>{
    const file=files.get(req.url);
    if(!file || req.method!=='GET'){res.writeHead(404);res.end();return}
    res.writeHead(200,{
      'Content-Type':file[0]+'; charset=utf-8','Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; media-src blob:; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=()'
    });
    res.end(file[1]);
  });
  const rooms=new Map();
  const sockets=new WebSocket.Server({server,path:'/connect',maxPayload:65536,perMessageDeflate:false});
  sockets.on('connection',(socket,req)=>{
    const browser=req.headers.origin;
    if(sockets.clients.size>32 || (browser && !['http://','https://'].some(p=>browser===p+req.headers.host))){
      socket.close();return;
    }
    let room,role,relayed=false;
    const hello=setTimeout(()=>socket.terminate(),8000);
    function end(){
      clearTimeout(hello);
      if(!room || room.closed) return;
      room.closed=true;
      clearTimeout(room.timer);
      rooms.delete(room.id);
      for(const peer of [room.host,room.viewer]) if(peer?.readyState===1) peer.close();
    }
    socket.on('error',end);
    socket.on('close',end);
    socket.on('message',raw=>{
      try{
        const msg=JSON.parse(raw);
        if(!room){
          clearTimeout(hello);
          if(msg.type==='host'){
            const id=randomBytes(24).toString('hex');
            room={host:socket,id,timer:setTimeout(end,120000)};
            role='host';
            rooms.set(id,room);
            socket.send(JSON.stringify({type:'ready',id}));
          }else if(msg.type==='join' && rooms.has(msg.id)){
            role='viewer';
            room=rooms.get(msg.id);
            rooms.delete(msg.id);
            room.viewer=socket;
            clearTimeout(room.timer);
            room.timer=setTimeout(end,600000);
            socket.send('{"type":"joined"}');
            room.host.send('{"type":"joined"}');
          }else socket.close();
          return;
        }
        const receiver=role==='host'?room.viewer:room.host;
        const type=role==='host'?'answer':'offer';
        if(relayed || receiver?.readyState!==1 || msg.type!==type || typeof msg.sdp!=='string') return end();
        relayed=true;
        receiver.send(JSON.stringify({type,sdp:msg.sdp}));
      }catch{socket.close()}
    });
  });
  return server;
}
module.exports=liveServer;
if(require.main===module) liveServer().listen(8791,'0.0.0.0',()=>console.log('Milo live viewer listening on port 8791'));
