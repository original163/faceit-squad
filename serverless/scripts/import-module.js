import {api,kv} from 'sdk'
const permitted=/^original:(?:state:(?:(?:player|prefs|goal|screen|protected):[1-9]\d{0,15}|(?:team|weekly|shared):-[1-9]\d{0,15}|report-access)|identity:(?:user|group):-?[1-9]\d{0,15}|first:(?:legacy-)?[a-f0-9]{24}|metric:(?:0|[a-f0-9]{24}):\d{4}-\d{2}-\d{2}:(?:0|[a-f0-9]{24}):[A-Za-z]+:[A-Za-z0-9_]+|hour:\d{4}-\d{2}-\d{2}:\d{2}|legacy:shares:[a-f0-9]{24}:\d{4}-\d{2}-\d{2})$/
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
export default async function(input){
 if((await api.getMe()).username?.toLowerCase()!=='faceitoriginalbot')throw Error('Original only')
 if((await kv.get('original:mode',{consistent:true}))===true)throw Error('already live; migration disallowed')
 if(input.expectedKeys){
  if((await kv.get('original:migration:staging',{consistent:true}))!==true||!Array.isArray(input.expectedKeys)||input.expectedKeys.length>20000||!input.expectedKeys.every(k=>permitted.test(k)))throw Error('reconcile guard')
  const keys=new Set(input.expectedKeys);let cursor,removed=0,found=0
  do{const page=await kv.list({prefix:'original:',limit:1000,cursor});for(const k of page.keys)if(permitted.test(k)){if(!keys.has(k)){await kv.delete(k);removed++}else found++}cursor=page.cursor}while(cursor)
  return {found,removed,verified:found===keys.size}
 }
 if(!Array.isArray(input.entries)||input.entries.length>20)throw Error('batch')
 for(const e of input.entries){
  if(!permitted.test(e.key)||typeof e.value!=='string'&&typeof e.value!=='number'||e.ttl!==undefined&&(!Number.isInteger(e.ttl)||e.ttl<1||e.ttl>30*86400)||JSON.stringify(e.value).length>60000)throw Error('invalid migration entry')
 }
 const staged=input.replaceStaged===true&&(await kv.get('original:migration:staging',{consistent:true}))===true
 const keys=input.entries.map(e=>e.key),read=async()=>typeof kv.getMany==='function'?kv.getMany(keys,{consistent:true}):Promise.all(keys.map(k=>kv.get(k,{consistent:true})))
 const values=await read()
 let inserted=0,matched=0,replaced=0
 for(const [i,e] of input.entries.entries()){
  const before=values[i]
  if(equal(before,e.value)){matched++;continue}
  if(before!==null&&!staged)throw Error('migration conflict; no overwrite')
  const result=await kv.compareAndSwap(e.key,before,e.value,e.ttl?{ttl:e.ttl}:undefined)
  if(!result.ok)throw Error('migration compare failed')
  if(before===null)inserted++;else replaced++
 }
 const after=await read()
 if(!input.entries.every((e,i)=>equal(after[i],e.value)))throw Error('migration verification failed')
 return {inserted,matched,replaced,total:input.entries.length,verified:true}
}
