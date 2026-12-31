// Camera frames are opaque. Encode only RGB and reuse the 12-bit lookup table
// and output buffer instead of allocating a new string per pixel on Hermes.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const pairs=Array.from({length:4096},(_,i)=>alphabet[i>>6]+alphabet[i&63]);
export function rgbEncoder(pixelCount){
  const output=new Array(pixelCount*2);
  return rgba=>{
    for(let i=0,j=0;i<rgba.length;i+=4){
      const green=rgba[i+1];
      output[j++]=pairs[(rgba[i]<<4)|(green>>4)];
      output[j++]=pairs[((green&15)<<8)|rgba[i+2]];
    }
    return output.join('');
  };
}
