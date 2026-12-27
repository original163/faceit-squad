import {career} from './career.js';
import {finishedAt} from './last-match.js';
function num(v) {
  return v == null || String(v).trim()==='' || !Number.isFinite(+v) ? null : +v;
}
// AVG is mean kills per completed match, not K/D or career kills / total games.
// Recent sample size travels with the value; incomplete histories cannot invent an average.
export function averageKills(games){
 const count=Array.isArray(games)?games.length:0;
 const known=count>0&&games.every(g=>Number.isSafeInteger(g?.kills)&&g.kills>=0);
 return {avgKills:known?games.reduce((sum,g)=>sum+g.kills,0)/count:null,avgCount:count};
}
export function avgKillLabel(p){return Number.isSafeInteger(p.avgCount)&&p.avgCount>0?'AVG '+p.avgCount:'AVG'}
export function avgKillText(p,missing='—'){return Number.isFinite(p.avgKills)?p.avgKills.toFixed(1):missing}
// Show actual sample sizes; unequal samples must not be silently presented as the same window.
export function compareAVG(a,b){
 const count=p=>Number.isSafeInteger(p.avgCount)&&p.avgCount>0?p.avgCount:0;
 const shared=count(a)>0&&count(a)===count(b);
 const value=p=>avgKillText(p)+(shared||!count(p)||!Number.isFinite(p.avgKills)?'':' ('+count(p)+')');
 return {label:shared?'AVG '+count(a):'AVG',left:value(a),right:value(b),comparable:shared&&Number.isFinite(a.avgKills)&&Number.isFinite(b.avgKills)};
}
function mapTotals(segments){
 if(!Array.isArray(segments))return [];
 const maps=[];
 for(const segment of segments){
  if(segment?.type!=='Map'||segment.mode!=='5v5'||!segment.label)continue;
  const matches=num(segment.stats?.Matches),wins=num(segment.stats?.Wins);
  if(!Number.isInteger(matches)||matches<=0)continue;
  const v=segment.stats,c=career(v);
  maps.push({image:segment.img_regular||segment.img_small,imageSmall:segment.img_small,kd:num(v['Average K/D Ratio']),adr:num(v.ADR),hs:num(v['Average Headshots %']),
   entry:c.entry,first:c.first,solo:c.solo,soloWins:c.soloWins,sniper:c.sniper,utility:num(v['Utility Damage per Round']),mvp:num(v.MVPs),kills:num(v.Kills),rounds:num(v.Rounds),
   map:String(segment.label).replace(/^de_/i,''),matches,
   wins:Number.isInteger(wins)&&wins>=0&&wins<=matches?wins:null});
 }
 return maps;
}
export function normalize(p,s){
  const g=p.games?.cs2, l=s?.lifetime;
  if(!g) return {error:'У игрока нет профиля CS2.'};
  if(!l) return {error:'Статистика CS2 недоступна.'};
  const matches=num(l.Matches), wins=num(l.Wins);
  return {career:career(l),nick:p.nickname,maps:mapTotals(s.segments),country:typeof p.country==='string'?p.country.toLowerCase():'',
    avatar:typeof p.avatar==='string'?p.avatar:'',level:num(g.skill_level),elo:num(g.faceit_elo),matches,wins,
    wr:num(l['Win Rate %']) ?? (matches && wins!==null ? wins*100/matches : null),
    adr:num(l.ADR),current:num(l['Current Win Streak']),kd:num(l['Average K/D Ratio']),hs:num(l['Average Headshots %']),streak:num(l['Longest Win Streak']),
    recent:Array.isArray(l['Recent Results'])?l['Recent Results'].map(String).filter(x=>/^[01]$/.test(x)).slice(0,5):[]};
}
export async function lookup(nick,key,request,cache,profile=false,limit=20){
  if(typeof nick!=='string'|| !/^[a-zA-Z0-9_-]{1,32}$/.test(nick)) return {error:'Проверь ник FACEIT.'};
  if(!key) return {error:'Ключ FACEIT ещё не подключён.',offline:true};
  const id='cs2v3:'+nick.toLowerCase();
  async function get(path){
    const res=await request('https://open.faceit.com/data/v4/players'+path,{headers:{Authorization:'Bearer '+key}});
    if(!res.ok) throw res.status;
    return res.json();
  }
  try{
    const hit=await cache?.get(id);
    const p=hit?null:await get('?nickname='+encodeURIComponent(nick));
    if(!hit&&!p.games?.cs2) return {error:'У игрока нет профиля CS2.'};
    const playerId=hit?.playerId??p.player_id;
    const [player,games]=await Promise.all([
      hit?hit.player:get('/'+encodeURIComponent(playerId)+'/stats/cs2').then(s=>normalize(p,s)),
      profile?recent(nick,key,request,cache,playerId,limit):null
    ]);
    if(!hit&&!player.error) await cache?.set(id,{playerId,player},{ttl:180});
    return profile&&!player.error?{...player,...averageKills(games),...(games?.[0]?.finishedAt?{lastMatchAt:games[0].finishedAt}:{})}:player;
  }catch(e){
    return {error:({401:'Проверь ключ FACEIT.',403:'Нет доступа к FACEIT.',404:'Игрок или статистика CS2 не найдены.',429:'Лимит FACEIT. Попробуй позже.'})[e]||'Не удалось получить данные FACEIT. Повтори позже.'};
  }
}

export async function recent(nick,key,request,cache,playerId,limit=20){
 if(![10,20,50,100].includes(limit))return [];
 if(!/^[-_a-z0-9]{1,32}$/i.test(nick))return [];
 const id='recent4:'+limit+':'+nick.toLowerCase();
 try{
  const hit=await cache?.get(id);
  if(hit)return hit;
  const get=async path=>{
   const r=await request('https://open.faceit.com/data/v4/players'+path,{headers:{Authorization:'Bearer '+key}});
   if(!r.ok)throw Error();
   return r.json();
  };
  const uid=playerId??(await get('?nickname='+encodeURIComponent(nick))).player_id;
  const stats=await get('/'+encodeURIComponent(uid)+'/games/cs2/stats?limit='+limit);
  const games=stats.items.map(i=>i.stats).filter(s=>s&&['0','1'].includes(String(s.Result)))
   .map(s=>({finishedAt:finishedAt(s['Match Finished At']),win:+s.Result,map:String(s.Map||'—').replace(/^de_/,''),kills:num(s.Kills),deaths:num(s.Deaths),assists:num(s.Assists),hs:num(s['Headshots %']),kd:num(s['K/D Ratio']),adr:num(s.ADR),score:s.Score}))
   .sort((a,b)=>b.finishedAt-a.finishedAt).slice(0,limit);
  if(games.length)await cache?.set(id,games,{ttl:180});
  return games;
 }catch{return []}
}
