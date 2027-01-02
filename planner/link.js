import nacl from 'tweetnacl';
import {fromByteArray,toByteArray} from 'base64-js';

export function pairing(value){
  const [url,secret,...extra]=value.trim().split('#');
  const lan=/^http:\/\/(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+:8788$/;
  if(extra.length || !(lan.test(url)||/^https:\/\/[\w.-]+(:\d+)?$/.test(url)) ||
    !/^[a-zA-Z0-9+/]{43}=$/.test(secret)) throw Error('Paste the full pairing code from Milo’s server.');
  return {url:url+'/ask',key:toByteArray(secret)};
}
export function seal(data,key,nonce){
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  return fromByteArray(nonce)+'.'+fromByteArray(nacl.secretbox(bytes,nonce,key));
}
export function open(body,key){
  const [nonce,box,...extra]=body.split('.');
  if(extra.length||nonce.length!==32||!box) throw Error('Bad envelope');
  const bytes=nacl.secretbox.open(toByteArray(box),toByteArray(nonce),key);
  if(!bytes) throw Error('Invalid pairing');
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function sendRequest(code,payload,nonce,signal){
  const {url,key}=pairing(code);
  const id=fromByteArray(nonce);
  const response=await fetch(url,{method:'POST',signal,
    body:seal({id,at:Date.now(),payload},key,nonce)});
  if(!response.ok) throw Error('Assistant unavailable');
  const result=open(await response.text(),key);
  if(result.for!==id || !result.output) throw Error('Invalid response');
  return result.output;
}
