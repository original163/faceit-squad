import {api,InputFile} from 'sdk'
import {render} from './visual.js'
import {originalCover} from './cover.js'
import {locale,translator} from './language.js'
import {localDate} from '../locale.js'
import {editFailure} from '../screen.js'
import {shareMarkup,saveSharedPhoto} from './sharing.js'
function normalized(e){
 const reason=e?.code===400&&/there is no media|message has no media|message is not a media/i.test(e.description??e.message??'')?'missing':editFailure(e)
 return Object.assign(e,{unchanged:reason==='same',missingMessage:reason==='missing',uneditable:reason==='missing'})
}
async function call(method,data){
 try{return await api[method](data)}catch(e){throw normalized(e)}
}
const textData=({text,entities,parse_mode,...rest})=>rest
export function imageCaption(visual,lang){
 return [visual.caption,...visual.players.flatMap(p=>[p.staleAt?(lang==='ru'?'Сохранённые данные · ':'Saved data · ')+localDate(p.staleAt,{i:lang==='ru'?0:1,zone:p.zone||'Europe/Samara'}):null,p.warning?translator(lang)(typeof p.warning==='string'?p.warning:'Лимит FACEIT API. Попробуйте позже.'):null]).filter(Boolean),visual.hideCredit?null:'@FaceitOriginalBot'].filter(Boolean).join('\n')
}
export function transport(update,store,tr){
 const m=update.callback_query?.message??update.message??update.channel_post
 const user=update.callback_query?.from??m?.from
 const personal=m?.chat?.type==='private'&&m.chat.id===user?.id&&!m.sender_chat
 const lang=locale(user)
 const key='screen:'+user?.id
 let active,loaded=false
 const fresh=personal&&!update.callback_query&&/^\/(?:menu|start)(?:@FaceitOriginalBot)?(?:\s+\S+)?$/i.test(m.text?.trim()||'')
 async function current(){
  if(!loaded){
   active=personal?JSON.parse(await store.get(key)||'null'):null
   loaded=true
  }
  return active
 }
 async function image(data,visual,mid){
  let bytes;const cover=!visual?.players?.length
  if(!personal){tr?.stage('render');tr?.log('group.stage',{stage:'render'});await tr?.save?.()}
  try{bytes=cover?originalCover():await render(visual,lang,tr)}catch(e){tr?.error('render unavailable',e);return null}
  const photo=new InputFile(bytes,cover?'faceit-cover.jpg':'faceit.png',{type:cover?'image/jpeg':'image/png'})
  const caption=visual?.players?.length?imageCaption(visual,lang):data.text
  const share=personal&&visual?await shareMarkup(visual,data.reply_markup,user,store):{markup:data.reply_markup}
  const rest={...textData(data),reply_markup:share.markup}
  if(!personal){tr?.stage('photo.upload');tr?.log('group.stage',{stage:'photo.upload'});await tr?.save?.()}
  const result=mid?await call('editMessageMedia',{...rest,message_id:mid,media:{type:'photo',media:photo,caption,...(!visual?.players?.length&&data.parse_mode?{parse_mode:data.parse_mode}:{})}})
  :await call('sendPhoto',{...rest,photo,caption,...(!visual?.players?.length&&data.parse_mode?{parse_mode:data.parse_mode}:{})})
  if(!personal){tr?.log('group.stage',{stage:'photo.uploaded'});await tr?.save?.()}
  if(share.token)await saveSharedPhoto(user,share.token,visual,result)
  return result
 }
 return async(method,body,visual)=>{
  if(!['sendMessage','editMessageText'].includes(method))return call(method,body)
  // Unrelated notifications (e.g. delivery of a user's feedback to the owner) are not active screens.
  if(!personal||body.chat_id!==user.id||body.protect_content&&!body.reply_markup){
   if(visual){const sent=await image(body,visual,method==='editMessageText'?body.message_id:null);if(sent)return sent}
   return call(method,body)
  }
  const {message_id:ignored,...data}=body
  const previous=await current(),legacyProtected=Number(await store.get('protected:'+user.id))
  const protectedCard=!!body.protect_content
  let state=fresh||previous&&!!previous.protected!==protectedCard?null:previous
  const send=async()=>{
   if(protectedCard){
    const {protect_content,...rest}=data
    if(state)return call('editMessageText',{...rest,message_id:state.msg})
    return call('sendMessage',data)
   }
   if(visual||state?.photo){
    const r=await image(data,visual,state?.msg)
    if(r)return r
   }
   if(state?.photo){const {text,entities,parse_mode,...rest}=data;return call('editMessageCaption',{...rest,message_id:state.msg,caption:text,caption_entities:entities,parse_mode})}
   if(state)return call('editMessageText',{...data,message_id:state.msg})
   return call('sendMessage',data)
  }
  let result
  try{result=await send()}catch(e){
   if(state&&e.unchanged)result={message_id:state.msg,photo:state.photo?[{}]:undefined}
   else if(state&&e.missingMessage){state=null;result=await send()}
   else throw e // A timeout never triggers an extra post.
  }
  if(Number.isSafeInteger(result?.message_id)&&result.message_id>0&&(!result.chat||result.chat.id===user.id)){
   active={msg:result.message_id,photo:!!result.photo,protected:protectedCard}
   if(!update.callback_query?.data?.includes(':purge:'))await store.set(key,JSON.stringify(active))
   // Only delete IDs of screens the bot previously recorded, after Telegram confirmed the new one.
   const old=[...new Set([previous?.msg,legacyProtected])].filter(id=>Number.isSafeInteger(id)&&id>0&&id!==active.msg)
   await store.set('protected:'+user.id,'')
   for(const id of old)try{await call('deleteMessage',{chat_id:user.id,message_id:id})}catch{try{await call('editMessageReplyMarkup',{chat_id:user.id,message_id:id,reply_markup:{inline_keyboard:[]}})}catch{}}
  }
  return result
 }
}
