import {kv} from 'sdk'
export function sharing(rows){
 const token=Date.now().toString(36)+Math.random().toString(36).slice(2,12)+Math.random().toString(36).slice(2,10)
 const ru=rows.flat().some(b=>/[а-яё]/i.test(b.text))
 const button={text:ru?'↗ Поделиться':'↗ Share',switch_inline_query_chosen_chat:{query:'card '+token,allow_user_chats:true,allow_group_chats:true,allow_channel_chats:true}}
 return {token,markup:{inline_keyboard:[...rows,[button]]}}
}
export async function savePhoto(id,token,message){
 const photo=message?.photo?.at(-1)?.file_id
 if(token&&photo&&message.chat?.id===id)await kv.set('lab:share:'+id+':'+token,photo,{ttl:86400})
}
export async function shared(q){
 const reply={inline_query_id:q.id,is_personal:true,cache_time:0,results:[],next_offset:''}
 if(q.offset)return reply
 const token=q.query?.trim().match(/^card ([0-9a-z]{12,32})$/)?.[1]
 let file
 try{if(token)file=await kv.get('lab:share:'+q.from.id+':'+token,{consistent:true})}catch{}
 if(typeof file==='string'&&file)reply.results.push({id:token,type:'photo',photo_file_id:file})
 else reply.button={text:/^ru(?:[-_]|$)/i.test(q.from.language_code??'')?'Открыть карточку заново':'Reopen card',start_parameter:'menu'}
 return reply
}
