import {kv} from 'sdk'
import {friends,lookup,reserve,valid} from './profile.js'
import {finishedAt} from './form.js'
import {avatar} from './avatar.js'
import {teammatesBoard,publish} from './boards.js'
import {retry,staleNote} from './locale.js'
import {say} from './screen.js'
import {duel} from './duel.js'

const identifier=v=>typeof v==='string'&&/^[a-z0-9-]{1,64}$/i.test(v)
export function topTeam(items,self,ids,tr){
 if(!Array.isArray(items)||!identifier(self))throw Error('data')
 const allowed=new Set(ids),matches=new Set(),people=new Map()
 const stats={rows:0,dated:0,cs2:0,mode:0,finished:0,lower:0,teams:0,self:0}
 const ordered=[]
 for(const m of items.slice(0,100)){
   stats.rows++
   if(!identifier(m?.match_id))continue
   const at=finishedAt(m.finished_at)
   if(!at)continue
   stats.dated++
   if(m.game_id!=='cs2')continue
   stats.cs2++
   if(!/^5v5$/i.test(m.game_mode))continue
   stats.mode++
   // The live history endpoint returns lowercase "finished".
   if(!/^finished$/i.test(m.status))continue
   stats.finished++
   if(m.status==='finished')stats.lower++
   ordered.push({m,at})
 }
 ordered.sort((a,b)=>b.at-a.at)
 for(const {m,at} of ordered){
   if(matches.has(m.match_id))continue
   const teams=Object.values(m.teams??{}).map(t=>t?.players)
   if(teams.length!==2||teams.some(t=>!Array.isArray(t)))continue
   stats.teams++
   const own=teams.filter(t=>t.some(p=>p?.player_id===self))
   if(own.length!==1)continue
   stats.self++
   const opponents=new Set(teams.find(t=>t!==own[0]).map(p=>p?.player_id))
   const seen=new Set()
   for(const p of own[0]){
     const id=p?.player_id
     if(!identifier(id)||id===self||seen.has(id)||opponents.has(id)||!valid(p.nickname))continue
     seen.add(id)
     if(!allowed.has(id))continue
     const item=people.get(id)??{playerId:id,nick:p.nickname,last:at,count:0,
       avatar:typeof p.avatar==='string'&&p.avatar.length<=300?p.avatar:'',
       level:/^(10|[1-9])$/.test(String(p.skill_level))?Number(p.skill_level):null}
     item.count++
     people.set(id,item)
   }
   if(!seen.size)continue
   matches.add(m.match_id)
   if(matches.size===50)break
 }
 tr?.log('history.filtered',{...stats,accepted:matches.size})
 return {count:matches.size,list:[...people.values()].sort((a,b)=>b.count-a.count||b.last-a.last||
   (a.playerId<b.playerId?-1:1)).slice(0,5)}
}
const read=k=>kv.get(k,{consistent:true})
export async function roster(playerId,tr,cachedOnly=false){
 if(!identifier(playerId))throw Error('data')
 const source=await friends(playerId,tr,cachedOnly)
 if(!Array.isArray(source.ids))throw Error('friendsUnknown')
 if(!source.ids.length)throw Error('friendsEmpty')
 const key='lab:friendtop:'+playerId
 const snapshot=await read(key)
 const old=snapshot?.source===source.asOf?snapshot:null
 if(old&&(cachedOnly||Date.now()-old.asOf<900000)){
   tr.log('cache.hit',{endpoint:'history'})
   return Date.now()-old.asOf>=900000?{...old,staleAt:old.asOf}:old
 }
 if(cachedOnly)throw Error('expired')
 tr.log('cache.miss',{endpoint:'history'})
 const lock='lab:load:roster:'+playerId
 let held=false
 try{
   held=(await kv.compareAndSwap(lock,null,true,{ttl:25})).ok
   if(!held)throw Error('busy')
   const get=await reserve(tr,true)
   const data=await get('/'+playerId+'/history?game=cs2&limit=100','history')
   const result={...topTeam(data.items,playerId,source.ids,tr),source:source.asOf,asOf:Date.now()}
   if(!result.count&&old?.count)return {...old,staleAt:old.asOf}
   await kv.set(key,result,{ttl:result.count?604800:60})
   return result
 }catch(e){
   if(old?.count)return {...old,staleAt:old.asOf}
   throw e
 }finally{if(held)try{await kv.delete(lock)}catch{}}
}
const button=(text,callback_data)=>({text,callback_data})
export async function teammates(tr,id,i,n,op,arg,options,mid,show){
 const t=(ru,en)=>i?en:ru,home=button(t('Главная','Home'),'home')
 const pick=op==='pick'||op==='versus'
 const back=button(t('‹ Назад','‹ Back'),pick?'compare:'+n:'home')
 const fallback=text=>say(tr,id,text,{inline_keyboard:[
   [button(t('Сравнить по нику','Compare by name'),'compare:'+n)],
   [button(t('Повторить','Retry'),(pick?'pick:':'mates:')+n),home]]},mid)
 try{
   const known=await read('lab:pid:'+n.toLowerCase())
   if(arg&&!known)throw Error('expired')
   const playerId=known??(await lookup(n,tr,true)).playerId
   const data=await roster(playerId,tr,!!arg)
   if(!data.count)return fallback(t('Нет доступных составов завершённых матчей CS2 5v5.','No completed CS2 5v5 rosters available.'))
   if(!data.list.length)return fallback(t('В выборке из '+data.count+' матчей нет совместных игр с друзьями FACEIT.','No FACEIT friends on your team in the '+data.count+' matches available.'))
   const stamp=data.asOf.toString(36)
   const [version,part,chosen='',action]=arg?.split('.')??[stamp,'0']
   if(version!==stamp||part!=='0'||!/^\d{0,2}$/.test(chosen))throw Error('expired')
   const selected=[...new Set(chosen.split('').map(Number))]
   if(selected.some(j=>!data.list[j]))throw Error('expired')
   if(op==='versus'){
     if(!selected.length)throw Error('expired')
     return duel(tr,id,i,[n,...selected.map(j=>data.list[j].nick)],n,null,true)
   }
   const list=data.list
   if(action!==undefined){
     if(!/^\d$/.test(action)||!data.list[action])throw Error('expired')
     if(!pick)return show(tr,id,i,data.list[action].nick,null,mid)
     const j=Number(action),at=selected.indexOf(j)
     if(at>=0)selected.splice(at,1)
     else if(selected.length<2)selected.push(j)
   }
   const code=(kind=op)=>kind+':'+n+':'+stamp+'.0.'+selected.join('')
   const rows=[]
   for(const [k,v] of list.entries()){
     const on=selected.includes(k)
     if(pick&&!on&&selected.length===2)continue
     rows.push([button((on?'✓ ':'')+v.nick+' · '+v.count,code()+'.'+k)])
   }
   if(!pick)rows.push([button(t('Сравнить','Compare'),code('pick'))])
   if(pick&&selected.length)rows.push([button(t('Сравнить со мной','Compare with me')+' · '+selected.length,code('versus'))])
   rows.push(pick?[back,home]:[home])
   const cards=[]
   for(const v of list)cards.push({...v,rgb:options.hide?null:await avatar(v,tr)})
   const caption=[pick?t('Выбери одного или двух друзей.','Select one or two friends.'):'',staleNote({...data,i,zone:options.zone})].filter(Boolean).join('\n')
   return publish(tr,id,mid,null,()=>teammatesBoard({nick:n,i},cards,data.count),caption,rows)
 }catch(e){
   if(e.message==='delivery')throw e
   if(e.message==='friendsUnknown')return fallback(t('FACEIT не предоставил список друзей.','FACEIT did not provide a friends list.'))
   if(e.message==='friendsEmpty')return fallback(t('Список друзей FACEIT пуст.','Your FACEIT friends list is empty.'))
   tr.error('roster unavailable',e)
   return fallback(e.message==='limit'?retry(e,i):t('Список недоступен или устарел.','List unavailable or expired.'))
 }
}
