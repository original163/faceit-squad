import {kv} from 'sdk'
import {prefix} from './store.js'
import {locale} from './language.js'
const slot='original:owner-bind',access=prefix+'report-access'
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
export async function ownerBind(update,send,clock=Date.now){
 const m=update.message,token=m?.text?.trim().match(/^\/start(?:@FaceitOriginalBot)? owner_([a-f0-9]{48})$/i)?.[1]
 if(!token)return false
 if(m.chat?.type!=='private'||m.chat.id!==m.from?.id||m.from.is_bot||m.sender_chat||m.forward_origin||m.via_bot)return true
 const ru=locale(m.from)==='ru'
 const say=text=>send('sendMessage',{chat_id:m.chat.id,text,protect_content:true})
 const state=await kv.get(slot,{consistent:true}),before=await kv.get(access,{consistent:true})
 if(before&&JSON.parse(before).owner){await say(ru?'Владелец уже привязан. Открой главное меню.':'Owner already linked. Open the main menu.');return true}
 if(!state||state.expires<=clock()||!equal(state.token,token)||!(await kv.compareAndSwap(slot,state,{claimed:true},{ttl:30})).ok){await say(ru?'Ссылка недействительна или уже использована.':'This link is invalid or already used.');return true}
 if(!(await kv.compareAndSwap(access,before,JSON.stringify({owner:String(m.from.id)}))).ok){await say(ru?'Не удалось завершить привязку.':'Could not complete the link.');return true}
 await kv.delete(slot)
 await say(ru?'✅ Привязка выполнена. Аналитика и личные отзывы доступны только этому аккаунту. Открой /menu.':'✅ Linked. Analytics and private feedback are available only to this account. Open /menu.')
 return true
}
