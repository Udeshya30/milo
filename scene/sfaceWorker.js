// No camera or network access in this worker. Assets come from the local Expo bundle.
function sfaceWorker(){
  let ort,session;
  const urls=[];
  function moduleURL(bytes){
    const url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
    urls.push(url);
    return url;
  }
  async function extract(pixels){
    const channels=new Float32Array(3*112*112);
    for(let i=0;i<112*112;i++){
      channels[i]=pixels[i*4];
      channels[12544+i]=pixels[i*4+1];
      channels[25088+i]=pixels[i*4+2];
    }
    const input=new ort.Tensor('float32',channels,[1,3,112,112]);
    const result=await session.run({[session.inputNames[0]]:input});
    const output=result[session.outputNames[0]];
    const vector=Array.from(output.data);
    input.dispose();output.dispose();
    const length=Math.hypot(...vector);
    if(vector.length!==128 || !Number.isFinite(length) || length<1e-6) throw Error('Invalid embedding');
    return vector.map(v=>v/length);
  }
  self.onmessage=async({data})=>{
    try{
      if(data.assets){
        const [library,loader,wasm,model]=data.assets.map(parts=>{
          const binary=atob(parts.join(''));
          parts.length=0;
          const buffer=new Uint8Array(binary.length);
          for(let i=0;i<binary.length;i++) buffer[i]=binary.charCodeAt(i);
          return buffer;
        });
        ort=await import(moduleURL(library));
        ort.env.wasm.numThreads=1;
        const binary=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
        urls.push(binary);
        ort.env.wasm.wasmPaths={mjs:moduleURL(loader),wasm:binary};
        session=await ort.InferenceSession.create(model,{executionProviders:['wasm'],logSeverityLevel:3});
        const blank=new Uint8Array(112*112*4);
        await extract(blank);
        const start=performance.now();
        await extract(blank);
        postMessage({ready:true,elapsed:performance.now()-start});
        urls.forEach(url=>URL.revokeObjectURL(url));
        return;
      }
      const start=performance.now();
      const vector=await extract(data.pixels);
      postMessage({vector,elapsed:performance.now()-start});
    }catch(error){postMessage({error:String(error).slice(0,180)})}
  };
}
