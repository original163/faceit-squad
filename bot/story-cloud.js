import {createHash,createPrivateKey,randomBytes,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
export const site=process.env.STORY_SITE||'https://example.test';
export function createPublisher(pem,send=globalThis.fetch){
 const privateKey=createPrivateKey(pem),tickets=new Map();
 const seal=value=>sign('sha256',Buffer.from(value),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
 let availableUntil=0,timer,running=false;
 function schedule(ms){
  clearTimeout(timer);
  timer=setTimeout(sync,ms);
  timer.unref();
 }
 async function post(path,png){
  const time=String(Date.now()),hash=png?createHash('sha256').update(png).digest('hex'):'';
  const headers={'x-story-time':time,'x-story-sign':seal(time+':'+path+':'+hash)};
  if(hash){headers['x-story-hash']=hash;headers['Content-Type']='image/png'}
  const response=await send(site+path,{method:'POST',headers,body:png,redirect:'error',signal:AbortSignal.timeout(png?15000:6500)});
  if(!response.ok)throw Error('Story service HTTP '+response.status);
  return response;
 }
 async function sync(){
  if(running)return;
  running=true;
  try{
   for(const [id,ticket] of tickets)if(ticket.expires<=Date.now())tickets.delete(id);
   const {jobs}=await (await post('/sync')).json();
   if(!Array.isArray(jobs))throw Error('Unexpected story reply');
   availableUntil=Date.now()+85000;
   for(const id of jobs.filter(id=>tickets.has(id)).slice(0,4)){
    const ticket=tickets.get(id);
    if(ticket.expires<=Date.now())continue;
    try{
     const png=await ticket.render();
     if(ticket.expires>Date.now())await post('/upload/'+id,png);
     tickets.delete(id);
    }catch{console.warn('Story upload unavailable')}
   }
  }catch{availableUntil=0;console.warn('Story service unavailable, using PNG')}
  finally{running=false;schedule(!availableUntil?20000:tickets.size?3200:45000)}
 }
 function link(input){
  if(availableUntil<=Date.now())return;
  const expires=Date.now()+600000;
  const id=expires+'-'+randomBytes(24).toString('hex');
  if(tickets.size>=300)tickets.delete(tickets.keys().next().value);
  let cached=0;
  if(typeof input!=='function')for(const [k,v] of [...tickets].reverse())if((cached+=v.bytes)>44000000&&v.bytes)tickets.delete(k);
  tickets.set(id,{render:typeof input==='function'?input:()=>input,bytes:typeof input==='function'?0:input.length,expires});
  if(tickets.size===1&&!running)schedule(1100);
  return site+'/s/'+id+'/'+seal('open:'+id);
 }
 return {link,sync,close:()=>clearTimeout(timer)};
}
export function startPublisher(path){
 const publisher=createPublisher(readFileSync(path));
 void publisher.sync();
 return publisher;
}
