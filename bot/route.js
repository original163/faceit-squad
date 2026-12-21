import {readFileSync} from 'node:fs';
const events={
 dnsError:['Сбой DNS до Happ','DNS failed before Happ'],
 dnsBlocked:['DNS вернул недопустимый адрес','DNS returned a disallowed address'],
 refused:['Happ не принял TCP-соединение','Happ refused TCP connection'],
 proxyTimeout:['Нет ответа на CONNECT от Happ','Happ CONNECT timed out'],
 proxyError:['Обрыв при CONNECT к Happ','Happ CONNECT failed'],
 rejected:['Happ отклонил CONNECT','Happ rejected CONNECT'],
 proxyEnd:['Туннель закрыт со стороны Happ','Tunnel ended on Happ side'],
 proxyReset:['Сброс со стороны Happ','Reset on Happ side'],
 proxyClose:['Сокет Happ закрыт','Happ socket closed'],
 idle:['Таймаут бездействия egress','Egress idle timeout'],
 client:['Соединение закрыл клиент','Client closed connection'],
 clientError:['Ошибка сокета бота','Bot socket error']
};
function readRoute(){
 try{return JSON.parse(readFileSync('/run/squad/telegram-route.json','utf8'))}catch{return {}}
}
export function correlate(at,state=readRoute()){
 const near=(state.events||[]).filter(x=>Object.hasOwn(events,x.event)&&Math.abs(x.at-at)<=1500);
 if(!near.length)return;
 if(near.length>1)return {event:'multiple'};
 const {event,status,ms}=near[0];
 return {event,status:Number.isInteger(status)&&status>=100&&status<=599?status:undefined,ms:Number.isSafeInteger(ms)?ms:undefined};
}
export function routeText(route,en){
 if(!route)return en?'No matching egress event':'Нет совпадения в egress';
 if(route.event==='multiple')return en?'Several simultaneous connections':'Несколько одновременных соединений';
 return events[route.event][Number(en)]+(route.status?' · HTTP '+route.status:'');
}
export function routePage(entries,en,now=Date.now(),state=readRoute()){
 const tr=(ru,eng)=>en?eng:ru;
 const ready=state.ready;
 const clock=at=>new Date(at).toLocaleString(en?'en-GB':'ru-RU',{timeZone:'Europe/Samara'});
 const rows=entries.filter(x=>x.op==='getUpdates'&&x.at>now-86400000&&x.traced);
 const totals=new Map();
 for(const x of rows){
  const key=routeText(x.route,en);
  totals.set(key,(totals.get(key)||0)+1);
 }
 const ms=tr(' мс',' ms');
 return [
  'Telegram · egress → Happ → Telegram',
  ready?tr('Последний успешный CONNECT','Last successful CONNECT')+' · '+clock(ready.at)+'\nDNS · '+ready.dns+ms+'   Happ CONNECT · '+ready.connect+ms:tr('Нет замеров CONNECT','No CONNECT measurements yet'),
  '',tr('Сбои getUpdates за 24 ч с начала наблюдения','Observed getUpdates failures in 24h')+' · '+rows.length,
  ...[...totals].map(([label,n])=>label+' · '+n),'',
  tr('Сопоставление по времени ±1,5 с. Закрытие со стороны Happ возможно и при сбое дальше по маршруту. CONNECT подтверждает только открытие туннеля.',
   'Time match ±1.5 s. A Happ-side close may originate upstream. CONNECT confirms only that the tunnel opened.')
 ].join('\n');
}
