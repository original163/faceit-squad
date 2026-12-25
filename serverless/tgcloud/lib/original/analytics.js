import {kv,api} from 'sdk'
import {privateSection} from './chat-menu.js'
import {locale} from './language.js'
const day=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Samara'}).format(new Date(now))
const hour=now=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Samara',hour:'2-digit',hourCycle:'h23'}).format(new Date(now))
const labels={start:'Запуск',menu:'Меню',profile:'Профиль',compare:'Сравнение',form:'Форма',maps:'Карты',top:'Рейтинг чата',inline:'Inline',prompt:'Ввод ника',other:'Другие ответы'}
const sources=new Set(['friends','cs2','clips','stream','invite','card','reply','squad','menu','direct',...Array.from({length:10},(_,i)=>'ad'+(i+1))])
export function classify(update,data){
 const start=update.message?.text?.trim().match(/^\/start(?:@FaceitOriginalBot)?(?:\s+([-_A-Za-z0-9]+))?$/i)
 if(start&&privateSection(start[0]))return ['start','cs2']
 if(start)return ['start',sources.has(start[1])?start[1]:'direct']
 const text=data.text||data.caption||''
 if(data.entities?.some(x=>x.type==='pre'))return ['compare','direct']
 if(text.startsWith('🎯')||text.startsWith('FACEIT  /'))return ['profile','direct']
 if(text.startsWith('📈'))return ['form','direct']
 if(text.startsWith('📊'))return [/Свежие игры|Newest first/.test(text)?'form':'maps','direct']
 if(text.startsWith('🏆'))return ['top','direct']
 return [text.startsWith('🎮')?'menu':'other','direct']
}
export async function collect(prefix){
 let cursor;const entries=[]
 do{
  const page=await kv.list({prefix,limit:100,cursor})
  for(const key of page.keys){const value=await kv.get(key);if(value!==null)entries.push([key,value])}
  cursor=page.cursor
 }while(cursor)
 return entries
}
async function pseudonym(kind,id){
 const key='original:identity:'+kind+':'+id
 const known=await kv.get(key,{consistent:true})
 if(known)return String(known)
 const next=String(await kv.incr('original:identity:seq',1))
 const result=await kv.compareAndSwap(key,null,next)
 return String(result.ok?next:await kv.get(key,{consistent:true}))
}
export async function record(update,event,src='direct',now=Date.now()){
 const m=update.callback_query?.message??update.message??update.channel_post,user=update.callback_query?.from??m?.from
 if(!m?.chat||!Object.hasOwn(labels,event)||!sources.has(src))return
 const d=day(now),g=m.chat.type!=='private'?await pseudonym('group',m.chat.id):'0'
 let u='0'
 if(user&&!user.is_bot&&!m.sender_chat){
  u=await pseudonym('user',user.id)
  await kv.compareAndSwap('original:first:'+u,null,d)
 }
 await kv.incr('original:metric:'+u+':'+d+':'+g+':'+event+':'+src,1)
 await kv.incr('original:hour:'+d+':'+hour(now),1)
}
export async function eraseMetrics(id){
 const key='original:identity:user:'+id,u=await kv.get(key,{consistent:true})
 if(!u)return
 for(const [k] of await collect('original:metric:'+u+':'))await kv.delete(k)
 for(const [k] of await collect('original:legacy:shares:'+u+':'))await kv.delete(k)
 await kv.delete('original:first:'+u);await kv.delete(key)
}
export async function snapshot(now=Date.now()){
 const today=day(now),past=n=>day(now-(n-1)*86400000)
 const metrics=(await collect('original:metric:')).map(([k,n])=>{const [u,d,g,event,src]=k.slice('original:metric:'.length).split(':');return {u,d,g,event,src,n:Number(n)}})
 const first=new Map((await collect('original:first:')).map(([k,d])=>[k.slice('original:first:'.length),d]))
 const active=(n)=>new Set(metrics.filter(r=>r.u!=='0'&&r.event!=='inline'&&r.d>=past(n)).map(r=>r.u))
 const current=metrics.filter(r=>r.d===today)
 const by=(rows,k)=>Object.entries(rows.reduce((a,r)=>(a[r[k]]=(a[r[k]]??0)+r.n,a),{})).sort((a,b)=>b[1]-a[1])
 const total=rows=>rows.reduce((s,r)=>s+r.n,0)
 const hours=(await collect('original:hour:'+today+':')).map(([k,n])=>[k.split(':').at(-1),n])
 const ret=[1,7,30].map(n=>{
  const targets=[...first].filter(([,d])=>d<day(now-n*86400000))
  const returned=targets.filter(([u,d])=>metrics.some(r=>r.u===u&&r.d===day(Date.parse(d+'T12:00:00+04:00')+n*86400000))).length
  return [n,returned,targets.length]
 })
 return {today,metrics,first,active,current,by,total,hours,ret}
}
export async function isOwner(update,store){
 const m=update.callback_query?.message??update.message,user=update.callback_query?.from??m?.from
 if(!user||user.is_bot||m?.chat?.type!=='private'||m.chat.id!==user.id||m.sender_chat)return false
 return JSON.parse(await store.get('report-access')||'{}').owner===String(user.id)
}
export async function ownerReport(update,{store,send,clock=Date.now}){
 const cb=update.callback_query,m=cb?.message??update.message,data=cb?.data??''
 const action=data.match(/^report:([a-z]+)(?::(1|7|30))?(?::(\d+))?$/)??(!cb&&/^\/start(?:@FaceitOriginalBot)? analytics$/i.test(m?.text??'')?['','open']:null)
 if(!action)return false
 if(cb)await send('answerCallbackQuery',{callback_query_id:cb.id})
 if(!await isOwner(update,store))return true
 const ru=locale(cb?.from??m?.from)==='ru',tr=(a,b)=>ru?a:b,btn=(text,op)=>({text,callback_data:'report:'+op})
 let tab=action[1];const access=JSON.parse(await store.get('report-access')||'{}');if(['on','off'].includes(tab)){if(tab==='on')access.alerts=ru?'ru':'en';else delete access.alerts;await store.set('report-access',JSON.stringify(access));tab='system'}
 const s=await snapshot(clock()),period=Number(action[2]??1),rows=s.metrics.filter(r=>r.d>=day(clock()-(period-1)*86400000))
 const tabs=[[btn(tr('Обзор','Overview'),'open'),btn(tr('Рост','Growth'),'growth'),btn(tr('По часам','Hourly'),'hours'),btn(tr('Источники','Sources'),'sources')],
  [btn(tr('Удержание','Retention'),'retention'),btn(tr('Система','System'),'system'),btn(tr('Ошибки','Errors'),'errors')],
  [btn(tr('Активные ники','Active nicknames'),'names:1:0'),btn('REPLY','reply:1')]]
 const lines=[tr('📊 Аналитика бота','📊 Bot analytics')+' · '+s.today]
 if(tab==='growth')lines.push(tr('Всего','Total')+' · '+s.first.size,tr('Новые сегодня','New today')+' · '+[...s.first.values()].filter(d=>d===s.today).length,tr('Вернулись','Returning')+' · '+[...s.active(1)].filter(u=>s.first.get(u)<s.today).length)
 else if(tab==='hours')lines.push(...s.hours.sort().map(([h,n])=>h+':00 · '+n))
 else if(tab==='sources')lines.push(...s.by(s.current.filter(r=>r.event==='start'),'src').map(([k,n])=>k+' · '+n))
 else if(tab==='retention')lines.push('DAU / WAU / MAU · '+[1,7,30].map(n=>s.active(n).size).join(' / '),...s.ret.map(([n,v,total])=>'D'+n+' · '+v+' / '+total))
 else if(tab==='reply')lines.push('REPLY · '+period,tr('Входы','Starts')+' · '+s.total(rows.filter(r=>r.event==='start'&&r.src==='reply')),tr('Ответы','Replies')+' · '+s.total(rows.filter(r=>r.src==='reply'&&r.event!=='start')))
 else if(tab==='names'){
  const users=await collect('original:identity:user:'),names=[]
  for(const [k,u] of users)if(s.active(period).has(String(u))){const n=await store.get('player:'+k.split(':').at(-1));if(n)names.push(n)}
  lines.push(...[...new Set(names)].sort().slice(Number(action[3]??0)*25,Number(action[3]??0)*25+25))
 }else if(tab==='system'||tab==='errors'){
  const diag=await collect('diag:v1:')
  const errors=diag.flatMap(([,v])=>Array.isArray(v)?v.filter(e=>e.event==='error'):[])
  lines.push(tr('Диагностика за последний час','Diagnostics, last hour')+' · '+diag.length,tr('Ошибки','Errors')+' · '+errors.length)
 }else lines.push(tr('Пользователи','Users')+' · '+s.active(1).size,tr('Группы','Groups')+' · '+new Set(s.current.filter(r=>r.g!=='0').map(r=>r.g)).size,tr('Ответы','Responses')+' · '+s.total(s.current),...s.by(s.current,'event').map(([k,n])=>(ru?labels[k]:k)+' · '+n))
 if(tab==='system')tabs.push([btn(access.alerts?tr('Выключить оповещения','Disable alerts'):tr('Включить оповещения','Enable alerts'),access.alerts?'off':'on')]);
 if(['reply','names'].includes(tab))tabs.unshift([1,7,30].map(n=>btn(n+' '+tr('дн.','days'),tab+':'+n+(tab==='names'?':0':''))))
 await send('sendMessage',{chat_id:m.chat.id,text:lines.join('\n'),protect_content:true,reply_markup:{inline_keyboard:tabs}})
 return true
}

export async function alertCheck(store,now=Date.now()){
 const state=JSON.parse(await store.get('report-access')||'{}')
 if(!state.alerts||!/^\d+$/.test(state.owner??''))return false
 const errors=(await collect('diag:v1:')).flatMap(([,v])=>Array.isArray(v)?v.filter(e=>{
  const ts=parseInt(String(e.requestId).split('-')[0],36)+Number(e.elapsedMs??0)
  return e.event==='error'&&ts>=now-300000&&ts<=now
 }):[])
 if(errors.length<5)return false
 const key='original:alerts:last',last=await kv.get(key,{consistent:true})
 if(last&&now-last<1800000)return false
 if(!(await kv.compareAndSwap(key,last,now,{ttl:1800})).ok)return false
 await api.sendMessage({chat_id:Number(state.owner),protect_content:true,text:state.alerts==='ru'?'⚠️ FACEIT Squad: '+errors.length+' ошибок за последние 5 минут. Открой «Аналитика бота» → «Ошибки».':'⚠️ FACEIT Squad: '+errors.length+' errors in the last 5 minutes. Open Bot analytics → Errors.'})
 return true
}

// KV TTL is limited to 30 days. Retention for historical events is 90 calendar days;
// prune by date instead of setting an invalid TTL. First-contact index is retained.
export async function pruneAnalytics(now=Date.now()){
 const cutoff=day(now-89*86400000)
 let removed=0
 for(const [prefix,dateIndex] of [['original:metric:',3],['original:hour:',2],['original:legacy:shares:',4]]){
  let cursor
  do{const page=await kv.list({prefix,limit:1000,cursor});for(const k of page.keys){const d=k.split(':')[dateIndex];if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&d<cutoff){await kv.delete(k);removed++}}cursor=page.cursor}while(cursor)
 }
 return removed
}
