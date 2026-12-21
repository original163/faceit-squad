import {describe} from './tgcloud/lib/career.js';
const emblems=[
 'M4 -20L-13 3H-2L-5 20L14 -5H3Z',
 'M0 -19L16 -11V0Q16 10 0 19Q-16 10 -16 0V-11Z M-7 0L-1 6L9 -6',
 'M-16 -8L0 -18L16 -8 M-16 4L0 -6L16 4 M-16 16L0 6L16 16',
 'M-14 0A14 14 0 1 1 14 0A14 14 0 1 1 -14 0 M-20 0H-8M8 0H20M0 -20V-8M0 8V20',
 'M0 -20L5 -5L18 0L5 5L0 20L-5 5L-18 0L-5 -5Z',
 'M-15 13L-4 0L2 6L16 -13M3 -13H16V0',
 'M0 -19L6 -6L19 -5L9 5L12 18L0 11L-12 18L-9 5L-19 -5L-6 -6Z'
];
export function careerCard(p,img,lang,{T,R,portrait,name}){
 const ru=lang==='ru',awards=p.screen==='badges';
 const {style,metrics,perRound,badges,earned}=describe(p.career,lang);
 const accent=p.theme==='neon'?'#54ffde':p.theme==='minimal'?'#ced6e3':'#ff793d';
 const muted='#c3c4cd',line='#39393e';
 const end=(v,x,y,size,c)=>T(v,x,y,size,c,'end');
 let s=img?portrait(img,100,91,46,accent,'career'):R(44,40,104,104,accent,16)+T(p.nick[0].toUpperCase(),96,116,69,'#101013','middle');
 s+=T('FACEIT   /   SQUAD',178,73,28,accent)+name(p.nick,178,129,50,370);
 s+=end(awards?(ru?'ДОСТИЖЕНИЯ':'BADGES'):(ru?'ПОДРОБНЕЕ':'DETAILS'),856,74,34);
 s+=end(awards?earned+' / '+badges.length:style,856,130,38,accent)+R(44,171,812,2,line);
 if(awards){
  badges.forEach(({label,desc,n,goal,earned},i)=>{
   const y=197+i*109,c=earned?accent:muted;
   s+=R(44,y,812,98,'#202024',14);
   const medal=`<path d="M92 ${y+13}l31 18v36l-31 18-31-18V${y+31}Z" fill="${earned?accent:line}"/>`;
   s+=medal+`<path transform="translate(92 ${y+49})" d="${emblems[i]}" fill="none" stroke="${earned?'#141418':muted}" stroke-linejoin="round" stroke-linecap="round" stroke-width="4"/>`;
   s+=T(label,151,y+42,35,earned?'#ffffff':muted)+T(desc,151,y+79,28,muted);
   s+=end((n??'—')+' / '+goal,831,y+49,32,c)+R(607,y+66,224,10,line,5);
   if(n>0)s+=R(607,y+66,224*Math.min(n/goal,1),10,c,5);
  });
 }else{
  s+=T(ru?'Раунды с данными':'Tracked rounds',44,231,32,muted)+end(p.career.rounds,856,231,37);
  metrics.forEach(({label,v,text,count},i)=>{
   const y=310+i*104;
   s+=T(label,44,y,33)+end(count,667,y,27,muted)+end(text,856,y,39,accent)+R(44,y+25,812,14,line,7);
   if(v>0)s+=R(44,y+25,812*Math.min(v,1),14,accent,7);
  });
  s+=T(ru?'В среднем за раунд':'Per round',44,827,32,muted);
  perRound.forEach(({label,text},i)=>{
   const x=168+i*280;
   s+=T(text,x,900,54,'#ffffff','middle')+T(label,x,943,29,muted,'middle');
  });
 }
 return s;
}
