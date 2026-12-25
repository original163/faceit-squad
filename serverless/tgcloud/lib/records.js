import {cache,kv} from 'sdk'
import {recent,reserve} from './profile.js'
import {complete,evaluate} from './season.js'
const read=k=>kv.get(k,{consistent:true})
const slot=id=>'lab:extended:'+id
const career=id=>'lab:titles:'+id
const valid=id=>typeof id==='string'&&/^[a-z0-9-]{1,48}$/i.test(id)
export function extract(data,id){
 const round=data.rounds?.find(r=>r.teams?.some(t=>t.players?.some(p=>p.player_id===id)))
 const v=round?.teams.flatMap(t=>t.players??[]).find(p=>p.player_id===id)?.player_stats
 if(!v)throw Error('missing')
 const count=x=>/^\d{1,6}$/.test(String(x))?+x:null
 const names={kills:'Kills',hs:'Headshots',sniper:'Sniper Kills',entry:'Entry Count',first:'Entry Wins',utility:'Utility Count',flashes:'Flash Count',success:'Flash Successes',blind:'Enemies Flashed',clutch:'Clutch Kills',solo:'1v1Count',soloWins:'1v1Wins',pair:'1v2Count',pairWins:'1v2Wins'}
 const result={rounds:count(round.round_stats?.Rounds)}
 for(const k of Object.keys(names))result[k]=count(v[names[k]])
 return result
}
export async function detail(p,g,tr){
 if(!valid(g?.id)||!g.finishedAt||!valid(p.playerId))throw Error('missing')
 const k=slot(p.playerId),hit=(await read(k))?.[g.id]
 if(hit)return hit
 const lock='lab:claim:'+p.playerId+':'+g.id
 if(!(await kv.compareAndSwap(lock,null,true,{ttl:30})).ok)throw Error('busy')
 try{
 const get=await reserve(tr,true)
 const result=extract(await get('/matches/'+g.id+'/stats','detail'),p.playerId)
 for(let i=0;i<4;i++){
  const prev=await read(k)
  if(prev?.[g.id])return prev[g.id]
  const next=Object.fromEntries([[g.id,result],...Object.entries(prev??{}).slice(0,109)])
  if((await kv.compareAndSwap(k,prev,next,{ttl:30*86400})).ok)break
 }
 return result
 }finally{try{await kv.delete(lock)}catch{}}
}
export function reputation(data,now=Date.now()){
 if(!Array.isArray(data?.items))return null
 for(const b of data.items){
  if(!Number.isFinite(Date.parse(b?.starts_at))||b.ends_at!=null&&!Number.isFinite(Date.parse(b.ends_at)))return null
  if(Date.parse(b.starts_at)<=now&&(!b.ends_at||Date.parse(b.ends_at)>now))
   return {reason:String(b.reason||b.type||'Active ban').slice(0,64),end:b.ends_at??null}
 }
 return data.items.length>=20?null:{clear:true}
}
export async function summary(p,tr,refresh=false){
 const id=p.playerId
 if(!/^[a-f0-9-]{36}$/i.test(id))return {}
 let budget
 const request=async(...args)=>(await (budget??=reserve(tr)))(...args)
 let games=[],warning
 try{games=await recent(p,tr,100,refresh?request:false)}catch(e){warning=e}
 const k='lab:bans:'+id
 let bans=await cache.get(k)??await read(k)
 if(refresh&&!bans&&!warning){
  try{
   const get=budget?await budget:await reserve(tr,true)
   const result=await get('/'+id+'/bans?limit=20','bans')
   bans={items:result.items?.map(b=>({reason:b.reason,type:b.type,starts_at:b.starts_at,ends_at:b.ends_at}))}
   await kv.set(k,bans,{ttl:3600})
   await cache.set(k,bans,{ttl:3600})
  }catch(e){warning=e}
 }
 const window=games.filter(g=>g.id&&g.competitive&&g.finishedAt).slice(0,50)
 const records=await read(slot(id))??{}
 const key=career(id)
 const prev=await read(key)
 const signature=window.map(g=>g.id+(records[g.id]?'+':'-')).join(',')
 let view=prev?.signature===signature&&prev?.view?.count===50?prev.view:null
 const due=prev?.view?.pending&&Date.now()-prev.view.last[0].at>=2592000000
 if(!view||due){
  const last=prev?.view?.last??[]
  view=evaluate(window,records,p.career,last,Date.now())
  if(!view.lifetime&&(due||view.last!==last||prev?.signature!==signature)){
    view.pending=view.last===last&&view.last.length>0&&Date.now()-view.last[0].at<2592000000
    const next={signature,view:{...view,last:view.last.slice(0,180)}}
    if(view.last.length>180)await kv.set(key+':archive:'+view.last[180].at,view.last[180])
    if(!(await kv.compareAndSwap(key,prev,next)).ok)view.last=(await read(key))?.view?.last??last
  }
 }
 return {view,bans:reputation(bans),lastGame:games[0]?.finishedAt,games:games.slice(0,50),warning}
}
