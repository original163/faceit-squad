import {sprite} from '../art.js'
import {awardText,achievements} from './achievements.js'
const cl=v=>Math.max(0,Math.min(1,v));
function kit(box,text,label){
 const rect=(x,y,w,h,c=1,r=9)=>{for(let j=0;j<h;j++){const q=j<r?r-j-.5:j>=h-r?j-(h-r)+.5:0;const inset=q?Math.max(0,Math.ceil(r-Math.sqrt(Math.max(0,r*r-q*q)))):0;box(x+inset,y+j,w-2*inset,1,c)}};
 const bar=(x,y,w,h,v,c=3)=>{rect(x,y,w,h,5,Math.min(h>>1,4));const n=Math.round(w*cl(v??0));if(n>0)rect(x,y,n,h,c,0)};
 const line=(x,y,X,Y,c=3,w=2)=>{x=Math.round(x);y=Math.round(y);X=Math.round(X);Y=Math.round(Y);const dx=Math.abs(X-x),sx=x<X?1:-1,dy=-Math.abs(Y-y),sy=y<Y?1:-1;let err=dx+dy;for(;;){box(x,y,w,w,c);if(x===X&&y===Y)break;const e=2*err;if(e>=dy){err+=dy;x+=sx}if(e<=dx){err+=dx;y+=sy}}};
 const tile=(x,y,w,h,l,v)=>{rect(x,y,w,h);text(l,x+14,y+11,1.9,4,w-28,true);text(v,x+14,y+36,4.2,2,w-28,true)};
 return {rect,bar,line,tile}
}
function heading(p,title,sub,text,label){text(title,28,64,3.8,2,584,true);text(p.nick,28,107,2.1,4,284,true);label(sub,330,107,280,1.75,4)}
export function formDashboard(p,t,box,text,label){
 const f=p.form,{rect,bar,line,tile}=kit(box,text,label),chart=f.chart??[],n=p.period??f.avgCount??chart.length;
 heading(p,t('Моя форма','My form'),t('Последние ','Last ')+n+t(' матчей',' matches'),text,label);
 rect(28,143,584,269);text('AVG / '+t('УБИЙСТВА','KILLS'),44,159,1.9,4,330,true);text(f.rows?.[4]?.value??'—',44,184,6,2,258,true);label(f.rows?.[0]?.value??'—',356,181,232,4.4,2);label(t('ВИНРЕЙТ','WIN RATE'),356,224,232,1.7,4);
 const points=chart.slice(-100),x=45,y=263,w=548,h=95,max=Math.max(5,Math.ceil(Math.max(0,...points.filter(g=>Number.isFinite(g.kills)).map(g=>g.kills))/5)*5);
 const coords=points.map((g,j)=>Number.isFinite(g.kills)?[x+Math.round(j*w/Math.max(1,points.length-1)),y+Math.round(h*(1-cl(g.kills/max)))]:null);
 for(let j=1;j<coords.length;j++){const a=coords[j-1],b=coords[j];if(!a||!b)continue;for(let xx=a[0];xx<=b[0];xx++){const yy=Math.round(a[1]+(b[1]-a[1])*(xx-a[0])/Math.max(1,b[0]-a[0]));box(xx,yy,1,Math.max(0,y+h-yy),9)}}
 for(const row of [0,.5,1])box(x,y+Math.round(h*row),w,1,5);
 if(coords.some(Boolean)){for(let j=0;j<coords.length;j++){const c=coords[j];if(!c)continue;if(j&&coords[j-1])line(...coords[j-1],...c,3,2);else box(c[0],c[1],3,3,3)}text(String(max),x+2,y-14,1.25,4,50,true)}else label(t('Нет данных графика','Chart unavailable'),x,y+37,w,2,4);
 const gap=points.length>50?1:3;points.forEach((g,j)=>{const a=x+Math.floor(j*w/points.length),b=x+Math.floor((j+1)*w/points.length);box(a,369,Math.max(1,b-a-gap),16,g.win===1?6:g.win===0?7:5)});
 text(t('Старые матчи','Older matches'),45,390,1.4,4,260,true);label(t('Новые матчи','Newer matches'),350,390,240,1.4,4);
 const rows=[f.rows?.[1],f.rows?.[2],f.rows?.[3],f.rows?.[5],f.rows?.[6],{label:t('В / П','W / L'),value:Number.isSafeInteger(f.wins)?f.wins+' / '+(n-f.wins):'—'}];
 rows.forEach((r,j)=>tile(28+j%3*198,428+Math.floor(j/3)*123,188,109,r?.label??'—',r?.value??'—'));
}
function thumbnail(art){const w=Math.min(88,art.w),h=art.h,x0=Math.max(0,Math.floor((art.w-w)/2)),rgb=new Uint8Array(w*h*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const orig=x+x0,src=(y*art.w+orig)*3,dst=(y*w+x)*3,f=0.85/(.58-.36*orig/art.w);for(let k=0;k<3;k++)rgb[dst+k]=Math.min(255,Math.round(art.rgb[src+k]*f))}return {w,h,rgb}}
export function mapsDashboard(p,t,box,text,label,images,backgrounds){
 const m=p.mapView,{rect,bar,tile}=kit(box,text,label),sub=m.lifetime?t('За всё время · 5v5','Lifetime · 5v5'):t('Последние ','Last ')+m.count+t(' матчей',' matches');
 heading(p,t('Карты','Maps'),sub,text,label);
 if(m.selected>=0){const v=m.rows[0];if(!v)return;const art=images[0];rect(28,142,584,149,art?255:1);if(art)backgrounds.push({...art,x:28,y:142,width:584,height:149});else sprite(box,v.map,34,152,3);text(v.title,190,170,4,2,265,true);label(v.wr,451,170,145,4,2);text((v.wins??'—')+' / '+v.matches+t(' побед',' wins'),190,220,2.2,2,260,true);bar(40,276,560,5,Number.isFinite(v.rate)?v.rate/100:null,v.rate>=50?6:7);
  [['AVG',v.avg],['K/D',v.kd],['ADR',v.adr],['HS',v.hs]].forEach(([l,val],j)=>tile(28+149*j,309,138,88,l,val??'—'));
  text(t('За всё время · 5v5','Lifetime · 5v5'),28,412,2.2,4,584,true);
  (m.extra??[]).forEach(([l,v],j)=>{const y=450+j*52;rect(28,y,584,45);text(l,40,y+11,1.9,4,392,true);label(v,444,y+8,160,2.7,2)});return;
 }
 rect(28,144,584,104);text(m.count,44,159,5.4,2,148,true);text(t('матчей · ','matches · ')+m.total+t(' карт',' maps'),200,160,2.1,4,300,true);const known=Number.isSafeInteger(m.wins)&&m.count>0;const wr=known?Math.round(m.wins*100/m.count):null;text(known?m.wins+t(' побед / ',' wins / ')+(m.count-m.wins)+t(' поражений',' losses'):t('Нет данных о победах','Win data unavailable'),200,195,1.8,4,303,true);label(wr==null?'—':wr+'%',485,165,110,3.8,2);bar(44,231,548,5,wr===null?null:wr/100,6);
 text(t('КАРТА','MAP'),32,265,1.5,4,170,true);['AVG','K/D','ADR','WR'].forEach((v,j)=>label(v,236+j*94,265,90,1.45,4));
 m.rows.forEach((v,j)=>{const y=291+j*81,art=images[j];rect(28,y,584,69,j%2?1:9);if(art){const pic=thumbnail(art);rect(36,y+8,82,52,255,6);backgrounds.push({...pic,x:36,y:y+8,width:82,height:52})}else sprite(box,v.map,51,y+22,1);text(v.title,130,y+6,3,2,103,true);text((v.wins??'—')+'/'+v.matches,130,y+36,1.7,4,103,true);[v.avg??'—',v.kd,v.adr,v.wr].forEach((val,k)=>label(val,236+k*94,y+22,90,3,2));if(Number.isFinite(v.rate))box(608,y+8,3,53,v.rate>=50?6:7)});
}
export function badgeDashboard(p,lang,t,box,text,label){
 const a=awardText(p.awards??achievements([],p.career),lang),{rect,bar,line}=kit(box,text,label);
 heading(p,t('Достижения Squad','Squad achievements'),t('Текущая форма','Current form'),text,label);
 rect(28,143,584,75);text(a.earned+' / 3',44,156,3.8,2,125,true);text(t('Активные значки','Active badges'),185,155,2.1,4,395,true);bar(185,188,405,8,a.earned/3,3);
 a.cards.forEach((c,j)=>{const y=231+j*112;rect(28,y,584,101);rect(42,y+13,60,61,c.level>0?9:5,9);const col=c.level>0?3:4;const cx=72,cy=y+43;if(j===0){line(cx-17,cy,cx+17,cy,col,2);line(cx,cy-17,cx,cy+17,col,2);rect(cx-8,cy-8,17,17,col,5)}else if(j===1){line(cx-17,cy-13,cx-17,cy+5,col,2);line(cx+17,cy-13,cx+17,cy+5,col,2);line(cx-17,cy+5,cx,cy+19,col,2);line(cx+17,cy+5,cx,cy+19,col,2);line(cx-17,cy-13,cx,cy-20,col,2);line(cx+17,cy-13,cx,cy-20,col,2)}else{line(cx-18,cy+15,cx,cy-2,col,3);line(cx,cy-2,cx+18,cy-18,col,3);line(cx+18,cy-18,cx+4,cy-18,col,2);line(cx+18,cy-18,cx+18,cy-4,col,2)}
 text(c.title,119,y+11,2.6,2,258,true);text(c.desc,119,y+37,1.7,4,270,true);text(c.goal,119,y+62,1.5,4,278,true);label(c.display,400,y+11,196,3.4,2);label(c.status,400,y+47,196,1.7,col);bar(119,y+86,477,6,c.fraction,col)});
 text(t('КЛАТЧИ · ЗА ВСЁ ВРЕМЯ','CLUTCHES · LIFETIME'),28,581,1.8,4,584,true);
 a.clutches.forEach((c,j)=>{const x=28+j*298;rect(x,611,286,91);text(c.id,x+14,623,2.2,4,100,true);label(c.display,x+100,622,170,3.7,2);text(c.wins==null||c.attempts==null?'—':c.wins+t(' побед / ',' wins / ')+c.attempts+t(' попыток',' attempts'),x+14,661,1.65,4,258,true)});
}
