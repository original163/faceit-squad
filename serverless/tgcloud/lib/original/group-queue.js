import {tasks,kv} from 'sdk'
import {groupInteractiveRequest} from './group-interactive.js'
const group=m=>['group','supergroup'].includes(m?.chat?.type)&&Number.isSafeInteger(m.chat.id)&&m.chat.id<0
const human=u=>Number.isSafeInteger(u?.id)&&u.id>0&&!u.is_bot
const callback=/^(?:d:0:(?:gmine|gform|gmaps|gbadges|gcompare|gtop|top|member)|g:\d+:[a-z]+\d{0,2}(?::\d+)?)$/
const chat=c=>({id:c?.id,type:c?.type})
const user=u=>u?{id:u.id,is_bot:!!u.is_bot,...(typeof u.language_code==='string'?{language_code:u.language_code.slice(0,20)}:{})}:undefined
const unsafe=m=>Object.fromEntries(['forward_origin','forward_from','forward_from_chat','forward_sender_name','via_bot','sender_chat','is_automatic_forward'].filter(k=>m?.[k]).map(k=>[k,true]))
const source=m=>m?{chat:chat(m.chat),message_id:m.message_id,from:user(m.from),...unsafe(m)}:undefined
// Only explicit interactive requests enter the task queue. Do not copy group
// conversation, quoted text, user names, photos, or unrelated reply markup.
export function groupJob(update,now=Date.now()){
 if(!update||typeof update!=='object'||Array.isArray(update)||!!update.message===!!update.callback_query)return null
 const cb=update.callback_query,m=cb?cb.message:update.message
 if(!group(m)||!human(cb?cb.from:m.from)||!Number.isSafeInteger(m.message_id)||m.message_id<=0)return null
 if(m.is_topic_message&&(!Number.isSafeInteger(m.message_thread_id)||m.message_thread_id<1))return null
 const base={chat:chat(m.chat),message_id:m.message_id,...(m.is_topic_message?{is_topic_message:true,message_thread_id:m.message_thread_id}:{})}
 if(cb){
  if(typeof cb.data!=='string'||cb.data.length>64||typeof cb.id!=='string'||!/^[-_A-Za-z0-9]{1,106}$/.test(cb.id)||!callback.test(cb.data||''))return null
  // The only markup-dependent action is the single-button leaderboard recap.
  const rows=m.reply_markup?.inline_keyboard
  if(rows!==undefined&&(!Array.isArray(rows)||rows.some(row=>!Array.isArray(row))))return null
  const buttons=cb.data==='d:0:top'&&rows?.length===1&&rows[0].length===1&&rows[0][0]?.callback_data==='d:0:top'
   ?[[{callback_data:'d:0:top'}]]:null
  return {at:now,key:'cb:'+cb.id,update:{callback_query:{id:cb.id,from:user(cb.from),data:cb.data,message:{...base,...(Array.isArray(m.photo)&&m.photo.length?{photo:[{}]}:{}),...(buttons?{reply_markup:{inline_keyboard:buttons}}:{})}}}}
 }
 if(typeof m.text!=='string'||m.text.length>128)return null
 const request=groupInteractiveRequest(m)
 if(!request)return null
 return {at:now,key:'msg:'+m.chat.id+':'+m.message_id,update:{message:{...base,from:user(m.from),text:m.text.trim(),...(m.reply_to_message&&['duel','friend','badsource'].includes(request.op)?{reply_to_message:source(m.reply_to_message)}:{})}}}
}
export async function enqueueGroup(update){
 // Do not pass malformed interactive payloads to the synchronous fallback.
 const cb=update?.callback_query,m=cb?.message??update?.message
 if(['group','supergroup'].includes(m?.chat?.type)){
  if(!group(m)||!Number.isSafeInteger(m.message_id)||m.message_id<=0)return true
  if(m.is_topic_message&&(!Number.isSafeInteger(m.message_thread_id)||m.message_thread_id<=0))return true
  if(cb&&(!human(cb.from)||typeof cb.data!=='string'||typeof cb.id!=='string'))return true
  if(!cb&&m.text!==undefined&&typeof m.text!=='string')return true
 }
 const job=groupJob(update)
 if(!job)return group(m)&&(cb?callback.test(cb.data):!!groupInteractiveRequest(m))
 await tasks.enqueue('originalGroupCard',job)
 return true
}
export async function executeGroup(job,run,now=Date.now()){
 if(!job||!Number.isSafeInteger(job.at)||now-job.at>120000||job.at>now+5000)return false
 const verified=groupJob(job.update,job.at)
 if(!verified||verified.key!==job.key)return false
 // At most one execution per Telegram message/callback, even if delivered twice.
 const key='original:group-job:'+verified.key
 const retry=job.retry===1
 if(job.retry!==undefined&&!retry)return false
 if(!(await kv.compareAndSwap(key,retry?'waiting':null,true,{ttl:600})).ok)return false
 const done=await run(verified.update)
 // Only an explicit lease miss proves the delivery never began. Never retry
 // an exception, callback, or an ambiguous Telegram response.
 if(done===false&&verified.update.message&&!retry&&now-job.at<115000){
  if((await kv.compareAndSwap(key,true,'waiting',{ttl:600})).ok)
   await tasks.enqueue('originalGroupCard',{...verified,retry:1},{delay:2})
 }
 return done!==false
}
