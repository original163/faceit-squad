import {averageKills,avgKillText} from './player.js';
const limits=[10,20,50,100,null],codes='abcde',size=5;
const key=name=>String(name||'—').trim().toLowerCase().replace(/^de_/,'').replace(/[ _-]/g,'').replace(/^dustii$/,'dust2');
// Stable callback even if the order changes after another match.
function token(name){
 let hash=0;
 for(const c of key(name))hash=(Math.imul(hash,31)+c.codePointAt(0))>>>0;
 return Array.from({length:7},()=>{const v=hash%26;hash=Math.floor(hash/26);return String.fromCharCode(97+v)}).join('');
}
const mean=(rows,k)=>{
 const values=rows.map(g=>g[k]).filter(Number.isFinite);
 return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
};
const format=(v,d=0)=>Number.isFinite(v)?v.toFixed(d):'—';
const pct=v=>Number.isFinite(v)?Math.round(v)+'%':'—';
export function mapRows(list,segments){
 const grouped=new Map();
 for(const g of list||[]){
  const id=key(g.map);
  if(!grouped.has(id))grouped.set(id,[]);
  grouped.get(id).push(g);
 }
 const lifetime=new Map(segments.map(s=>[key(s.map),s]));
 const rows=list?[...grouped].map(([id,games])=>({
  map:games[0].map||'—',matches:games.length,wins:games.filter(g=>g.win).length,
  kd:mean(games,'kd'),adr:mean(games,'adr'),hs:mean(games,'hs'),...averageKills(games)
 })):segments;
 return rows.slice().sort((a,b)=>b.matches-a.matches||a.map.localeCompare(b.map)).map(r=>{
  const id=key(r.map),base=lifetime.get(id);
  const title=id==='dust2'?'Dust II':r.map.replace(/^de_/i,'').replace(/^./,v=>v.toUpperCase()).slice(0,24);
  const rate=Number.isFinite(r.wins)?100*r.wins/r.matches:null;
  const avgKills=list?r.avgKills:Number.isSafeInteger(r.kills)&&r.kills>=0&&Number.isSafeInteger(r.matches)&&r.matches>0?r.kills/r.matches:null;
  return {title,map:r.map,id:token(r.map),image:base?.image,imageSmall:base?.imageSmall,base,matches:r.matches,wins:r.wins,rate,wr:pct(rate),
   avg:avgKillText({avgKills}),kd:format(r.kd,2),adr:format(r.adr,1),hs:pct(r.hs)};
 });
}
export async function showMaps({rawOp,target,options,games,load,lang,send,btn,home,t,esc}){
 const tr=(ru,en)=>lang==='ru'?ru:en;
 const [,mode,choice,which,index]=rawOp.match(/^(maps|allmaps|arena)([a-e]?)([a-z]{7})?(\d{0,2})$/);
 const code=mode==='allmaps'?'e':choice||codes[limits.indexOf(options.limit)];
 const limit=limits[codes.indexOf(code)];
 const [player,list]=await Promise.all([load(target),limit?games(target,limit):null]);
 const rows=mapRows(list,player.maps||[]);
 const overview=(page=0)=>'maps'+code+page+':'+target;
 const detail=r=>'arena'+code+r.id+':'+target;
 const profile=btn(t('👤  Профиль'),'view:'+target);
 const nav=[btn(t('📊  Форма'),'form:'+target),profile,home()];
 const periods=limits.map((v,i)=>btn((v===limit?'✓ ':'')+(v??tr('Все','All')),'maps'+codes[i]+':'+target,v===limit?'primary':undefined));
 if(!rows.length)return send(esc(limit?t('Не удалось получить историю матчей.'):t(player.error)||t('FACEIT не вернул статистику карт 5v5 за всё время.')),[periods,nav]);
 const count=rows.reduce((n,r)=>n+r.matches,0);
 const selected=mode==='arena'?rows.findIndex(r=>r.id===which):-1;
 const pages=Math.ceil(rows.length/size);
 const page=selected>=0?Math.floor(selected/size):Math.min(pages-1,Number(index)*(choice?1:2));
 const visible=selected>=0?[rows[selected]]:rows.slice(page*size,(page+1)*size);
 const extra=[],keyboard=[];
 if(selected>=0){
  const r=rows[selected],b=r.base;
  const ratio=(n,d)=>n!=null&&d>0?pct(100*n/d):'—';
  const share=(n,d)=>Number.isFinite(n)&&n>=0&&Number.isFinite(d)&&d>0&&n<=d?(100*n/d).toFixed(1)+'%':'—';
  if(b)extra.push(
   [tr('Победы в первых дуэлях','Opening duels won'),ratio(b.first,b.entry)],
   [tr('Победы 1v1','1v1 wins'),ratio(b.soloWins,b.solo)],
   [tr('Урон гранат за раунд','Utility damage per round'),format(b.utility,2)],
   [tr('Доля снайперских убийств','Sniper share of kills'),share(b.sniper,b.kills)],
   [tr('Раунды с MVP','Rounds with MVP'),share(b.mvp,b.rounds)]);
  if(rows.length>1)keyboard.push([btn(tr('‹ Предыдущая','‹ Previous'),detail(rows[(selected+rows.length-1)%rows.length])),btn(tr('Следующая ›','Next ›'),detail(rows[(selected+1)%rows.length]))]);
  keyboard.push([btn(tr('🗺 Все карты','🗺 All maps'),overview(page)),profile,home()]);
 }else{
  keyboard.push(periods);
  for(let i=0;i<visible.length;i+=3)keyboard.push(visible.slice(i,i+3).map(r=>btn(r.title,detail(r))));
  const pager=[];
  if(page>0)pager.push(btn(t('‹  Назад'),overview(page-1)));
  if(page+1<pages)pager.push(btn(t('Далее  ›'),overview(page+1)));
  if(pager.length)keyboard.push(pager);
  keyboard.push(nav);
 }
 const heading=limit?t('Последние матчи'):t('За всё время · 5v5');
 const lines=visible.map(r=>'<b>'+esc(r.map)+'</b> · '+(r.wins??'—')+t(' из ')+r.matches+' · '+r.wr+' · AVG '+r.avg+' · K/D '+r.kd+' · ADR '+r.adr);
 if(selected>=0)lines.push('HS '+visible[0].hs,t('За всё время · 5v5'),...extra.map(([k,v])=>k+'   '+v));
 const text='📊  <b>'+esc(target)+t('</b>   ·   Карты CS2\n')+heading+t('   ·   Игр: ')+count+'\n\n'+lines.join('\n');
 const wins=rows.every(r=>Number.isSafeInteger(r.wins)&&r.wins>=0&&r.wins<=r.matches)?rows.reduce((n,r)=>n+r.wins,0):null;
 const mapView={count,wins,selected,page,pages,total:rows.length,extra,lifetime:!limit,rows:visible.map(({base,...r})=>r)};
 return send(text,keyboard,{},{players:[{nick:target,period:limit?count:undefined,theme:options.theme,zone:options.zone,staleAt:list?.staleAt??player.staleAt,warning:list?.warning??player.warning,mapView}],caption:''});
}
