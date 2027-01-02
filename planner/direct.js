import {instructions} from './instructions.js';

function object(properties){
  return {type:'object',properties,required:Object.keys(properties),additionalProperties:false};
}
const optionalText={type:['string','null']};
const decision=object({
  action:{type:'string',enum:['add','remind','time','answer','hello','list','cancel','unsupported']},
  title:optionalText,text:optionalText,
  items:{type:'array',items:object({
    title:{type:'string'},
    when:{...optionalText,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$'},
    repeat:{type:'integer',enum:[0,1,7]}
  })}
});

export class AssistantError extends Error {}
const validKey=value=>/^sk-[A-Za-z0-9_-]{16,}$/.test(value) && !value.startsWith('sk-admin-');
export function provider(code){
  if(validKey(code)) return 'OpenAI';
  return /^https?:\/\//.test(code)?'Copilot':'Local commands';
}

export async function openAI(key,input,signal){
  if(!validKey(key)) throw new AssistantError('Paste a complete OpenAI API key for your project.');
  const test=input.ping===true;
  const model='gpt-5.4-nano';
  let response;
  try{
    response=await fetch('https://api.openai.com/v1/responses',{method:'POST',signal,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:JSON.stringify({
        model,store:false,
        instructions:test?'Return exactly {"ready":true} as JSON.':instructions+' Use null for unused title and text fields and [] for unused items. Preserve seconds for relative times.',
        input:test?'Connection test. Reply in JSON.':'Return JSON for this request:\n'+JSON.stringify(input),
        text:{format:{type:'json_schema',name:test?'connection':'milo_plan',strict:true,
          schema:test?object({ready:{type:'boolean'}}):decision}},
        max_output_tokens:test?64:3000
      })});
  }catch{
    throw new AssistantError('Could not reach OpenAI. Check your internet connection and retry.');
  }
  if(!response.ok){
    if(response.status===401) throw new AssistantError('OpenAI rejected this API key. Check it and try again.');
    if([403,404].includes(response.status)) throw new AssistantError('Check your OpenAI project permissions and access to '+model+'.');
    if(response.status===429){
      const data=await response.json().catch(()=>null);
      throw new AssistantError(data?.error?.code==='insufficient_quota'?
        'OpenAI API quota exhausted. Check billing and usage limits.':'OpenAI rate limit reached. Try again later.');
    }
    throw new AssistantError('OpenAI request failed (HTTP '+response.status+').');
  }
  try{
    const data=await response.json();
    if(data.status!=='completed') throw Error();
    const message=data.output.find(item=>item.type==='message' && item.role==='assistant');
    const result=JSON.parse(message.content.find(part=>part.type==='output_text').text);
    if(test?result.ready!==true:typeof result.action!=='string') throw Error();
    return result;
  }catch{throw new AssistantError('OpenAI did not return a complete answer. Try rephrasing your request.')}
}
