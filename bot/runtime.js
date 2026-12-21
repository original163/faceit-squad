import {createJournal} from './journal.js';
let journal;
export function startJournal(store){journal=createJournal(store)}
export function succeeded(op){journal?.success(op)}
import {AsyncLocalStorage} from 'node:async_hooks';
import {readFileSync} from 'node:fs';
const actors=new AsyncLocalStorage();
export const asUser=(id,fn)=>actors.run(id,fn);
export function bindUser(fn){
 const id=actors.getStore();
 return ()=>asUser(id,fn);
}
export function limiter(clock=Date.now){
 const windows=new Map();
 return (key,max,interval=60000)=>{
  const now=clock();
  if(!windows.has(key)&&windows.size>=10000){
   for(const [k,v] of windows)if(v.until<=now)windows.delete(k);
   if(windows.size>=10000)return false;
  }
  const times=(windows.get(key)?.times||[]).filter(t=>t>now-interval);
  if(times.length>=max)return false;
  times.push(now);
  windows.set(key,{times,until:now+interval});
  return true;
 };
}
export function admission(clock){
 const allow=limiter(clock);
 let active=0;
 return {
  get active(){return active},
  enter(id,chat,button){
   if(active>=30||!allow('user:'+id,30))return false;
   if(chat<0&&!allow('group:'+chat,40))return false;
   if(button&&!allow('tap:'+id+':'+chat+':'+button,1,700))return false;
   active++;
   return true;
  },
  leave(){active--}
 };
}
export const gate=admission();
export const stats={errors:0,limited:0,hits:0,misses:0,requests:0,elapsed:0,poll:0,faceit:0,faceitOK:null};
const categories=['telegram','faceit','render','delete','timeout','other'];
const counted=new WeakSet();
let pendingErrors={};
export function failed(kind='other',error,op=kind){
 if(error?.unchanged||error?.code==='BUSY')return;
 if(error&&typeof error==='object'){
  if(counted.has(error))return;
  counted.add(error);
 }
 if(['AbortError','TimeoutError'].includes(error?.name)||/^(ETIMEDOUT|UND_ERR_.*TIMEOUT)$/.test(error?.cause?.code||error?.code))kind='timeout';
 if(!categories.includes(kind))kind='other';
 pendingErrors[kind]=(pendingErrors[kind]||0)+1;
 stats.errors++;
 journal?.add(kind,op,error);
}
export function trackTelegram(request){
 return async(method,body={})=>{
  try{const result=await request(method,body);succeeded(method);return result}
  catch(e){
   failed(method==='deleteMessage'?'delete':'telegram',e,method);
   throw e;
  }
 };
}
export function errorSummary(store,now=Date.now()){
 const minute=Math.floor(now/60000);
 const bins=JSON.parse(store.get('health')||'{}').bins||[];
 const totals=Object.fromEntries(categories.map(k=>[k,pendingErrors[k]||0]));
 totals.legacy=0;
 for(const [m,n,counts] of bins){
  if(m<=minute-1440)continue;
  if(!counts){totals.legacy+=n;continue}
  for(const k of categories)totals[k]+=counts[k]||0;
 }
 return totals;
}
export async function faceitFetch(url,opts){
 const path=String(url).split('?')[0];
 const op=path.endsWith('/games/cs2/stats')?'FACEIT.matches':path.endsWith('/stats/cs2')?'FACEIT.stats':'FACEIT.profile';
 try{
  const result=await fetch(url,opts);
  stats.faceitOK=result.ok||result.status===404;
  if(!stats.faceitOK)failed('faceit',{code:result.status},op);
  else if(result.ok)succeeded(op);
  return result;
 }catch(e){stats.faceitOK=false;failed('faceit',e,op);throw e}
 finally{stats.faceit=Date.now()}
}
export function renderer(){
 const allow=limiter(),pending=new Map();
 let tail=Promise.resolve();
 return (key,fn)=>{
  if(pending.has(key))return pending.get(key);
  const user=actors.getStore();
  if(pending.size>=30||(user&&!allow(user,10))){
   stats.limited++;
   throw Object.assign(Error('Render busy'),{code:'BUSY'});
  }
  const task=tail.then(fn).finally(()=>pending.delete(key));
  tail=task.catch(()=>{});
  pending.set(key,task);
  return task;
 };
}
const read=path=>{try{return Number(readFileSync(path,'utf8').trim())}catch{return NaN}};
const cpuSample=()=>({cpu:process.cpuUsage(),at:performance.now()});
let cpu=cpuSample(),load=0;
function sample(){
 const now=cpuSample(),delta=process.cpuUsage(cpu.cpu);
 load=Math.round((delta.user+delta.system)/(10*Math.max(1,now.at-cpu.at)));
 cpu=now;
}
setInterval(sample,10000).unref();
export function systemInfo(){
 const temp=read('/sys/class/thermal/thermal_zone0/temp');
 const memory=read('/sys/fs/cgroup/memory.current'),limit=read('/sys/fs/cgroup/memory.max');
 const {requests,elapsed,hits,misses,faceit,faceitOK,poll,limited,errors}=stats;
 const age=t=>Math.max(0,Math.floor((Date.now()-t)/1000));
 const mb=x=>Math.round(x/1048576);
 return [
  ['Работа процесса',Math.floor(process.uptime()/60)+' мин'],
  ['Telegram',poll?age(poll)+' с назад':'—'],
  ['FACEIT',faceit?(faceitOK?'OK':'Сбой')+' · '+age(faceit)+' с назад':'—'],
  ['CPU бота',load+'%'],
  ['Память',Number.isFinite(memory+limit)?mb(memory)+' / '+mb(limit)+' МиБ':'—'],
  ['Температура Pi',Number.isFinite(temp)?(temp/1000).toFixed(1)+' °C':'—'],
  ['Других задач',Math.max(0,gate.active-1)+' / 30'],
  ['Среднее время',requests?Math.round(elapsed/requests)+' мс':'—'],
  ['Кеш FACEIT',hits+misses?Math.round(hits*100/(hits+misses))+'%':'—'],
  ['Ограничения',limited],['Ошибки за 24 ч',stats.daily??errors]
 ];
}

// No update content or identifiers in the rolling error histogram.
export function monitor(store,api,clock=Date.now){
 let seen=0;
 return async()=>{
  const now=clock(),minute=Math.floor(now/60000);
  journal?.prune();
  const old=JSON.parse(store.get('health')||'{}');
  const bins=(old.bins||[]).filter(([m])=>m>minute-1440);
  const diff=stats.errors-seen;
  if(diff){
   const counts={...pendingErrors};
   const extra=diff-Object.values(counts).reduce((a,b)=>a+b,0);
   if(extra>0)counts.other=(counts.other||0)+extra;
   bins.push([minute,diff,counts]);
  }
  const recent=bins.reduce((n,[m,v])=>n+(m>minute-5?v:0),0);
  stats.daily=bins.reduce((n,[,v])=>n+v,0);
  const config=JSON.parse(store.get('report-access')||'{}');
  const warn=recent>=5&&config.alerts&&config.owner&&now-(old.last||0)>=1800000;
  if(warn||diff||bins.length!==(old.bins||[]).length)
   store.set('health',JSON.stringify({bins,last:warn?now:old.last}));
  pendingErrors={};
  seen=stats.errors;
  if(warn)await api('sendMessage',{chat_id:config.owner,protect_content:true,
   text:config.alerts==='en'?'FACEIT Squad: '+recent+' errors in 5 minutes. Check System.':'FACEIT Squad · Ошибок за 5 минут — '+recent+'. Проверь раздел «Система».'});
 };
}
