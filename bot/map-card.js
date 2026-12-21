import {avatar} from './identity.js';
const muted='#d0d1d8',white='#ffffff';
const color=v=>v==null?muted:v<45?'#ff8086':v<55?'#ffb25b':'#59edb1';
function banner(img,i,y,h){
 const path='<rect x="36" y="'+y+'" width="828" height="'+h+'" rx="17"/>';
 const id='map'+i;
 const scene=img?`<image x="36" y="${y}" width="828" height="${h}" preserveAspectRatio="xMidYMid slice" xlink:href="${img.src}"/>`:'';
 return `<defs><clipPath id="${id}">${path}</clipPath></defs><g clip-path="url(#${id})">
 <g fill="#282831">${path}</g>${scene}<g fill="url(#mapShade)">${path}</g></g>`;
}
export async function mapCard(p,lang,{T,R,name}){
 const ru=lang==='ru',v=p.mapView,detail=v.selected>=0;
 const accent=p.theme==='neon'?'#54ffde':p.theme==='minimal'?'#d0d7e3':'#ff793d';
 const end=(s,x,y,n,c)=>T(s,x,y,n,c,'end');
 const mid=(s,x,y,n,c)=>T(s,x,y,n,c,'middle');
 const images=await Promise.all(v.rows.map(r=>avatar(r.image,fetch,86400000)));
 let s=`<defs><linearGradient id="mapShade" x1="0%" y1="0%" x2="${detail?'0%':'100%'}" y2="${detail?'100%':'0%'}">
 <stop stop-color="#08090e" stop-opacity="${detail?0.06:0.72}"/><stop offset="40%" stop-color="#090a0f" stop-opacity="${detail?0.22:0.55}"/>
 <stop offset="68%" stop-color="#0a0b10" stop-opacity="${detail?0.72:0.90}"/><stop offset="100%" stop-color="#101116" stop-opacity=".99"/></linearGradient></defs>`;
 s+=T('FACEIT   /   SQUAD',44,63,29,accent)+name(p.nick,44,124,50,495);
 const index=detail?(v.selected+1)+' / '+v.total:(v.pages>1?(v.page+1)+' / '+v.pages:'');
 s+=end((ru?'КАРТЫ':'MAPS')+(index?'   '+index:''),856,64,32,white);
 s+=end((p.period?(ru?'Последние ':'Last ')+v.count:(ru?'За всё время':'All time')+'  ·  5v5'),856,122,32,muted);
 const record=r=>{
  const n=r.matches;
  const word=ru?(n%100>=11&&n%100<=14?'игр':n%10===1?'игра':[2,3,4].includes(n%10)?'игры':'игр'):(n===1?'game':'games');
  return n+' '+word+'  ·  '+(r.wins??'—')+(ru?'В / ':'W / ')+(r.wins==null?'—':n-r.wins)+(ru?'П':'L');
 };
 if(detail){
  const r=v.rows[0];
  s+=banner(images[0],0,160,301)+name(r.title.toUpperCase(),62,372,66,535)+T(record(r),64,430,34,white);
  s+=end(r.wr,833,387,74,color(r.rate))+end(ru?'ВИНРЕЙТ':'WIN RATE',833,429,27,muted);
  [['K/D',r.kd],['ADR',r.adr],['HS',r.hs]].forEach(([label,n],i)=>{
   const x=168+i*282;
   s+=mid(label,x,516,28,muted)+mid(n,x,576,54);
  });
  s+=R(44,609,812,2,'#443e3d')+T(ru?'ЗА ВСЁ ВРЕМЯ   /   5v5':'ALL TIME   /   5v5',44,661,30,accent);
  if(!v.extra.length)s+=T(ru?'Нет данных FACEIT для этой карты':'No FACEIT data for this map',44,756,34,muted);
  v.extra.forEach(([label,n],i)=>{
   const y=721+i*55;
   s+=T(label,44,y,34,muted)+end(n,856,y,37,white);
  });
 }else{
  s+=T(ru?'КАРТА':'MAP',55,185,28,muted)+end('K/D',524,185,28,muted)+end('ADR',679,185,28,muted)+end('WR',834,185,28,muted);
  v.rows.forEach((r,i)=>{
   const y=205+i*152,c=color(r.rate);
   s+=banner(images[i],i,y,138)+name(r.title.toUpperCase(),60,y+57,43,313)+T(record(r),60,y+102,record(r).length>20?24:28,white);
   s+=end(r.kd,524,y+83,39)+end(r.adr,679,y+83,39)+end(r.wr,834,y+83,45,c);
   s+=R(60,y+119,774,7,'#52535c',3);
   if(r.rate>0)s+=R(60,y+119,774*r.rate/100,7,c,3);
  });
 }
 return s;
}
