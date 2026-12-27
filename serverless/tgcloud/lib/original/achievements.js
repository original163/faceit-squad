import {averageKills} from './player.js'
const nonnegative=x=>Number.isFinite(x)&&x>=0
const count=x=>Number.isSafeInteger(x)&&x>=0
function tier(id,value,thresholds,sample,required){
 const level=value==null?null:thresholds.filter(t=>value>=t).length;
 const next=level==null?null:thresholds[Math.min(level,2)];
 const fraction=level==null?null:level===3?1:Math.max(0,Math.min(1,value/next));
 return {id,value,level,next,fraction,sample,required};
}
// All players evaluated on equal recent samples, never on total career volume.
export function achievements(history=[],career={}){
 const recent=Array.isArray(history)?history:[],fifty=recent.slice(0,50),twenty=recent.slice(0,20),forty=recent.slice(0,40);
 const mastery=fifty.length===50&&fifty.every(g=>nonnegative(g.adr))?fifty.reduce((n,g)=>n+g.adr,0)/50:null;
 const stable=twenty.length===20&&twenty.every(g=>nonnegative(g.kd))?twenty.filter(g=>g.kd>=1).length:null;
 const a=averageKills(forty.slice(0,20)).avgKills,b=averageKills(forty.slice(20)).avgKills;
 const growth=forty.length===40&&a!==null&&b!==null?Math.round((a-b)*10)/10:null;
 const cards=[tier('mastery',mastery,[70,80,90],fifty.length,50),tier('stability',stable,[10,15,18],twenty.length,20),tier('growth',growth,[1,2,3],forty.length,40)];
 const clutch=(id,wins,attempts)=>({id,wins:count(wins)&&count(attempts)&&wins<=attempts?wins:null,attempts:count(attempts)?attempts:null,rate:count(wins)&&count(attempts)&&attempts>0&&wins<=attempts?100*wins/attempts:null});
 const clutches=[clutch('1v1',career?.soloWins,career?.solo),clutch('1v2',career?.pairWins,career?.pair)];
 return {cards,clutches,earned:cards.filter(c=>c.level>0).length};
}
export function awardText(a,lang='ru'){
 const ru=lang==='ru',tr=(x,y)=>ru?x:y;
 const labels={mastery:[tr('Мастерство','Mastery'),'ADR · '+tr('50 матчей','50 matches')],stability:[tr('Стабильность','Consistency'),'K/D 1.0+ · '+tr('20 матчей','20 matches')],growth:[tr('Личный прогресс','Personal growth'),'AVG · '+tr('20 против 20','20 vs 20')]};
 const levels=[tr('Без уровня','No tier'),tr('Бронза','Bronze'),tr('Серебро','Silver'),tr('Золото','Gold')];
 const fmt=(c,n)=>c.id==='stability'?String(n)+'/20':c.id==='growth'?(n>0?'+':'')+n.toFixed(1):n.toFixed(1);
 return {...a,cards:a.cards.map(c=>({...c,title:labels[c.id][0],desc:labels[c.id][1],display:c.value==null?'—':fmt(c,c.value),status:c.level==null?tr('Мало данных','Not enough data'):levels[c.level],goal:c.level==null?tr('Нужно ','Need ')+c.required+tr(' матчей',' matches'):c.level===3?tr('Максимальный уровень','Top tier'):tr('Следующий: ','Next: ')+fmt(c,c.next)})),clutches:a.clutches.map(c=>({...c,display:c.rate==null?'—':c.rate.toFixed(1)+'%',detail:c.wins===null||c.attempts===null?'—':c.wins+' / '+c.attempts}))};
}
