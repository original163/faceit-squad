export function formCard(p,img,lang,{T,R,name,portrait}){
 const tr=(ru,en)=>lang==='ru'?ru:en;
 const f=p.form,{rows,matches,screen}=f;
 const accent=({minimal:'#bbceea',neon:'#51fbea'})[p.theme]||'#ff7438';
 const muted='#abbbd0',white='#f6f8ff',green='#4de0aa',red='#ff7884',line='#39393e';
 const color=v=>v?green:red;
 const mid=(v,x,y,size,c)=>T(v,x,y,size,c,'middle');
 const end=(v,x,y,size,c)=>T(v,x,y,size,c,'end');
 let s=R(0,0,900,8,accent)+R(44,162,812,2,line);
 if(img)s+=portrait(img,100,85,46,accent,'form');
 else s+=R(44,34,106,106,accent,24)+mid(p.nick[0].toUpperCase(),97,110,70,'#090e17');
 s+=T('FACEIT   /   SQUAD',180,66,27,accent)+name(p.nick,180,123,52,420);
 s+=end(f.title.toUpperCase(),856,68,screen==='log'?27:32,white)+end(screen==='log'?f.range:tr('Матчей: ','Matches: ')+p.period,856,119,32,muted);
 if(screen==='form'){
  const xs=[166,450,734];
  rows.slice(0,3).forEach((r,i)=>{
   s+=mid(r.label.toUpperCase(),xs[i],226,31,muted)+mid(r.value,xs[i],310,76,white);
  });
  const games=matches.slice().reverse();
  s+=R(32,348,836,337,'#202024',24)+T(tr('K/D по матчам','K/D by match'),60,403,35,white)+end(tr('Новые справа →','Latest on right →'),836,403,28,muted);
  const max=Math.max(1.5,...games.map(g=>Number(g.kd)||0));
  const y=v=>622-174*v/max;
  const x=i=>148+675*(games.length===1?0.5:i/(games.length-1));
  for(const v of [max,1,0]){
   if(v===max&&y(1)-y(max)<34)continue;
   s+=end(v.toFixed(1),124,y(v)+10,27,muted)+'<path d="M148 '+y(v)+' H823" stroke="'+(v===1?'#7386a0':line)+'" stroke-width="2" stroke-dasharray="7 6"/>';
  }
  let path='',prev=false;
  games.forEach((g,i)=>{
   if(g.kd==='—'){prev=false;return}
   path+=(prev?'L':'M')+x(i)+' '+y(+g.kd);
   prev=true;
  });
  if(path)s+='<path d="'+path+'" stroke="'+accent+'" stroke-width="'+(games.length>50?4:6)+'" fill="none" stroke-linejoin="round"/>';
  else s+=mid(tr('Нет данных K/D','No K/D data'),482,525,32,muted);
  const step=Math.min(62,690/games.length);
  games.forEach((g,i)=>{
   if(g.kd!=='—')s+='<circle cx="'+x(i)+'" cy="'+y(+g.kd)+'" r="'+(games.length<=20?7:2)+'" fill="'+accent+'"/>';
   s+=R(x(i)-step*.4,645,step*.8,17,color(g.win),3);
  });
  s+=T(f.record,44,750,36,white)+end(f.series,856,750,34,color(matches[0].win));
  s+=R(44,794,812,2,line)+T(tr('В среднем за игру','Per match'),44,848,32,muted);
  rows.slice(4).forEach((r,i)=>{s+=T(r.value,44+i*281,930,52,white)+T(r.label,164+i*281,927,29,muted)});
 }else if(screen==='trend'){
  s+=T(f.compare,44,225,38,accent);
  [tr('Раньше','Earlier'),tr('Сейчас','Now'),tr('Разница','Change')].forEach((v,i)=>{s+=end(v,[422,611,856][i],299,30,muted)});
  rows.forEach((r,i)=>{
   const y=362+i*65;
   s+=R(44,y-44,812,2,line)+T(r.label,44,y,34,muted)+end(r.before,422,y,35,white)+end(r.now,611,y,37,white)+end(r.delta,856,y,33,r.change>0?green:r.change<0?red:muted);
  });
  s+=R(44,782,812,2,line);
  [f.high,f.low].forEach((g,i)=>{
   if(!g)return;
   const y=847+67*i;
   s+=T(i?'MIN K/D':'MAX K/D',44,y,30,muted)+T(g.kd,211,y,38,i?red:green)+name(g.map,340,y,35,275)+end(g.kda,856,y,33,white);
  });
 }else{
  s+=T(tr('Сначала новые','Newest first'),44,230,33,accent)+end('K/D',660,230,30,muted)+end('ADR',832,230,30,muted);
  matches.forEach((g,i)=>{
   const y=255+i*122;
   s+=R(44,y,812,110,'#202024',16)+R(44,y+13,8,84,color(g.win),4);
   s+=name(g.map,78,y+46,38,241)+T(g.kda,78,y+88,29,muted)+mid(g.score,418,y+69,38,color(g.win))+end(g.kd,660,y+69,40,white)+end(g.adr,832,y+69,38,white);
  });
  s+=T(tr('Всего K/D/A','Total K/D/A'),44,931,33,muted)+end(f.totals,856,931,40,white);
 }
 return s;
}
