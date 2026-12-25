import {sharing,savePhoto} from './share.js'
import {api,kv,InputFile} from 'sdk'

const screenKey=id=>'lab:screen:'+id
const valid=n=>Number.isSafeInteger(n)&&n>0
async function current(id){
  const raw=await kv.get(screenKey(id),{consistent:true})
  if(valid(raw))return {raw,id:raw,kind:'photo'}
  if(valid(raw?.id)&&['photo','text','keyboard'].includes(raw.kind))return {...raw,raw}
  return {raw:raw??null}
}
export async function activeScreen(id){
  const state=await current(id)
  return state.kind==='photo'?state.id:null
}
export function editFailure(e){
  if(e?.code!==400)return 'unknown'
  const description=e.description??e.message??''
  if(/message is not modified/i.test(description))return 'same'
  return /message to edit not found|message can.t be edited|message_id_invalid/i.test(description)?'missing':'unknown'
}
export async function editExisting(tr,method,fn){
  let present=true
  await tr.send(method,async()=>{
    try{await fn()}
    catch(e){
      const reason=editFailure(e)
      if(reason==='unknown')throw e
      if(reason==='same')tr.log('screen.unchanged')
      if(reason==='missing'){
        present=false
        tr.log('screen.expired')
      }
    }
  })
  return present
}
async function discard(tr,id,msg){
  try{await tr.send('deleteMessage',()=>api.deleteMessage({chat_id:id,message_id:msg}))}catch{}
}
// Only Telegram-confirmed outgoing messages enter this slot. A callback id is never a deletion target.
async function replace(tr,id,old,sent,kind,language=old.language){
  if(!valid(sent?.message_id)||sent.chat?.id!==undefined&&sent.chat.id!==id)return
  const next={id:sent.message_id,kind,language:language??null}
  if(old.id===next.id&&old.entry)next.entry=old.entry
  try{
    const result=await kv.compareAndSwap(screenKey(id),old.raw,next)
    if(!result.ok){
      const winner=await current(id)
      if(winner.id&&winner.id!==next.id&&old.id!==next.id)await discard(tr,id,next.id)
      return
    }
    if(old.id&&old.id!==next.id)await discard(tr,id,old.id)
  }catch{tr.error('screen unavailable')}
}
// Telegram may successfully edit a message that the user deleted only locally.
// A native entry must create a new outgoing message, independent of the old id.
export async function reopen(tr,id,text,reply_markup,entry,bytes){
  const old=await current(id)
  if(old.entry===entry.id)return false
  tr.log('screen.fresh')
  let sent
  await tr.send('sendPhoto',async()=>{sent=await api.sendPhoto({chat_id:id,photo:new InputFile(bytes,'home.png',{type:'image/png'}),caption:text,reply_markup})})
  if(!valid(sent?.message_id)||sent.chat?.id!==id||!sent.photo?.length||sent.message_id===entry.id){
    tr.log('screen.unavailable')
    return false
  }
  const next={id:sent.message_id,kind:'photo',entry:entry.id,language:old.language??null}
  if(entry.defer)next.pending=entry.id
  const result=await kv.compareAndSwap(screenKey(id),old.raw,next)
  if(!result.ok){
    tr.log('screen.conflict')
    const winner=await current(id)
    if(winner.id&&winner.id!==old.id&&winner.id!==next.id)await discard(tr,id,next.id)
    return false
  }
  tr.log('screen.saved')
  if(old.id&&old.id!==next.id&&old.id!==entry.id){
    tr.log('screen.cleanup')
    await discard(tr,id,old.id)
  }
  return !entry.defer
}
export async function confirmVisible(tr,id,mid){
  const old=await current(id)
  if(old.id!==mid||!valid(old.pending)||old.pending!==old.entry||old.pending===mid)return
  const {pending,...next}=old.raw
  if((await kv.compareAndSwap(screenKey(id),old.raw,next)).ok){
    tr.log('input.cleanup')
    await discard(tr,id,pending)
  }
}
export async function say(tr,id,text,markup,mid){
  const base={chat_id:id}
  if(id<=0)return tr.send('sendMessage',()=>api.sendMessage({...base,text,reply_markup:markup}))
  const old=await current(id)
  const language=markup?.keyboard?markup.input_field_placeholder:null
  const install=language&&language!==old.language
  const msg=old.id??mid
  const photo=old.kind==='photo'||(!old.id&&mid)
  if(msg&&!install&&old.kind!=='keyboard'){
    const method=photo?'editMessageCaption':'editMessageText'
    const edit={...base,message_id:msg,reply_markup:language||!markup?{inline_keyboard:[]}:markup}
    if(await editExisting(tr,method,()=>photo?api.editMessageCaption({...edit,caption:text}):api.editMessageText({...edit,text})))return
  }
  let sent
  await tr.send('sendMessage',async()=>{sent=await api.sendMessage({...base,text,...(markup?{reply_markup:markup}:{})})})
  if(sent?.text)await replace(tr,id,old,sent,language?'keyboard':'text',language??old.language)
}
export async function deliver(tr,id,mid,reply,bytes,name,caption,markup){
  const track=!reply&&id>0
  const share=track&&markup?.inline_keyboard&&name!=='home.png'?sharing(markup.inline_keyboard):null
  const save=async sent=>{try{if(share)await savePhoto(id,share.token,sent)}catch{tr.error('share unavailable')}}
  const base={chat_id:id,...(markup?{reply_markup:share?.markup??markup}:{})}
  const old=track?await current(id):{}
  const msg=track?(old.id??mid):null
  const photo=()=>new InputFile(bytes,name,{type:'image/png'})
  let sent
  if(msg&&old.kind!=='keyboard'){
    const present=await editExisting(tr,'editMessageMedia',async()=>{
      sent=await api.editMessageMedia({...base,message_id:msg,media:{type:'photo',media:photo(),caption}})
    })
    if(present){
      await save(sent)
      if(old.kind!=='photo'&&sent?.message_id===msg&&sent.photo?.length)await replace(tr,id,old,sent,'photo')
      return
    }
  }
  await tr.send('sendPhoto',async()=>{
    sent=await api.sendPhoto({...base,photo:photo(),caption,...(reply?{reply_parameters:{message_id:reply}}:{})})
  })
  await save(sent)
  if(track&&sent?.photo?.length)await replace(tr,id,old,sent,'photo')
}
