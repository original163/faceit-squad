const limits=[10,20,50,100];
const codes='abcd';
const digits=[0,2,1,1,1,1,1];
const fields=['wr','kd','adr','hs','kills','deaths','assists'];
const finite=Number.isFinite;
const fmt=(n,i)=>finite(n)?n.toFixed(digits[i])+([0,3].includes(i)?'%':''):'—';
function summary(list){
 return fields.map((field,i)=>{
  const values=list.map(g=>i?g[field]:100*g.win).filter(finite);
  return values.length?Number((values.reduce((a,b)=>a+b,0)/values.length).toFixed(digits[i])):null;
 });
}
function score(g){
 const parts=String(g.score).match(/^(\d+)\s*[/:]\s*(\d+)$/);
 return parts?parts.slice(1).map(Number).sort((a,b)=>g.win?b-a:a-b).join(' : '):'—';
}
export function formStats(list,lang){
 const tr=(ru,en)=>lang==='ru'?ru:en;
 const n=list.length,half=Math.floor(n/2);
 const wins=list.filter(g=>g.win).length;
 let streak=0,run=0;
 const best=[0,0];
 list.forEach((g,i)=>{
  run=g.win===list[i-1]?.win?run+1:1;
  best[g.win]=Math.max(best[g.win],run);
  if(i===streak&&g.win===list[0].win)streak++;
 });
 const labels=[tr('Винрейт','Win rate'),'K/D','ADR','HS',tr('Убийства','Kills'),tr('Смерти','Deaths'),tr('Ассисты','Assists')];
 const now=summary(list.slice(0,half)),before=summary(list.slice(half,2*half));
 const rows=summary(list).map((value,i)=>{
  const a=now[i],b=before[i];
  const d=a==null||b==null?null:Number((a-b).toFixed(digits[i]));
  const delta=d==null?'—':(d>0?'+':'')+d.toFixed(digits[i])+([0,3].includes(i)?tr(' п.п.',' pp'):'');
  return {label:labels[i],value:fmt(value,i),now:fmt(a,i),before:fmt(b,i),delta,change:i===5?-d:d};
 });
 const matches=list.map(g=>({id:g.id,finishedAt:g.finishedAt,map:String(g.map||'—').slice(0,18),win:g.win,score:score(g),
  kda:[g.kills,g.deaths,g.assists].map(v=>v??'—').join('/'),kd:fmt(g.kd,1),adr:fmt(g.adr,2)}));
 const ranked=matches.filter(g=>g.kd!=='—').sort((a,b)=>Number(b.kd)-Number(a.kd));
 const totals=fields.slice(4).map(k=>list.every(g=>finite(g[k]))?list.reduce((v,g)=>v+g[k],0):'—').join(' / ');
 return {rows,half,wins,streak,best,totals,matches,high:ranked[0],low:ranked.at(-1)};
}
export function finishedAt(value,now=Date.now()){
 if(!/^\d{10}(?:\d{3})?$/.test(String(value)))return null;
 const ms=String(value).length===10?Number(value)*1000:Number(value);
 return ms<=now?ms:null;
}
export async function showForm({rawOp,target,options,games,load,lang,send,btn,home,t,esc}){
 const tr=(ru,en)=>lang==='ru'?ru:en;
 // Old form0…form19 buttons still open the corresponding history page.
 const [,mode,code,index]=rawOp.match(/^(form|trend|log)([a-d]?)(\d{0,2})$/);
 const screen=mode==='trend'?'form':mode==='form'&&index?'log':mode;
 const limit=code?limits[codes.indexOf(code)]:options.limit;
 const suffix=codes[limits.indexOf(limit)];
 const link=(op,page='')=>op+suffix+page+':'+target;
 const list=await games(target,limit);
 if(!list.length)return send(t('Не удалось получить историю матчей.'),[[btn(t('Повторить'),link(screen)),home()]]);
 const n=list.length, page=Math.min(Number(index),Math.ceil(n/5)-1),start=page*5;
 const stats=formStats(list,lang);
 const {rows,half,wins,streak,totals,matches,high,low}=stats;
 const titles={form:tr('Форма','Form'),trend:tr('Аналитика','Analysis'),log:tr('История матчей','Match history')};
 const title=titles[screen];
 const w=tr('В','W'),l=tr('П','L');
 const record=w+' '+wins+'   /   '+l+' '+(n-wins);
 const won=!!list[0].win;
 const plural=streak%100>=11&&streak%100<=14?2:streak%10===1?0:[2,3,4].includes(streak%10)?1:2;
 const noun=tr((won?['победа','победы','побед']:['поражение','поражения','поражений'])[plural],
  won?(streak===1?'win':'wins'):(streak===1?'loss':'losses'));
 const series=streak+' '+noun+(streak>1?tr(' подряд',' in a row'):'');
 const selected=matches.slice(start,start+5);
 const range=(start+1)+'–'+(start+selected.length)+tr(' из ',' of ')+n;
 const compare=half?tr('Последние ','Latest ')+half+tr(' против предыдущих ',' vs previous ')+half:tr('Нужно хотя бы 2 матча','At least 2 matches needed');
 let caption=target+' · '+title+' · '+(screen==='log'?range:tr('Игр: ','Games: ')+n);
 if(screen==='trend'&&half){
  const key=rows.slice(0,4);
  for(const sign of [1,-1]){
   const changed=key.filter(r=>sign*r.change>0).map(r=>r.label+' '+r.delta);
   if(changed.length)caption+='\n'+(sign>0?'↗ ':'↘ ')+changed.join(' · ');
  }
  caption+='\n'+tr('Самые длинные серии','Longest streaks')+' · '+w+' '+stats.best[1]+' / '+l+' '+stats.best[0];
 }
 let text='📈 <b>'+caption+'</b>\n';
 if(screen==='form')text+=record+'   ·   '+series+'\n'+rows.map(r=>r.label+'  '+r.value).join('\n');
 if(screen==='trend'){
  text+=compare+'\n'+rows.map(r=>r.label+'   '+r.before+' → '+r.now+'   '+r.delta).join('\n');
  if(high)text+='\nMax K/D   '+esc(high.map)+'   '+high.kd+'\nMin K/D   '+esc(low.map)+'   '+low.kd;
 }
 if(screen==='log')text+=tr('Свежие игры сверху','Newest first')+'\n'+selected.map(g=>(g.win?'🟢':'🔴')+' <b>'+esc(g.map)+'</b>   '+g.score+'\nK/D/A  '+g.kda+'   ·   K/D '+g.kd+'   ·   ADR '+g.adr).join('\n');
 text+='\nΣ K / D / A   '+totals;
 const keyboard=[limits.map((v,i)=>btn((v===limit?'✓ ':'')+v,screen+codes[i]+':'+target,v===limit?'primary':undefined))];
 if(screen==='log'&&n>5){
  const nav=[];
  if(page)nav.push(btn(tr('‹ Новее','‹ Newer'),link('log',page-1)));
  if(start+5<n)nav.push(btn(tr('Старее ›','Older ›'),link('log',page+1)));
  keyboard.push(nav);
 }
 keyboard.push(Object.keys(titles).filter(k=>k!==screen&&k!=='trend').map(k=>btn(k==='form'?tr('‹ Назад','‹ Back'):titles[k],link(k))),
  [btn(t('🗺  Карты'),'maps:'+target),btn(t('👤  Профиль'),'view:'+target),home()]);
 if(screen==='log'){
  const choices=selected.flatMap((g,i)=>g.id?[btn(String(i+1),'game'+suffix+page+'_'+g.id+':'+target)]:[])
  if(choices.length)keyboard.splice(1,0,choices)
 }
 const profile=options.art?null:await load(target);
 const form={screen,title,record,series,range,compare,...stats,matches:screen==='log'?selected:matches};
 const player={nick:target,period:n,theme:options.theme,avatar:profile?.avatar,form};
 return send(text,keyboard,{},{players:[player],caption});
}
