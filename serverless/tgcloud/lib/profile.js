import {finishedAt} from './form.js'
import {career} from './career.js'
import {kv, fetch, cache} from 'sdk'

export const demo=normalize({nickname:'LabFox_7',games:{cs2:{faceit_elo:1842,skill_level:9}}},{lifetime:{
  Matches:325,Wins:182,'Win Rate %':56,'Average K/D Ratio':1.24,ADR:87.28,'Average Headshots %':48,
  'Total Rounds with extended stats':2000,'Total Entry Count':540,'Total Entry Wins':280,
  'Total Sniper Kills':80,'Total Enemies Flashed':800,'Recent Results':[1,1,0,1,1]}})
export function valid(nick){return typeof nick === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(nick)}
function number(value) {
  if (!/^\d+(\.\d+)?$/.test(String(value))) return null
  const n = Number(value)
  return n <= 9999999 ? n : null
}
function mapTotals(segments){
 if(!Array.isArray(segments))return [];
 const maps=[];
 for(const segment of segments){
  if(maps.length>=100)break;
  if(segment?.type!=='Map'||segment.mode!=='5v5'||!segment.label)continue;
  const matches=number(segment.stats?.Matches),wins=number(segment.stats?.Wins);
  if(!Number.isInteger(matches)||matches<=0)continue;
  const v=segment.stats,c=career(v);
  maps.push({kd:number(v['Average K/D Ratio']),adr:number(v.ADR),hs:number(v['Average Headshots %']),
   entry:c.entry,first:c.first,solo:c.solo,soloWins:c.soloWins,sniper:c.sniper,utility:number(v['Utility Damage per Round']),mvp:number(v.MVPs),kills:number(v.Kills),rounds:number(v.Rounds),
   map:String(segment.label).slice(0,40).replace(/^de_/i,''),matches,
   wins:Number.isInteger(wins)&&wins>=0&&wins<=matches?wins:null});
 }
 return maps;
}
export function normalize(player, stats) {
  const cs = player?.games?.cs2
  const s = stats?.lifetime
  if (!valid(player?.nickname) || !cs || !s || typeof s !== 'object' || Array.isArray(s)) throw Error('data')
  const matches=number(s.Matches),wins=number(s.Wins)
  return {maps:mapTotals(stats.segments),career:{...career(s),kills:number(s['Total Kills with extended stats']),utility:number(s['Total Utility Count'])},wins,adr:number(s.ADR),
    avatar:typeof player.avatar==='string'&&player.avatar.length<=300?player.avatar:'',
    recent:Array.isArray(s['Recent Results'])?s['Recent Results'].map(String).filter(x=>/^[01]$/.test(x)).slice(0,5):[],
    nick:player.nickname, elo:number(cs.faceit_elo), level:number(cs.skill_level),
    kd:number(s['Average K/D Ratio'] ?? s['K/D Ratio']), win:number(s['Win Rate %'])??(matches&&wins!==null?wins*100/matches:null),
    matches:number(s.Matches), hs:number(s['Average Headshots %'])}
}
const read=k=>kv.get(k,{consistent:true})
async function lock(name){
 const key='lab:load:'+name
 if(typeof kv.add==='function'&&!await kv.add(key,true,{ttl:25}))throw Error('busy')
 return async()=>{if(typeof kv.add==='function')try{await kv.delete(key)}catch{}}
}
// Keep the social graph out of profile payloads, logs and shared PNG metadata.
export function friendIds(player){
 const ids=player?.friends_ids
 if(!Array.isArray(ids)||ids.some(v=>typeof v!=='string'||!/^[a-z0-9-]{1,64}$/i.test(v)))return null
 return [...new Set(ids.filter(v=>v!==player.player_id))].sort()
}
async function rememberFriends(player){
 const ids=friendIds(player)
 const snapshot={ids,asOf:Date.now()}
 try{await kv.set('lab:friends:'+player.player_id,snapshot,{ttl:ids===null?300:3600})}catch{}
 return snapshot
}
export async function friends(id,tr,cachedOnly=false){
 if(!/^[a-z0-9-]{1,64}$/i.test(id))throw Error('data')
 const saved=await read('lab:friends:'+id)
 if(saved)return saved
 if(cachedOnly)throw Error('expired')
 const release=await lock('friends:'+id)
 try{
   const get=await reserve(tr,true)
   const p=await get('/'+id,'friends')
   if(p?.player_id!==id)throw Error('data')
   return await rememberFriends(p)
 }finally{await release()}
}
export async function lookup(nick,trace,cacheOnly=false) {
  if(!valid(nick))throw Error('data')
  const name=nick.toLowerCase(),slot='lab:cs2v4:'+name
  trace?.stage('cache')
  const hit=await cache.get(slot)
  trace?.log(hit?'cache.hit':'cache.miss',{endpoint:'player'})
  if(hit)return hit
  const known=await read('lab:pid:'+name)
  const saved=known?await read('lab:aggregate:'+known):null
  const restore=()=>({...saved,staleAt:saved.asOf})
  if(saved&&saved.nick.toLowerCase()===name&&(cacheOnly||Date.now()-saved.asOf<900000))return Date.now()-saved.asOf<900000?saved:restore()
  let release
  try{
    release=await lock('player:'+name)
    const get=await reserve(trace)
    const p=await get('?nickname='+encodeURIComponent(nick),'player')
    if(!p?.games?.cs2)throw Error('missing')
    if(!/^[a-zA-Z0-9-]{1,64}$/.test(p.player_id)||!valid(p.nickname))throw Error('data')
    await rememberFriends(p)
    const profile={...normalize(p,await get('/'+p.player_id+'/stats/cs2','stats')),playerId:p.player_id,asOf:Date.now()}
    const ttl=7*86400
    await kv.set('lab:aggregate:'+p.player_id,profile,{ttl})
    await kv.set('lab:pid:'+name,p.player_id,{ttl})
    try{await cache.set(slot,profile,{ttl:900})}catch{}
    return profile
  }catch(e){
    if(saved?.nick?.toLowerCase()===name&&e.message!=='missing'){trace?.log('cache.stale',{endpoint:'player'});return {...restore(),...(e.message==='limit'?{warning:e}:{})}}
    throw e
  }finally{if(release)await release()}
}

function deny(trace,seconds){
 trace?.log('quota.denied')
 throw Object.assign(Error('limit'),{seconds})
}
// Provider-driven cooldown only. Keep rolling admissions as best-effort telemetry,
 // not an artificial request ceiling. Do not touch the previous release counters.
async function checkCooldown(trace){
 const until=await read('lab:cooldown')
 if(typeof until==='number'&&until>Date.now())deny(trace,(until-Date.now())/1000)
 if(until&&typeof until!=='number')deny(trace,60)
}
async function meter(trace){
 const budget='lab:admissions:v2'
 for(let tries=0;tries<4;tries++){
  const prev=await read(budget),now=Date.now()
  const active=(Array.isArray(prev)?prev:[]).filter(ts=>ts>now-86400000).slice(-4095)
  if((await kv.compareAndSwap(budget,prev,[...active,now],{ttl:86400})).ok)return
 }
 trace?.log('quota.telemetry.contended')
}
function retrySeconds(value,now=Date.now()){
 const raw=String(value??'').trim()
 const n=/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-now)/1000)
 return Number.isFinite(n)&&n>0?Math.min(86400,Math.max(60,n)):60
}
async function throttle(seconds){
 const now=Date.now(),until=now+seconds*1000
 for(let tries=0;tries<6;tries++){
   const prev=await read('lab:cooldown')
   if(typeof prev==='number'&&prev>=until)return (prev-now)/1000
   if((await kv.compareAndSwap('lab:cooldown',prev,until,{ttl:seconds})).ok)return seconds
 }
 const prev=await read('lab:cooldown')
 const next=Math.max(typeof prev==='number'?prev:0,until),ttl=Math.ceil((next-Date.now())/1000)
 await kv.set('lab:cooldown',next,{ttl:Math.max(1,ttl)})
 return Math.max(1,ttl)
}
export async function reserve(trace){
  trace?.stage('quota')
  const key=await read('faceit:api:v1')
  if(!key)throw Error('key')
  await checkCooldown(trace)
  async function get(path,endpoint) {
    await checkCooldown(trace)
    try{await meter(trace)}catch{trace?.log('quota.telemetry.failed')}
    await checkCooldown(trace)
    trace?.stage(endpoint)
    const start=Date.now()
    let r
    try {r = await fetch('https://open.faceit.com/data/v4'+(endpoint==='detail'?path:'/players'+path),
      {headers:{Authorization:'Bearer '+key},redirect:'error'})}
    finally {
      trace?.log('faceit.request',{endpoint,status:r?.status??'failed',durationMs:Date.now()-start})
    }
    if (r.status === 404) throw Error('missing')
    if ([401,403].includes(r.status)) throw Error('auth')
    if (r.status === 429) {
      const ttl=await throttle(retrySeconds(r.headers?.get('retry-after')))
      throw Object.assign(Error('limit'),{seconds:ttl})
    }
    if (r.status !== 200) throw Error('http')
    return r.json()
  }
  return get
}
export async function recent(p,tr,limit=20,request){
  if(![10,20,50,100].includes(limit))throw Error("data")
  if(!p.playerId)return []
  const slot='lab:games:'+p.playerId
  const saved=await read(slot)
  const cached=saved?.rows
  const fromSaved=()=>{if(Date.now()-saved.asOf>900000)p.staleAt=Math.min(p.staleAt??Infinity,saved.asOf);return cached.slice(0,limit)}
  if(cached&&Date.now()-saved.asOf<900000){tr.log('cache.hit',{endpoint:'matches'});return fromSaved()}
  for(const n of [100,50,20,10]){
    if(n<limit)continue
    const hit=await cache.get('lab:form2:'+n+':'+p.playerId)
    if(Array.isArray(hit)){tr.log('cache.hit',{endpoint:'matches'});return hit.slice(0,limit)}
  }
  tr.log('cache.miss',{endpoint:'matches'})
  if(request===false||request==='prefer'&&cached)return cached?fromSaved():[]
  let release
  try{
  release=await lock('games:'+p.playerId)
  const get=typeof request==='function'?request:await reserve(tr)
  const data=await get('/'+p.playerId+'/games/cs2/stats?limit=100','matches')
  const seen=new Set()
  const rows=(data.items??[]).map(x=>x.stats).filter(s=>s&&['0','1'].includes(String(s.Result)))
    .map(s=>({id:/^[a-f0-9-]{36,40}$/i.test(s['Match Id'])?s['Match Id']:null,competitive:s.Game==='cs2'&&s['Game Mode']==='5v5',finishedAt:finishedAt(s['Match Finished At']),win:+s.Result,
      map:String(s.Map||'—').replace(/^de_/,'').slice(0,18),kills:number(s.Kills),
      deaths:number(s.Deaths),assists:number(s.Assists),hs:number(s['Headshots %']),
      kd:number(s['K/D Ratio']),adr:number(s.ADR),score:String(s.Score??'').slice(0,12)}))
    .sort((a,b)=>b.finishedAt-a.finishedAt).filter(g=>!g.id||g.finishedAt&&!seen.has(g.id)&&seen.add(g.id))
  if(rows.length){
    await kv.set(slot,{asOf:Date.now(),rows},{ttl:7*86400})
    try{await cache.set('lab:form2:100:'+p.playerId,rows,{ttl:900})}catch{}
  }else if(cached)return fromSaved()
  return rows.slice(0,limit)
  }catch(e){
    if(cached){tr.log('cache.stale',{endpoint:'matches'});if(e?.message==='limit')p.warning=e;return fromSaved()}
    throw e
  }finally{if(release)await release()}
}
