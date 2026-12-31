const {spawn}=require('node:child_process');
const server=require('../live/server.cjs')();
server.on('error',error=>console.warn('Live viewer port 8791 unavailable:',error.code));
server.listen(8791,'0.0.0.0');
const expo=spawn(process.execPath,[require.resolve('expo/bin/cli'),'start','--go',...process.argv.slice(2)],{stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>expo.kill(signal));
expo.on('exit',code=>process.exit(code??0));
