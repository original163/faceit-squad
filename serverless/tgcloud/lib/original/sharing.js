import {kv,api} from 'sdk'
import {answer} from './inline.js'
import {locale} from './language.js'
import {source} from './data.js'
import {trace} from '../trace.js'
export async function shareMarkup(visual,markup,user,store){
 const players=visual?.players
 if(!players?.length||!user?.id)return {markup}
 const token=await store.nonce()
 
 const ru=locale(user)==='ru'
 const link=players.some(p=>p.goal)?players.map(p=>p.nick).join(' vs '):'card '+token
 const row=[{text:ru?'↗ Поделиться':'↗ Share',switch_inline_query:link}]
 return {token,markup:{inline_keyboard:[...(markup?.inline_keyboard??[]),row]}}
}
export async function saveSharedPhoto(user,token,visual,message){
 if(!token||!user?.id||visual.players.some(p=>p.goal))return
 const id=message?.photo?.at(-1)?.file_id
 if(id)try{await kv.set('original:photo:'+user.id+':'+token,id,{ttl:600})}catch{}
}
export async function originalInline(q,tr=trace('originalInline')){
 if((await api.getMe()).username?.toLowerCase()!=='faceitoriginalbot')throw Error('Original only')
 const token=q.query?.trim().match(/^card ([a-f0-9]{12})$/)?.[1]
 if(token){
  const photo=await kv.get('original:photo:'+q.from.id+':'+token)
  const reply={inline_query_id:q.id,is_personal:true,cache_time:0,results:[],next_offset:''}
  if(!q.offset&&photo)reply.results.push({id:token,type:'photo',photo_file_id:photo,caption:'@FaceitOriginalBot',reply_markup:{inline_keyboard:[[{text:'FACEIT Squad',url:'https://t.me/FaceitOriginalBot?start=card'}]]}})
  return api.answerInlineQuery(reply)
 }
 return api.answerInlineQuery(await answer(q,source(tr).load))
}
