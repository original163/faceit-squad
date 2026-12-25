import {retry,staleNote} from './locale.js'
import {say} from './screen.js'
import {comparison,publish} from './boards.js'
import {lookup,valid} from './profile.js'
import {avatar} from './avatar.js'
import {api,kv} from 'sdk'
export async function duel(tr,id,i,args,mine,reply,withSelf=false){
  const t=(ru,en)=>i?en:ru
  const fail=async text=>{
    if(!reply)await say(tr,id,text,{inline_keyboard:[[{text:t('Главная','Home'),callback_data:'home'}]]})
    else await tr.send('sendMessage',()=>api.sendMessage({chat_id:id,text,...(reply?{reply_parameters:{message_id:reply}}:{})}))
    return false
  }
  const names=args.slice()
  if(!withSelf&&names.length===3&&/^vs$/i.test(names[1]))names.splice(1,1)
  if(names.length===1&&valid(mine))names.unshift(mine)
  const triple=withSelf&&names.length===3&&names[0]?.toLowerCase()===mine?.toLowerCase()
  if((names.length!==2&&!triple)||!names.every(valid)||new Set(names.map(n=>n.toLowerCase())).size!==names.length)
    return fail(withSelf?t('Укажи одного или двух разных друзей.','Enter one or two distinct friends.'):t('Пришли два разных ника через пробел.','Send two different nicknames separated by a space.'))
  const players=[]
  try{
    const settings=reply?{}:await kv.get('lab:prefs:'+id)??{}
    for(const n of names){
      const p=await lookup(n,tr,true)
      players.push({...p,zone:settings.zone})
    }
    for(const p of players)if(!settings.hide)p.rgb=await avatar(p,tr)
  }catch(e){
    tr.error('stats unavailable',e)
    return fail(e.message==='limit'?retry(e,i):t('Не удалось получить профили.','Could not load profiles.'))
  }
  const [a,b,c]=players
  const diff=c||a.elo==null||b.elo==null?'':a.elo===b.elo?t('Рейтинг равный','Equal rating'):
    (a.elo>b.elo?a:b).nick+t(' опережает на ',' leads by ')+Math.abs(a.elo-b.elo)+' Elo'
  const rows=reply?null:[players.map(p=>({text:p.nick,callback_data:'back:'+p.nick})),
    [{text:t('Сравнить ещё','Compare again'),callback_data:'compare:'+a.nick},{text:t('Главная','Home'),callback_data:'home'}]]
  await publish(tr,id,null,reply,()=>comparison({...a,i},b,c),[diff,staleNote({i,zone:a.zone,staleAt:players.find(p=>p.staleAt)?.staleAt})].filter(Boolean).join('\n'),rows)
  return true
}
