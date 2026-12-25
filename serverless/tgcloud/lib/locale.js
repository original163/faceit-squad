export const language=user=>/^ru(?:[-_]|$)/i.test(user?.language_code??'')?0:1
export const zones=[
 ['UTC','UTC','UTC'],['Europe/Samara','Самара','Samara'],['Europe/Moscow','Москва','Moscow'],
 ['Asia/Yekaterinburg','Екатеринбург','Yekaterinburg'],['Europe/Berlin','Берлин','Berlin'],
 ['Europe/London','Лондон','London'],['America/New_York','Нью-Йорк','New York'],['Asia/Almaty','Алматы','Almaty']
]
const clocks=new Map()
function clock(ms,zone){
 const offset=String(zone).match(/^UTC([+-])(\d{1,2})$/)
 if(offset&&+offset[2]<=14){
   const iso=new Date(ms+Number(offset[1]+offset[2])*3600000).toISOString()
   return [iso.slice(0,10),iso.slice(11,16)]
 }
 if(!clocks.has(zone))clocks.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}))
 const p=Object.fromEntries(clocks.get(zone).formatToParts(ms).map(v=>[v.type,v.value]))
 return [p.year+'-'+p.month+'-'+p.day,p.hour+':'+p.minute]
}
export function localDate(ms,p={},now=Date.now(),dateOnly=false){
 if(!Number.isFinite(ms))return '-'
 const ru=p.i===0
 let zone=p.zone||'UTC',a,b
 try{a=clock(ms,zone);b=clock(now,zone)}catch{
   zone='UTC'
   const iso=new Date(ms).toISOString()
   a=[iso.slice(0,10),iso.slice(11,16)];b=[new Date(now).toISOString().slice(0,10)]
 }
 const [year,month,day]=a[0].split('-')
 const date=ru?[day,month,year].join('.'):a[0]
 if(dateOnly)return date
 const diff=(Date.parse(b[0])-Date.parse(a[0]))/86400000
 const label=(!p.zone||zone==='UTC'&&p.zone!=='UTC')?date:diff===0?(ru?'Сегодня':'Today'):diff===1?(ru?'Вчера':'Yesterday'):date
 return label+' '+a[1]+(zone==='UTC'?' UTC':'')
}
export const staleNote=p=>p?.staleAt?(p.i===0?'Сохранённые данные · ':'Saved data · ')+localDate(p.staleAt,p):''
export function retry(e,i){
 const n=e?.seconds
 const when=n?Math.max(1,Math.ceil(n/60)):null
 return i?'FACEIT API rate limit. '+(when?'Please try again in '+when+' min.':'Please try again later.'):'Лимит FACEIT API. '+(when?'Попробуйте через '+when+' мин.':'Попробуйте позже.')
}
const ru={
 'CS2 / LIFE':'CS2 / ВСЕ','CS2 / HOME':'CS2 / МЕНЮ','CS2 / CAREER':'CS2 / КАРЬЕРА','CS2 / MATCH':'CS2 / МАТЧ','CS2 / DEMO':'CS2 / ДЕМО',
 'CS2 / PLAYER HUB':'CS2 / ПРОФИЛЬ','MAX LEVEL':'МАКС. УРОВЕНЬ','GOAL REACHED':'ЦЕЛЬ ДОСТИГНУТА',
 'WIN %':'ПОБЕДЫ %','HS %':'В ГОЛОВУ %','MATCHES':'МАТЧИ','WINS':'ПОБЕДЫ','REPUTATION':'РЕПУТАЦИЯ',
 'NO ACTIVE BANS':'НЕТ АКТИВНЫХ БАНОВ','UNAVAILABLE':'НЕТ ДАННЫХ','END NOT LISTED':'СРОК НЕ УКАЗАН',
 'LAST GAME':'ПОСЛЕДНЯЯ ИГРА','MAPS':'КАРТЫ','FORM':'ФОРМА','HISTORY':'ИСТОРИЯ','LATEST':'НОВЫЕ',
 '5V5 / LIFETIME':'5V5 / ЗА ВСЁ ВРЕМЯ','UTILITY / ROUND':'УРОН ГРАНАТ / РАУНД',
 'SNIPER %':'СНАЙПЕР %','ROUNDS':'РАУНДЫ','SNIPER KILLS':'СНАЙПЕРСКИЕ УБИЙСТВА',
 'ENTRY WINS / TRIES':'ПЕРВЫЕ ДУЭЛИ / ПОБЕДЫ И ПОПЫТКИ','FLASH SUCCESS / USED':'ФЛЕШКИ / УСПЕШНЫЕ И ВСЕ',
 'ENEMIES FLASHED':'ОСЛЕПЛЕНО ВРАГОВ','CLUTCH KILLS':'УБИЙСТВА В КЛАТЧАХ','1V1 WINS / TRIES':'1V1 / ПОБЕДЫ И ПОПЫТКИ','1V2 WINS / TRIES':'1V2 / ПОБЕДЫ И ПОПЫТКИ',
 'W':'В','L':'П','LEVEL':'УРОВЕНЬ','VS':'ПРОТИВ','CAREER':'КАРЬЕРА'
}
export function localLabel(s){
 if(['FLASH MASTER','ENTRY','SNIPER','CLUTCH KING'].includes(s))return s
 if(Object.hasOwn(ru,s))return ru[s]
 return s.replace(/^LAST 50 \/ /,'ПОСЛЕДНИЕ 50 / ').replace(/^LIFETIME \/ /,'ЗА ВСЁ ВРЕМЯ / ').replace(' OF 50',' ИЗ 50')
 .replace(/^LEVEL /,'УРОВЕНЬ ').replace(/^GOAL /,'ЦЕЛЬ ').replace(/ ELO LEFT$/,' ELO ДО ЦЕЛИ')
 .replace(/^UNTIL /,'ДО ').replace(/^LAST /,'ПОСЛЕДНИЕ ').replace(/ GAMES/,' ИГР')
 .replace(/(\d+)W (\d+)L/,'$1В $2П').replace(/^WIN /,'ПОБЕДА ').replace(/^LOSS /,'ПОРАЖЕНИЕ ')
 .replace(/^FLASH /,'ФЛЕШКИ ').replace(/^ENTRY /,'ДУЭЛИ ').replace(/^CLUTCH /,'КЛАТЧИ ').replace('8 WINS','8 ПОБЕД').replace('NO TITLE','БЕЗ ТИТУЛА')
}
