import {backdrop} from './backdrop.js';
const fg='#f7f9ff',grey='#b4c0d0',bg='#101013',panel='#222226',track='#303b4e',orange='#ff793d',mint='#55dfbe',blue='#6bc9ff';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const T=(s,x,y,size,color=fg,a='start')=>`<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${a}">${esc(s)}</text>`;
const R=(x,y,w,h,fill,r=0)=>w>0&&h>0?`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(r,w/2,h/2)}" fill="${fill}"/>`:'';
const pct=(n,total)=>total?Math.round(n*100/total)+'%':'—';
const small=n=>n>=100000?(n/1000).toFixed(0)+' тыс.':n;
export const tabs={overview:'Обзор',growth:'Рост',hours:'По часам',sources:'Источники',retention:'Удержание'};
function ring(x,y,r,n,total,color){
 const c=2*Math.PI*r,part=total?n/total*c:0;
 const arc=(stroke,len)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${stroke}" stroke-width="24" stroke-dasharray="${len} ${c}" transform="rotate(-90 ${x} ${y})"/>`;
 return arc(track,c)+(part?arc(color,part):'')+T(pct(n,total),x,y+17,51,fg,'middle');
}
function columns(values){
 return values.map(([label,n],i)=>{
  const x=44+i*291;
  return R(x,174,268,158,panel,22)+T(label,x+23,222,31,grey)+T(small(n),x+22,305,69,i===0?orange:fg);
 }).join('');
}
function bars(values,y,color,source=false){
 const max=Math.max(1,...values.map(x=>x.count));
 let g=T(source?'Источник':'Раздел',48,y,30,grey)+T(source?'Запуски':'Открытия',693,y,30,grey,'end')+T('Люди',881,y,30,grey,'end');
 values.forEach(({name,count,users},i)=>{
  const top=y+54+i*80;
  g+=T(name,48,top+12,source?31:34)+T(count,689,top+12,36,fg,'end')+T(users,879,top+12,36,color,'end');
  const start=source?344:274,w=source?226:296;
  g+=R(start,top-9,w,17,track,9)+R(start,top-9,count?Math.max(5,w*count/max):0,17,color,9);
 });
 return g;
}
function overview(s){
 return columns([['С запуска',s.growth.total],['Новые сегодня','+'+s.growth.fresh],['Активные',s.users]])+
  R(44,359,850,265,panel,24)+ring(188,492,94,s.engaged,s.users,mint)+
  T('Смотрели статистику',340,442,41)+T(s.engaged+' из '+s.users,340,515,58,mint)+
  T('Группы '+s.groups+'   /   Ответы '+s.events,340,572,31,grey)+
  T('Популярность разделов',46,711,44)+bars(s.sections,778,orange);
}
function growth(s){
 const {total,fresh,returning,recent,cohorts}=s.growth;
 let g=columns([['Всего',total],['Новые сегодня','+'+fresh],['Вернулись',returning]]);
 g+=T('С 14 декабря 2026',46,401,36)+T('Всего пользователей',892,401,31,grey,'end');
 const nDays=Math.max(1,(Date.parse(s.date)-Date.parse('2026-12-14'))/86400000);
 let sum=0,path='M65 695';
 for(const item of cohorts){
  sum+=item.n;
  const x=65+806*(Date.parse(item.d)-Date.parse('2026-12-14'))/86400000/nDays;
  path+='H'+x+'V'+(695-205*sum/Math.max(1,total));
 }
 path+='H871';
 g+=R(44,431,850,293,panel,20)+'<path d="'+path+'V695H65Z" fill="'+orange+'" opacity=".12"/><path d="'+path+'" stroke="'+orange+'" stroke-width="6" fill="none"/>';
 g+=T('14.12.26',69,680,27,grey)+T(total,868,475,32,orange,'end');
 g+=T('Новые по дням',46,790,38);
 const max=Math.max(1,...recent.map(r=>r.n));
 recent.forEach(({d,n},i)=>{
  const x=108+i*119,h=n*199/max;
  g+=R(x-32,1060-h,64,h,mint,7)+T('+'+n,x,1040-h,29,fg,'middle')+T(d.slice(5).split('-').reverse().join('.'),x,1106,28,grey,'middle');
 });
 return g+T('Первое обращение в личке или группе',46,1170,30,grey);
}
function hours(s){
 const data=s.hourly,total=data.reduce((n,x)=>n+x.n,0),peak=Math.max(...data.map(x=>x.n),0);
 const peakHour=data.find(x=>x.n===peak);
 const hour=h=>String(h).padStart(2,'0');
 let g=T('Ответы по часам',46,217,46)+T('С '+s.first+' до '+s.time,46,273,32,grey)+
  R(44,314,850,435,panel,24);
 const step=708/Math.max(data.length,1),height=239,baseline=652;
 if(total){
  const max=2*Math.ceil(peak/2);
  for(const ratio of [0,.5,1]){
   const y=baseline-height*ratio;
   g+=R(142,y,710,2,track)+T(max*ratio,124,y+9,26,grey,'end');
  }
  data.forEach(({h,n},i)=>{
   const w=Math.min(118,step*.66),x=143+(i+.5)*step,bar=height*n/max;
   g+=R(x-w/2,baseline-bar,w,bar,n===peak?orange:blue,7);
   if(n&&(data.length<=10||h===peakHour.h))g+=T(n,x,baseline-bar-14,31,fg,'middle');
   if(i%Math.ceil(data.length/10)===0)g+=T(hour(h),x,704,28,grey,'middle');
  });
 }else{
  g+=T('Пока нет ответов',469,510,43,fg,'middle')+T('График появится после первой активности',469,569,30,grey,'middle');
 }
 g+=T('За период',48,824,33,grey)+T(total,48,893,57)+T('Пик за час',455,824,33,grey)+
  T(peak?peak+'  ·  '+hour(peakHour.h)+' ч':'—',455,893,52,orange);
 const priv=s.events-s.groupEvents,split=s.events?850*priv/s.events:0;
 return g+R(44,938,850,2,track)+T('Где отвечал бот за день',46,1010,41)+
  R(44,1053,850,29,track,14)+R(44,1053,split,29,blue,10)+R(44+split,1053,s.events?850-split:0,29,mint,10)+
  T('Личка  ·  '+priv,46,1147,35,blue)+T('Группы  ·  '+s.groupEvents,892,1147,35,mint,'end');
}
function sourcesChart(s){
 let g=T('Откуда приходят',46,216,46)+R(44,263,850,180,panel,24)+
  T('Запусков бота',75,319,31,grey)+T(s.starts,75,405,69,orange)+
  T('Уникальных людей',465,319,31,grey)+T(s.started,465,405,69,mint);
 if(!s.sources.length)return g+T('Сегодня запусков пока нет',468,624,39,grey,'middle');
 g+=bars(s.sources,530,mint,true);
 const bottom=535+80*s.sources.length;
 return g+R(44,bottom+24,850,2,track)+T('Засчитывается запуск бота по ссылке.',46,bottom+90,32,grey)+
  T('Один человек может быть в разных строках.',46,bottom+139,32,grey);
}
function retentionChart({retention:r}){
 let g=columns([['DAU · день',r.dau],['WAU · 7 дней',r.wau],['MAU · 30 дней',r.mau]]);
 g+=T('Возврат в точный день',46,401,41)+T('Первые визиты за 90 дней',46,449,30,grey);
 g+=T('Завершённые дни',245,514,29,grey)+T('Сегодня',885,514,29,grey,'end');
 r.days.forEach(({n,returned,eligible,today,live},i)=>{
  const y=583+92*i;
  g+=T('D'+n,46,y,40)+T(pct(returned,eligible),244,y,41,mint)+
    T(eligible?returned+' / '+eligible:'—',605,y,33,grey,'end')+T(today?live+' / '+today:'—',885,y,35,orange,'end');
  g+=R(45,y+25,842,2,track);
 });
 g+=T('Вернулись / могли вернуться. Сегодня ещё идёт.',46,845,30,grey);
 [['Сохранено профилей',r.linked],['Групп с активностью в 2+ дня из 7',r.regular],['Делились за 30 дней',r.shares]].forEach(([label,value],i)=>{
  g+=T(label,46,924+i*82,34)+T(value??'—',885,924+i*82,40,blue,'end');
 });
 return g+T('Отправки учитываются по сигналам Telegram.',46,1160,29,grey);
}
export function chart(s,tab='overview'){
 const height=tab==='sources'?Math.max(780,725+s.sources.length*80):1198;
 const title=tab==='overview'?'Сегодня':tabs[tab];
 const body=tab==='retention'?retentionChart(s):tab==='growth'?growth(s):tab==='hours'?hours(s):tab==='sources'?sourcesChart(s):overview(s);
 return `<svg xmlns="http://www.w3.org/2000/svg" width="938" height="${height}" viewBox="0 0 938 ${height}" role="img" aria-label="${title}" font-family="${process.platform==='linux'?'Liberation Sans':'Arial'},Arial,sans-serif" font-weight="700">`+
  '<g transform="scale(1.043 1)">'+backdrop(height,'classic')+'</g>'+R(46,57,11,17,orange,3)+R(64,46,11,28,orange,3)+R(82,34,11,40,orange,3)+
  T('FACEIT SQUAD',113,71,34,orange)+T('Самара  ·  '+s.time,892,72,32,grey,'end')+
  T(tab==='retention'?'Удержание':tab==='growth'?'Рост аудитории':'Сегодня',45,139,49)+T(s.date.split('-').reverse().join('.'),892,137,32,grey,'end')+body+'</svg>';
}
export function dashboardHTML(s,sources){
 return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FACEIT Squad · Сегодня</title>
 <style>*{box-sizing:border-box}body{background:${bg};color:${fg};font:16px system-ui;margin:0 auto;max-width:640px}svg{display:block;width:100%;height:auto}nav{display:flex;flex-wrap:wrap;padding:12px;gap:6px;position:sticky;top:0;background:${bg}}button{color:white;background:${panel};border:0;border-radius:12px;padding:13px 3px;flex:1 0 94px;font:bold 15px system-ui;cursor:pointer}button[aria-pressed=true]{color:${bg};background:${orange}}footer,details{margin:18px 24px;color:${grey};line-height:1.55}a{display:block;color:${blue};margin:12px auto}</style>
 <nav>${Object.entries(tabs).map(([id,t])=>`<button aria-pressed="${id==='overview'}" data-id="${id}">${t}</button>`).join('')}</nav>
 ${Object.keys(tabs).map(id=>`<section id="${id}" ${id==='overview'?'':'hidden'}>${chart(s,id)}</section>`).join('')}
 <footer>Снимок на ${s.time} по Самаре. Для свежих данных запусти «Обновить статистику.command» на Mac.</footer>
 <details><summary>Ссылки для продвижения</summary>${['friends','cs2','clips','stream'].map(k=>`<a href="https://t.me/FaceitOriginalBot?start=${k}">${sources[k]}</a>`).join('')}</details>
 <script>document.querySelectorAll('button').forEach(b=>b.onclick=()=>{document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==b.dataset.id);document.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));window.scrollTo(0,0)})</script></html>`;
}
