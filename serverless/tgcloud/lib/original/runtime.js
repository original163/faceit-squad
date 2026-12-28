import {api,kv} from 'sdk'
import {trace} from '../trace.js'
import {menu} from './menu.js'
import {replyRequest,publishReply} from './reply-cards.js'
import {groupInteractive} from './group-interactive.js'
import {membershipRequest,memberAction,chatMenu} from './chat-menu.js'
import {releaseCallback} from './release-announcement.js'
import {storage,locked} from './store.js'
import {source} from './data.js'
import {transport} from './transport.js'
import {locale} from './language.js'
import {feedbackInbox} from './feedback.js'
import {ownerBind} from './owner-bind.js'
import {classify,record,isOwner,ownerReport} from './analytics.js'
const feedback=feedbackInbox()
export async function originalEnabled(){return (await kv.get('original:mode',{consistent:true}))===true}
export async function runOriginal(update,overrides={}){
 const m=update.callback_query?.message??update.message??update.channel_post
 const user=update.callback_query?.from??m?.from??m?.sender_chat??m?.chat
 if(!m?.chat||!user)return
 // Separate Lab identity guard. Never run this controller in production.
 if((await api.getMe()).username?.toLowerCase()!=='faceitoriginalbot')throw Error('Original only')
 if(update.channel_post&&!replyRequest(m))return
 const tr=overrides.trace??trace('original')
 const store=overrides.store??storage,send=overrides.api??transport(update,store,tr)
 const data=overrides.source??source(tr)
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
 const job=async()=>{
  if(['group','supergroup'].includes(m.chat.type)){
   if(await releaseCallback({m,cb:update.callback_query,store,api:send,kv,openMenu:()=>chatMenu({m:{...m,text:'release announcement'},requested:true,lang:locale(user),id:user.id,api:send,store,load:data.load})}))return true
   try{
    const event=await groupInteractive({m,cb:update.callback_query,store,load:data.load,games:data.games,api:send})
    if(event){if(typeof event==='string')try{await record(update,event,'direct')}catch{};return event}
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
 if(overrides.unlocked)return job()
 await tr.begin?.()
 try{const done=await locked(m.chat.id,user.id,job)
 if(!done&&update.callback_query)await api.answerCallbackQuery({callback_query_id:update.callback_query.id,text:locale(user)==='ru'?'Повтори через секунду.':'Please try again shortly.'})
 return done}catch(e){tr.error('processing failed',e);throw Error('processing failed')}finally{await tr.end?.()}
}
