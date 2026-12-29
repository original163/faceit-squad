import {api,kv} from 'sdk'
import {trace} from '../trace.js'
import {menu,groupMenuRequest} from './menu.js'
import {replyRequest,publishReply} from './reply-cards.js'
import {groupInteractive,groupInteractiveRequest} from './group-interactive.js'
import {membershipRequest,memberAction,chatMenu} from './chat-menu.js'
import {releaseCallback} from './release-announcement.js'
import {storage,locked} from './store.js'
import {source} from './data.js'
import {transport} from './transport.js'
import {queuePhoto,failPhoto} from './group-photo.js'
import {locale} from './language.js'
import {feedbackInbox} from './feedback.js'
import {ownerBind} from './owner-bind.js'
import {classify,record,isOwner,ownerReport} from './analytics.js'
const feedback=feedbackInbox()
const ownCardOp=/^(?:mine|retry|badges|(?:form|trend|log)[b-d]?\d{0,2}|(?:allmaps|maps[a-e]?)\d{0,2}|arena[a-e][a-z]{7})$/
// Ignore irrelevant group updates before identity checks, diagnostics or locks.
// Personal card actions write only caller-owned draft keys; they never edit the
// shared menu or roster. Reply-based friend consent and ranking controls stay
// serialized under the existing chat lock.
function groupScope(m,cb){
 if(cb){
  const data=cb.data||''
  if(/^d:0:g(?:mine|form|maps|badges)$/.test(data))return 'user'
  const own=data.match(/^g:(\d+):([a-z]+\d{0,2})$/)
  if(own&&ownCardOp.test(own[2]))return 'user'
  return /^(?:d:|g:|a:|r:|story_|give:)/.test(data)?'chat':null
 }
 const request=groupInteractiveRequest(m)
 if(request)return !request.friend&&ownCardOp.test(request.op)?'user':'chat'
 if(replyRequest(m))return 'chat'
 if(groupMenuRequest(m)||m.new_chat_members?.some(x=>x.username==='FaceitOriginalBot')||
  (!m.forward_origin&&!m.via_bot&&/^\/(?:start|help)(?:@FaceitOriginalBot)?(?: squad)?$/i.test(m.text?.trim()||'')))return 'chat'
 return null
}
export async function originalEnabled(){return (await kv.get('original:mode',{consistent:true}))===true}
export async function runOriginal(update,overrides={}){
 const m=update.callback_query?.message??update.message??update.channel_post
 const user=update.callback_query?.from??m?.from??m?.sender_chat??m?.chat
 if(!m?.chat||!user)return
 const group=['group','supergroup'].includes(m.chat.type),scope=group?groupScope(m,update.callback_query):'chat'
 if(!scope)return
 // Original bot only.
 if((await api.getMe()).username?.toLowerCase()!=='faceitoriginalbot')throw Error('Original only')
 if(update.channel_post&&!replyRequest(m))return
 const tr=overrides.trace??trace('original')
 const store=overrides.store??storage,rawSend=overrides.api??transport(update,store,tr)
 const checkpoint=async(stage)=>{if(group){tr.stage(stage);tr.log('group.stage',{stage});await tr.save?.()}}
 const send=group?async(method,body,visual)=>{
  await checkpoint('send.'+method)
  const result=await rawSend(method,body,visual)
  await checkpoint('sent.'+method)
  return result
 }:rawSend
 const baseData=overrides.source??source(tr)
 const data=group?{load:async(...a)=>{await checkpoint('profile.load');const p=await baseData.load(...a);await checkpoint('profile.loaded');return p},games:async(...a)=>{await checkpoint('games.load');const p=await baseData.games(...a);await checkpoint('games.loaded');return p}}:baseData
 // Membership callbacks are owner-bound to a private panel but mutate a group roster.
 // Acquire the actual group/user lock, not just the private chat lock.
 if(update.callback_query?.data?.startsWith('r:')){
  const cb=update.callback_query,raw=overrides.api??((method,body)=>api[method](body)),lang=locale(user)
  const request=await membershipRequest(cb,store)
  if(!request)return memberAction({cb,lang,store,load:data.load,raw,send})
  const action=()=>memberAction({cb,lang,store,load:data.load,raw,send})
  if(overrides.unlocked)return action()
  const done=await locked(request.chat.id,request.id,action)
  if(!done)await raw('answerCallbackQuery',{callback_query_id:cb.id,text:lang==='ru'?'Повтори через секунду.':'Please try again shortly.'})
  return done
 }
 let deferredEvent,picture
 const upgrade=(target,visual,markup)=>{picture={target,visual,markup}}
 const finish=async()=>{
  if(picture){
   try{
    if(await queuePhoto(picture,user.id,deferredEvent))tr.log('group.stage',{stage:'photo.queued'})
   }catch(e){
    tr.error('image queue unavailable',e)
    await failPhoto(picture.target)
   }
  }else if(deferredEvent)try{await record(update,deferredEvent,'direct')}catch{}
 }
 const job=async()=>{
  if(group){
   await checkpoint('group.job')
   if(await releaseCallback({m,cb:update.callback_query,store,api:send,kv,openMenu:()=>chatMenu({m:{...m,text:'release announcement'},requested:true,lang:locale(user),id:user.id,api:send,store,load:data.load})}))return true
   try{
    const event=await groupInteractive({m,cb:update.callback_query,store,load:data.load,games:data.games,api:send,upgrade})
    if(event){if(typeof event==='string')deferredEvent=event;return event}
   }catch(e){
    if(e?.message!=='limit')throw e
    await send('sendMessage',{chat_id:m.chat.id,message_thread_id:m.is_topic_message?m.message_thread_id:undefined,disable_notification:true,text:locale(user)==='ru'?'Лимит FACEIT API. Попробуйте позже.':'FACEIT API rate limit. Please try again later.'})
    return true
   }
  }
  const request=!update.callback_query&&replyRequest(m)
  if(request){const event=await publishReply(m,request,{load:data.load,api:send});if(event)try{await record(update,event,'reply')}catch{};return event}
  // Non-reply channel posts do not produce service messages.
  if(update.channel_post)return
  if(/^(?:story_|give:)/.test(update.callback_query?.data??''))return send('answerCallbackQuery',{callback_query_id:update.callback_query.id,text:locale(user)==='ru'?'Раздел отключён. Открой меню.':'This section is discontinued. Open the menu.',show_alert:true})
  if(await ownerBind(update,send))return
  if(await ownerReport(update,{store,send}))return
  if(await feedback(update,{store,api:send}))return
  try{
   const report=await isOwner(update,store)
   const personal=!update.callback_query&&m.chat.type==='private'&&m.from?.id===m.chat.id&&!m.forward_origin&&!m.via_bot&&!m.sender_chat
   const words=m.text?.trim()??''
   const draft=personal?JSON.parse(await store.get('draft:'+user.id+':0:'+user.id)||'null'):null
   const service=personal&&/^\/(?:start|menu|help|me|stats|vs|reset)(?:@FaceitOriginalBot)?(?:\s|$)/i.test(words)
   const serviceArgs=personal&&/^\/(?:me|stats|vs)(?:@FaceitOriginalBot)?\s+\S/i.test(words)
   let consumed=false
   const tracked=async(method,body,visual)=>{
    const r=await send(method,body,visual)
    if(['sendMessage','editMessageText','editMessageCaption'].includes(method)&&!body.protect_content&&!update.callback_query?.data?.includes(':purge:')){
     if(Number.isSafeInteger(r?.message_id)&&r.message_id>0&&(service&&(!serviceArgs||visual?.players?.length)||draft?.until>Date.now()&&visual?.players?.length))consumed=true
     try{await record(update,...classify(update,body))}catch{}
    }
    return r
   }
   await menu(update,{api:tracked,store,load:data.load,games:data.games,homeExtras:overrides.homeExtras??(()=>({report}))})
   if(consumed&&Number.isSafeInteger(m.message_id)&&m.message_id>0)try{await send('deleteMessage',{chat_id:m.chat.id,message_id:m.message_id})}catch{}
  }
  catch(e){
   if(e?.message==='limit'){
    await send('sendMessage',{chat_id:m.chat.id,text:locale(user)==='ru'?'Лимит FACEIT API. Попробуйте позже.':'FACEIT API rate limit. Please try again later.'})
   }else throw e
  }
 }
 if(overrides.unlocked){const done=await job();await finish();return done}
 await tr.begin?.()
 try{await checkpoint('lock.wait');const done=await locked(m.chat.id,user.id,job,{userOnly:scope==='user'})
 if(group)await checkpoint(done?'lock.done':'lock.busy')
 if(done)await finish()
 if(!done&&update.callback_query)await api.answerCallbackQuery({callback_query_id:update.callback_query.id,text:locale(user)==='ru'?'Предыдущий запрос ещё обрабатывается.':'Previous request is still processing.'})
 return done}catch(e){tr.error('processing failed',e);throw Error('processing failed')}finally{await tr.end?.()}
}
