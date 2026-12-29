import {api,kv,tasks,InputFile} from 'sdk'
import {render} from './visual.js'
import {record} from './analytics.js'
import {trace,status} from '../trace.js'
import {imageCaption} from './transport.js'

// The delivery deadline and storage retention have different purposes.
// No chat/user lease is acquired by either of these tasks.
const delay=12,ttl=600
const revision=({chat,mid})=>'original:group-image:'+chat+':'+mid
const snapshot=token=>'original:group-image-job:'+token
const receipt=token=>'original:group-watch:'+token
const read=key=>kv.get(key,{consistent:true})
const valid=n=>Number.isSafeInteger(n)&&n>0
const tokenOK=t=>typeof t==='string'&&/^[a-z0-9]{6,14}-[a-z0-9]{1,16}$/.test(t)
const validTarget=p=>Number.isSafeInteger(p?.chat)&&p.chat<0&&valid(p?.mid)&&['ru','en'].includes(p.lang)&&tokenOK(p.token)
const change=async(p,from,to)=>(await kv.compareAndSwap(revision(p),from+p.token,to+p.token,{ttl})).ok

// A stale button cannot start a second upload for a pending revision.
export async function cardStatus(chat,mid,token){
 if(!tokenOK(token))return 'legacy'
 const value=await read(revision({chat,mid}))
 if(value==='done:'+token)return 'done'
 if(value==='error:'+token)return 'error'
 return 'busy'
}

async function errorEdit(p,text){
 const ru=p.lang==='ru'
 const buttons=[{text:ru?'Открыть в личке':'Open privately',url:'https://t.me/FaceitOriginalBot?start=card'}]
 if(p.retry)buttons.unshift({text:ru?'Повторить':'Retry',callback_data:p.retry})
 const target={chat_id:p.chat,message_id:p.mid,reply_markup:{inline_keyboard:[buttons]}}
 const notice=text||(ru?'Не удалось подготовить карточку. Попробуйте ещё раз.':'Could not prepare the card. Please try again.')
 // Never send a replacement. For an original text loader this method also
 // cannot overwrite a photo that arrived without an SDK acknowledgement.
 if(p.photo)return api.editMessageCaption({...target,caption:notice})
 return api.editMessageText({...target,text:notice})
}
export async function failPhoto(p,text){
 if(!validTarget(p))return false
 for(const from of ['pending:','upload:']){
  if(!await change(p,from,'error:'))continue
  try{
   const result=await errorEdit(p,text)
   if(result?.chat?.id!==p.chat||result.message_id!==p.mid)throw Error('unconfirmed error edit')
   return true
  }catch(e){
   // A definite refusal can be retried by the already scheduled watchdog.
   await change(p,'error:',from)
   throw e
  }
 }
 return false
}
export async function armPhoto(target){
 const token=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)
 const p={...target,token,at:Date.now()}
 if(!validTarget(p))throw Error('invalid group target')
 try{
  await kv.set(receipt(token),JSON.stringify(p),{ttl})
  await kv.set(revision(p),'pending:'+token,{ttl})
  await tasks.enqueue('originalGroupPhoto',{token,watch:true},{delay})
  return p
 }catch{
  await errorEdit({...p,retry:null})
  return null
 }
}

// Queue only an opaque token. The short-lived model contains public render
// data, never the incoming Telegram message, image bytes, or private settings.
export async function queuePhoto({target:p,visual,markup},uid,event){
 if(await read(revision(p))!=='pending:'+p.token)return false
 await kv.set(snapshot(p.token),JSON.stringify({visual,markup,uid,event}),{ttl:60})
 await tasks.enqueue('originalGroupPhoto',{token:p.token})
 return true
}

export async function upgradePhoto(input){
 const token=input?.token
 if(!tokenOK(token)||input.watch!==undefined&&input.watch!==true)return false
 let p
 try{p=JSON.parse(await read(receipt(token))||'null')}catch{return false}
 if(!validTarget(p)||p.token!==token||!valid(p.at)||p.at>Date.now()+5000)return false
 const tr=trace(input.watch?'group.watch':'group.photo')
 await tr.begin()
 try{
  if(input.watch||Date.now()-p.at>=delay*1000){
   tr.stage('photo.watch')
   const changed=await failPhoto(p)
   tr.log('group.stage',{stage:changed?'watch.errorShown':'watch.skip'})
   return changed
  }
  if(await read(revision(p))!=='pending:'+token)return false
  const raw=await read(snapshot(token))
  if(typeof raw!=='string'||!(await kv.compareAndSwap(snapshot(token),raw,true,{ttl:60})).ok)return false
  const {visual,markup,uid,event}=JSON.parse(raw)
  if(!Array.isArray(visual?.players)||!visual.players.length||!Array.isArray(markup?.inline_keyboard))return await failPhoto(p)
  tr.stage('render')
  tr.log('group.stage',{stage:'render'})
  await tr.save()
  const bytes=await render(visual,p.lang,tr)
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>10000000)throw Error('invalid image')
  const media={type:'photo',media:new InputFile(bytes,'faceit.png',{type:'image/png'}),caption:imageCaption(visual,p.lang)}
  tr.stage('photo.edit')
  tr.log('group.stage',{stage:'photo.edit',size:bytes.length})
  await tr.save()
  if(Date.now()-p.at>=delay*1000)return await failPhoto(p)
  if(!await change(p,'pending:','upload:'))return false
  // No KV await between this console event and the Bot API call.
  tr.log('group.stage',{stage:'photo.call'})
  // Only an edit, with no thread, reply or notification fields.
  const result=await api.editMessageMedia({chat_id:p.chat,message_id:p.mid,media,reply_markup:markup})
  tr.log('group.stage',{stage:'photo.returned'})
  if(result?.chat?.id!==p.chat||result.message_id!==p.mid||!Array.isArray(result.photo)||
     !result.photo.some(size=>typeof size?.file_id==='string'&&size.file_id.length>0))throw Error('unconfirmed edit')
  if(!await change(p,'upload:','done:'))return false
  tr.log('group.stage',{stage:'photo.edited'})
  await tr.save()
  if(valid(p.command)&&p.command!==p.mid){
   try{await api.deleteMessage({chat_id:p.chat,message_id:p.command})}
   catch(e){tr.log('group.cleanup.failed',{status:status(e)})}
  }
  // Preserve the previous analytics contract: only count a delivered card.
  if(valid(uid)&&event)try{
   await record({message:{chat:{id:p.chat,type:'group'},from:{id:uid}}},event,'direct')
  }catch{tr.log('group.metrics.failed')}
  return true
 }catch(e){
  tr.error('group image unavailable',e)
  if(!input.watch)try{await failPhoto(p)}catch(err){tr.error('group error edit failed',err)}
  return false
 }finally{await tr.end()}
}
