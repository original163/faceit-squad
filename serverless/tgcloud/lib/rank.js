const brackets=[null,100,501,751,901,1051,1201,1351,1531,1751,2001];
const colors=['#c0cddd','#dfe7f3','#99edb8','#56eca6','#e1ef63','#ffe25b','#ffc64c','#ff9f3c','#ff7138','#ff5840','#ff3658'];
export function rank({level,elo}){
 const accent=colors[level]||colors[0];
 if(!Number.isInteger(level)||level<1||level>10||!Number.isFinite(elo))return {accent};
 if(level===10)return {accent,max:true,fraction:1};
 const low=brackets[level],next=brackets[level+1];
 if(elo<low||elo>=next)return {accent};
 return {accent,next,remaining:next-elo,fraction:(elo-low)/(next-low)};
}
export function progress(p,lang){
 if(!p.goal||!Number.isFinite(p.elo))return;
 const left=Math.max(0,p.goal-p.elo);
 const fraction=Math.min(1,Math.max(0,p.elo/p.goal));
 const percent=left?Math.min(99,Math.round(fraction*100)):100;
 const label=lang==='ru'?'Цель':'Goal';
 const status=left?(lang==='ru'?'Осталось '+left+' Elo':left+' Elo to go'):(lang==='ru'?'Цель достигнута!':'Goal reached!');
 return {left,fraction,percent,status,label,text:label+'  ·  '+p.elo+' / '+p.goal+' Elo   ·   '+percent+'%\n'+status};
}
