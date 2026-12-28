import {kv} from 'sdk'
import {eraseMetrics,collect} from './analytics.js'
export const prefix='original:state:'
export const storage={
 async get(k){const v=await kv.get(prefix+k,{consistent:true});return typeof v==='string'?v:undefined},
 async set(k,v){if(!v)return kv.delete(prefix+k);return kv.set(prefix+k,String(v),k.startsWith('draft:')?{ttl:600}:undefined)},
 async confirm(id,token){
  const key=prefix+'confirm:'+id
  if(token===null){await kv.delete(key);return}
  if(!token){const v=await this.nonce();await kv.set(key,v,{ttl:120});return v}
  if((await kv.get(key,{consistent:true}))!==token)return false
  if(!(await kv.compareAndSwap(key,token,'claimed',{ttl:120})).ok)return false
  const personal=['player:','prefs:','goal:','screen:','protected:','draft:feedback:','report:alerts:']
  for(const name of personal)await kv.delete(prefix+name+id)
  await kv.delete(prefix+'draft:'+id+':0:'+id)
  await kv.delete(prefix+'draft:rank:'+id)
  let cursor
  do{
   const page=await kv.list({prefix:prefix+'team:',cursor,limit:100})
   for(const k of page.keys){
    let done=false
    for(let i=0;i<5;i++){
     const before=await kv.get(k,{consistent:true})
     const roster=JSON.parse(before||'{}')
     if(!Object.hasOwn(roster,String(id))){done=true;break}
     delete roster[id]
     if((await kv.compareAndSwap(k,before,JSON.stringify(roster))).ok){done=true;break}
    }
    if(!done)throw Error('Could not update leaderboard')
   }
   cursor=page.cursor
  }while(cursor)
  for(const ns of ['original:export:','original:photo:','original:feedback-limit:'])for(const [k] of await collect(ns+id+':'))await kv.delete(k)
  await eraseMetrics(id)
  await kv.delete(key)
  return true
 },
 async nonce(){return (Number(await kv.incr('original:nonce',1)).toString(16).padStart(12,'0')).slice(-12)}
}
// Shared writes retain chat + user serialization. Public own-card reads are
// independent in groups and need only the caller's user lease.
export async function locked(chat,uid,job,{userOnly=false}={}){
 const keys=[...new Set([...(userOnly?[]:['original:lock:chat:'+chat]),'original:lock:user:'+uid])].sort()
 const held=[],token=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
 try{
  for(const key of keys){
   let result=await kv.compareAndSwap(key,null,token,{ttl:90})
   if(!result.ok){
    const value=result.value===undefined?await kv.get(key,{consistent:true}):result.value
    // New released markers may be claimed atomically. Do NOT take over the
    // older release: marker: an in-flight older worker may still delete it.
    if(value===null||typeof value==='string'&&value.startsWith('released:'))result=await kv.compareAndSwap(key,value,token,{ttl:90})
   }
   if(!result.ok)return false
   held.push(key)
  }
  await job();return true
 }finally{
  // No unconditional delete after CAS: if the marker expires while a network
  // call is in flight, a delete could otherwise remove another worker's lease.
  for(const key of held)try{await kv.compareAndSwap(key,token,'released:'+token,{ttl:2})}catch{}
 }
}
