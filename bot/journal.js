import {correlate,routeText} from './route.js';
// Fixed vocabulary only. Never persist request parameters, URLs or exception text.
const operations=new Set(('answerCallbackQuery answerInlineQuery deleteMessage editMessageCaption editMessageMedia editMessageReplyMarkup editMessageText getChatAdministrators getChatMember getMe getUpdates getWebhookInfo sendDocument sendMessage sendPhoto setMyCommands FACEIT.profile FACEIT.stats FACEIT.matches cards report metrics menu inline weekly shares startup render telegram faceit other').split(' '));
const reasons={
 RESET:['Соединение сброшено','Connection reset'],
 DNS:['Не удалось определить адрес','DNS lookup failed'],
 CONNECT:['Не удалось подключиться','Connection failed'],
 TIMEOUT:['Истекло время ожидания','Request timed out'],
 STALE:['Истёк срок ответа на кнопку или запрос','Query expired or invalid'],
 MISSING:['Сообщение не найдено','Message not found'],
 RIGHTS:['Недостаточно прав','Insufficient permissions'],
 BLOCKED:['Бот заблокирован','Bot blocked'],
 FORMAT:['Ошибка разметки сообщения','Invalid message formatting'],
 SIZE:['Превышен размер сообщения','Message too long'],
 INVALID:['Запрос отклонён','Request rejected'],
 AUTH:['Ошибка авторизации','Authentication failed'],
 DENIED:['Доступ запрещён','Access denied'],
 CONFLICT:['Конфликт получения обновлений','Polling conflict'],
 LIMIT:['Лимит запросов','Rate limit'],
 SERVER:['Сбой сервиса','Service error'],
 DISK:['Нет места на диске','Disk full'],
 DB:['База занята','Database busy'],
 JSON:['Некорректный ответ JSON','Invalid JSON response'],
 UNKNOWN:['Причина не определена','Cause unknown']
};
const network={ECONNRESET:'RESET',EPIPE:'RESET',UND_ERR_SOCKET:'RESET',ENOTFOUND:'DNS',EAI_AGAIN:'DNS',ECONNREFUSED:'CONNECT',ENETUNREACH:'CONNECT',EHOSTUNREACH:'CONNECT',ENOSPC:'DISK',SQLITE_BUSY:'DB'};
export function telegramReason(description=''){
 for(const [pattern,key] of [
  [/query is too old|query id is invalid/i,'STALE'],
  [/message (?:to \w+ )?not found/i,'MISSING'],
  [/not enough rights|need administrator|have no rights/i,'RIGHTS'],
  [/blocked by the user/i,'BLOCKED'],
  [/parse entities/i,'FORMAT'],[/message is too long|caption is too long/i,'SIZE']
 ])if(pattern.test(description))return key;
}
function describe(kind,e){
 const raw=e?.cause?.code??e?.code;
 if(kind==='timeout')return ['TIMEOUT','TIMEOUT'];
 if(typeof raw==='string'&&Object.hasOwn(network,raw))return [raw,network[raw]];
 const code=Number.isInteger(raw)&&raw>=400&&raw<600?raw:null;
 const reason=typeof e?.reason==='string'&&Object.hasOwn(reasons,e.reason)?e.reason:
  ({400:'INVALID',401:'AUTH',403:'DENIED',409:'CONFLICT',429:'LIMIT'})[code]||
  (code>=500?'SERVER':e instanceof SyntaxError?'JSON':'UNKNOWN');
 return [code,reason];
}
export function createJournal(store,clock=Date.now){
 let entries=[],seq=0;
 try{
  const saved=JSON.parse(store.get('error-journal')||'{}');
  entries=saved.entries||[];seq=saved.seq||0;
 }catch{console.warn('Journal unavailable')}
 function save(){
  try{store.set('error-journal',JSON.stringify({entries,seq}))}
  catch{console.warn('Journal write failed')}
 }
 function prune(){
  const cutoff=clock()-86400000;
  if(entries.length&&entries[0].at<=cutoff){
   entries=entries.filter(x=>x.at>cutoff);
   save();
  }
 }
 prune();
 return {
  prune,
  add(kind,op,e){
   prune();
   const [code,reason]=describe(kind,e);
   const retry=Number.isInteger(e?.retry)&&e.retry>0&&e.retry<=86400?e.retry:undefined;
   const entry={id:++seq,at:clock(),kind,op:operations.has(op)?op:'other',code,reason,retry};
   entries.push(entry);
   if(op==='getUpdates'){
    entry.traced=true;
    entry.route=correlate(entry.at);
    // The bot may have timed out before the egress socket closed.
    setTimeout(()=>{
     const match=correlate(entry.at);
     if(match){entry.route=match;save()}
    },1600).unref();
   }
   if(entries.length>2000)entries.shift();
   save();
  },
  success(op){
   let changed=false;
   for(const entry of entries)if(entry.op===op&&!entry.ok){
    entry.ok=clock();changed=true;
   }
   if(changed)save();
  }
 };
}
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Samara',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function journalPage(store,en,index,now=Date.now(),size=5){
 const tr=(ru,eng)=>en?eng:ru;
 const entries=(JSON.parse(store.get('error-journal')||'{}').entries||[]).filter(x=>x.at>now-86400000).reverse();
 const pages=Math.max(1,Math.ceil(entries.length/size)),page=Math.min(index,pages-1);
 const repeats=new Map(),key=x=>[x.kind,x.op,x.code,x.reason].join('/');
 for(const x of entries)repeats.set(key(x),(repeats.get(key(x))||0)+1);
 const categories={telegram:'Telegram',delete:tr('Удаление','Deletion'),render:tr('Генерация','Rendering'),faceit:'FACEIT',timeout:tr('Таймаут','Timeout'),other:tr('Прочие','Other')};
 const lines=entries.slice(page*size,page*size+size).map(x=>{
  const critical=x.op==='startup'||(['getUpdates','getMe','getWebhookInfo'].includes(x.op)&&[401,404,409].includes(x.code))||x.reason==='DISK';
  const transient=x.code===429||x.code>=500||['TIMEOUT','RESET','DNS','CONNECT','DB'].includes(x.reason);
  const severity=critical?tr('🔴 Критическая','🔴 Critical'):transient?tr('🟡 Временная','🟡 Temporary'):tr('🟠 Ошибка','🟠 Error');
  const retry=x.retry?tr(' · повтор через ',' · retry in ')+x.retry+tr(' с',' s'):'';
  const status=x.ok?tr('Следующий успех','Next success')+' · '+fmt.format(x.ok):tr('Успех пока не отмечен','No success recorded yet');
  return ['#'+x.id+' · '+fmt.format(x.at)+' · '+severity,
   categories[x.kind]+' · '+x.op+' · '+(x.code??'—')+' · '+reasons[x.reason][Number(en)]+retry,
   ...(x.traced?[tr('Рядом по времени','Near in time')+' · '+routeText(x.route,en)]:[]),
   tr('Таких за сутки','Same in 24h')+' · '+repeats.get(key(x))+'\n'+status].join('\n');
 });
 const text=tr('Журнал за 24 ч · Самара','24h log · Samara')+' · '+(page+1)+'/'+pages+'\n\n'+
  (lines.join('\n\n')||tr('Подробных записей пока нет.','No detailed entries yet.'))+
  '\n\n'+tr('Успех означает, что позднее та же операция прошла.','Success means the same operation succeeded later.');
 return {text,page,pages,total:entries.length};
}
