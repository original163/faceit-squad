import {kv,cache} from 'sdk'
import {reserve,recent} from '../profile.js'
import {normalize,averageKills} from './player.js'
import {achievements} from './achievements.js'
const valid=n=>typeof n==='string'&&/^[-_a-z0-9]{1,32}$/i.test(n)
const error=e=>({error:({key:'Ключ FACEIT ещё не подключён.',missing:'Игрок или статистика CS2 не найдены.',auth:'Нет доступа к FACEIT.',limit:'Лимит FACEIT API. Попробуйте позже.'})[e?.message]??'Не удалось получить данные FACEIT. Повтори позже.'})
export function source(tr){
 const pending=new Map()
 const base=async nick=>{
  if(!valid(nick))return {error:'Проверь ник FACEIT.'}
  const name=nick.toLowerCase(),slot='original:profile:'+name
  const hit=await cache.get(slot)
  if(hit&&Date.now()-hit.asOf<180000)return hit
  const saved=await kv.get(slot)
  if(saved&&Date.now()-saved.asOf<180000)return saved
  try{
   const get=await reserve(tr)
   const raw=await get('?nickname='+encodeURIComponent(nick),'player')
   if(!raw?.games?.cs2||!/^[-a-z0-9]{1,64}$/i.test(raw.player_id||''))return {error:'У игрока нет профиля CS2.'}
   const value=normalize(raw,await get('/'+raw.player_id+'/stats/cs2','stats'))
   if(value.error)return value
   const snapshot={...value,playerId:raw.player_id,asOf:Date.now()}
   await kv.set(slot,snapshot,{ttl:604800})
   try{await cache.set(slot,snapshot,{ttl:180})}catch{}
   return snapshot
  }catch(e){tr?.error('stats unavailable',e);if(saved&&e.message!=='missing')return {...saved,staleAt:saved.asOf,warning:error(e).error};return error(e)}
 }
 const profile=nick=>{
  const k=String(nick).toLowerCase()
  if(!pending.has(k))pending.set(k,base(nick))
  return pending.get(k)
 }
 const games=async(nick,limit=20)=>{
  const p={...await profile(nick)}
  if(p.error){if(p.error.includes('Лимит FACEIT API'))throw Error('limit');return []}
  const rows=await recent(p,tr,limit)
  return Object.assign(rows.slice(),{staleAt:p.staleAt,warning:p.warning?.message==='limit'?error(p.warning).error:p.warning})
 }
 const load=async(nick,full=false,limit=20)=>{
  const p={...await profile(nick)}
  if(!p.error&&full)try{const history=await recent(p,tr,100);Object.assign(p,averageKills(history.slice(0,limit)));p.awards=achievements(history,p.career);if(history[0]?.finishedAt)p.lastMatchAt=history[0].finishedAt;if(p.warning?.message==='limit')p.warning=error(p.warning).error}catch(e){p.warning=error(e).error;p.awards=achievements([],p.career)}
  return p
 }
 return {load,games}
}
