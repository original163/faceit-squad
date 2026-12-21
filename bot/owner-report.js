import {routePage} from './route.js';
import {journalPage} from './journal.js';
import {systemInfo,errorSummary,failed,succeeded} from './runtime.js';
import {locale} from './tgcloud/lib/language.js';
import {chart,tabs} from './report-visual.js';
import {createHash,timingSafeEqual} from 'node:crypto';

const access='report-access';
function privateUser(update){
 const cb=update.callback_query,m=cb?.message||update.message,user=cb?.from||m?.from;
 if(user&&!user.is_bot&&m?.chat?.type==='private'&&m.chat.id===user.id&&!m.sender_chat)return user;
}
export function isReportOwner(update,store){
 const user=privateUser(update);
 if(!user)return false;
 try{return JSON.parse(store.get(access)||'{}')?.owner===String(user.id)}
 catch{return false}
}
function controls(tab,en,alerts){
 const titles=en?{overview:'Overview',growth:'Growth',hours:'Hourly',sources:'Sources'}:tabs;
 return {inline_keyboard:[
  Object.entries(titles).filter(([id])=>id!=='retention').map(([k,label])=>({text:(k===tab?'✓ ':'')+label,callback_data:'report:'+k})),
  [{text:en?'↻ Refresh':'↻ Обновить',callback_data:'report:'+tab},{text:en?'Retention':'Удержание',callback_data:'report:retention'},{text:en?'System':'Система',callback_data:'report:system'}],
  [{text:en?'Active nicknames':'Активные ники',callback_data:'report:names:1:0'},{text:'REPLY',callback_data:'report:reply:1'},{text:en?'Errors':'Ошибки',callback_data:'report:errors'}],
  [{text:en?'🎁 Giveaways':'🎁 Розыгрыши',callback_data:'give:list'}],
  ...(tab==='system'?[[{text:alerts?(en?'Disable error alerts':'Выключить оповещения'):(en?'Enable error alerts':'Включить оповещения об ошибках'),callback_data:alerts?'report:off':'report:on'}]]:[])
 ]};
}
function systemChart(){
 const lines=systemInfo().map(([k,v],i)=>{
  const y=222+i*78;
  return `<text x="48" y="${y}" fill="#bec6d4">${k}</text><text x="890" y="${y}" text-anchor="end" fill="#ffffff">${v}</text><path d="M48 ${y+23}h842" stroke="#38383d"/>`;
 });
 return `<svg xmlns="http://www.w3.org/2000/svg" width="938" height="1140" font-family="${process.platform==='linux'?'Liberation Sans':'Arial'}" font-size="35" font-weight="700"><rect width="938" height="1140" fill="#111114"/><text x="48" y="78" fill="#ff803d" font-size="50">Система</text><text x="48" y="135" fill="#bec6d4" font-size="28">FACEIT SQUAD   /   С момента запуска</text>${lines}<text x="48" y="1102" fill="#bec6d4" font-size="27">Telegram и FACEIT — время последнего ответа или проверки</text></svg>`;
}
function brief(s,tab){
 if(tab==='system')return systemInfo().map(r=>r.join(' · ')).join('\n');
 if(tab==='growth')return 'С 14.12.2026 · '+s.growth.total+'   Новые сегодня · +'+s.growth.fresh+'   Вернулись · '+s.growth.returning;
 if(tab==='retention'){
  const r=s.retention;
  return 'DAU / WAU / MAU · '+[r.dau,r.wau,r.mau].join(' / ')+'\n'+r.days.map(x=>'D'+x.n+' · '+(x.eligible?x.returned+' / '+x.eligible:'—')+' · сегодня '+x.live+' / '+x.today).join('\n')+
   '\nПрофили · '+(r.linked??'—')+'   Группы 2+ дня · '+r.regular+'   Делились · '+(r.shares??'—');
 }
 if(tab==='hours')return 'По часам с '+s.first+' · '+s.hourly.map(x=>x.h+' ч — '+x.n).join(', ');
 if(tab==='sources')return 'Запусков · '+s.starts+'   Людей · '+s.started+'\n'+s.sources.map(x=>x.name+' · '+x.count).join('\n');
 return 'С запуска · '+s.growth.total+'   Новые сегодня · +'+s.growth.fresh+'\nЛюдей · '+s.users+'   Групп · '+s.groups+'   Ответов · '+s.events+'\n'+s.sections.map(x=>x.name+' · '+x.count).join('\n');
}
async function sendChart(api,m,cb,s,tab,en,alerts){
 const markup=controls(tab,en,alerts);
 try{
  const {rasterize}=await import('./cards.js');
  const bytes=rasterize(tab==='system'?systemChart():chart(s,tab));
  succeeded('render');
  const form=new FormData();
  form.set('chat_id',String(m.chat.id));
  form.set('reply_markup',JSON.stringify(markup));
  if(cb){
   form.set('message_id',String(m.message_id));
   form.set('media',JSON.stringify({type:'photo',media:'attach://file'}));
  }else form.set('protect_content','true');
  form.set(cb?'file':'photo',new Blob([bytes],{type:'image/png'}),'today.png');
  await api(cb?'editMessageMedia':'sendPhoto',form);
 }catch(e){
  if(e.unchanged)return;
  if(cb&&(e.missingMessage||e.uneditable)){
   return sendChart(api,m,null,s,tab,en,alerts);
  }
  failed('render',e);
  if(e.code===429||e.code===403)throw e;
  const text='Сегодня · '+s.time+' · Самара\n'+brief(s,tab);
  if(cb&&m.photo)await api('editMessageCaption',{chat_id:m.chat.id,message_id:m.message_id,caption:text,reply_markup:markup});
  else await api('sendMessage',{chat_id:m.chat.id,text,protect_content:true,reply_markup:markup});
 }
}
async function details(api,m,en,action,store,metrics){
 const tr=(ru,eng)=>en?eng:ru;
 const btn=(text,key)=>({text,callback_data:'report:'+key});
 const rows=[];
 let text;
 if(action.startsWith('reply:')){
  const period=Number(action.split(':')[1]);
  const r=metrics.replyStats(period);
  const periods={1:tr('Сегодня','Today'),7:tr('7 дней','7 days'),30:tr('30 дней','30 days')};
  rows.push([1,7,30].map(n=>btn((period===n?'✓ ':'')+periods[n],'reply:'+n)));
  text=['REPLY · '+periods[period]+tr(' · Самара',' · Samara'),'',
   tr('Входы в личку','Private starts')+' · '+r.starts,
   tr('Уникальные пользователи','Unique users')+' · '+r.users,
   tr('Из них впервые в боте','First-time bot users')+' · '+r.fresh,'',
   tr('Ответы в чатах и каналах','Group and channel replies')+' · '+(r.profile+r.compare),
   tr('Профили','Profiles')+' · '+r.profile,
   tr('Сравнения','Comparisons')+' · '+r.compare,'',
   tr('Вход засчитывается при запуске бота по ссылке из ответа.','Starts are counted when someone launches the bot via the reply link.')].join('\n');
 }else if(action==='route'){
  text=routePage(JSON.parse(store.get('error-journal')||'{}').entries||[],en);
  rows.push([btn(tr('К ошибкам','Errors'),'errors'),btn(tr('Журнал','Log'),'journal:0')]);
 }else if(action.startsWith('journal:')){
  const result=journalPage(store,en,Number(action.split(':')[1]),Date.now(),m.photo?3:5);
  const {page,pages}=result;
  action='journal:'+page;
  text=result.text;
  rows.push([...(page?[btn('←','journal:'+(page-1))]:[]),btn(tr('К ошибкам','Errors'),'errors'),...(page+1<pages?[btn('→','journal:'+(page+1))]:[])]);
 }else if(action==='errors'){
  const counts=errorSummary(store);
  const labels={telegram:'Telegram',faceit:'FACEIT',render:tr('Генерация карточек','Card rendering'),
   delete:tr('Удаление сообщений','Message deletion'),timeout:tr('Таймауты','Timeouts'),
   other:tr('Прочие','Other'),legacy:tr('Без категории','Unclassified')};
  text=tr('Ошибки за 24 часа','Errors in 24 hours')+' · '+Object.values(counts).reduce((a,b)=>a+b,0)+'\n\n'+
   Object.entries(counts).map(([k,n])=>labels[k]+' · '+n).join('\n');
  const {total}=journalPage(store,en,0);
  rows.push([btn(tr('Журнал ошибок','Error log')+' · '+total,'journal:0'),btn(tr('Маршрут · Happ','Route · Happ'),'route')]);
  if(total<Object.values(counts).reduce((a,b)=>a+b,0))text+='\n\n'+tr('Часть ошибок сохранена только в счётчиках.','Some errors only have counters.');
 }else{
  const [,period,index]=action.split(':').map(Number);
  const names=metrics.activeNames(store,period);
  const size=25,pages=Math.max(1,Math.ceil(names.length/size)),page=Math.min(index,pages-1);
  const key=i=>'names:'+period+':'+i;
  action=key(page);
  const periods={1:tr('Сегодня','Today'),7:tr('7 дней','7 days'),30:tr('30 дней','30 days')};
  rows.push([1,7,30].map(n=>btn((period===n?'✓ ':'')+periods[n],'names:'+n+':0')));
  text=tr('Активные ники FACEIT','Active FACEIT nicknames')+' · '+names.length+'\n'+periods[period]+tr(' · Самара',' · Samara')+
   ' · '+(page+1)+'/'+pages+'\n\n'+(names.slice(page*size,(page+1)*size).map((n,i)=>(page*size+i+1)+'. '+n).join('\n')||
   tr('Нет активных игроков с привязанным ником.','No active players with linked nicknames.'));
  if(pages>1)rows.push([...(page?[btn('←',key(page-1))]:[]),...(page+1<pages?[btn('→',key(page+1))]:[])]);
 }
 rows.push([btn(tr('↻ Обновить','↻ Refresh'),action),btn(tr('К аналитике','Analytics'),'overview')]);
 const data={chat_id:m.chat.id,text,reply_markup:{inline_keyboard:rows}};
 try{
  // Always update the protected message that was actually tapped.
  if(m.has_protected_content&&m.message_id){
   try{
    if(!m.photo)return await api('editMessageText',{...data,message_id:m.message_id});
    if(text.length<=1024){
     const {rasterize}=await import('./cards.js');
     const label=tr('АНАЛИТИКА','ANALYTICS');
     const banner=rasterize(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="132"><rect width="900" height="132" fill="#14151b"/><rect width="12" height="132" fill="#ff6726"/><text x="50" y="82" font-size="44" font-weight="700" fill="#fff">FACEIT SQUAD<tspan dx="16" fill="#ff803d">/ ${label}</tspan></text></svg>`);
     const form=new FormData();
     form.set('chat_id',String(m.chat.id));
     form.set('message_id',String(m.message_id));
     form.set('media',JSON.stringify({type:'photo',media:'attach://file',caption:text}));
     form.set('file',new Blob([banner],{type:'image/png'}),'analytics.png');
     form.set('reply_markup',JSON.stringify(data.reply_markup));
     return await api('editMessageMedia',form);
    }
   }catch(e){if(!e.missingMessage&&!e.uneditable)throw e}
  }
  await api('sendMessage',{...data,protect_content:true});
 }catch(e){if(!e.unchanged)throw e}
}
export async function ownerReport(update,{store,metrics,api}){
 const cb=update.callback_query;
 const m=cb?.message||update.message;
 const match=cb?null:m?.text?.trim().match(/^\/start(?:@FaceitOriginalBot)? analytics(?:_([a-f0-9]{48}))?$/);
 const action=cb?.data?.match(/^report:(open|refresh|overview|growth|hours|sources|retention|system|on|off|errors|route|reply:(?:1|7|30)|journal:[0-9]{1,5}|names:(?:1|7|30):[0-9]{1,8})$/)?.[1];
 if(!match&&!action)return false;
 const alertAction=action==='on'||action==='off';
 const tab=alertAction?'system':action==='system'||Object.hasOwn(tabs,action)?action:'overview';
 const user=privateUser(update);
 if(!user)return true;
 const state=JSON.parse(store.get(access)||'{}');
 if(!state.owner&&state.candidate===String(user.id)&&state.until>Date.now()&&match?.[1]&&/^[a-f0-9]{64}$/.test(state.hash)){
  const digest=createHash('sha256').update(match[1]).digest();
  if(timingSafeEqual(digest,Buffer.from(state.hash,'hex'))){
   state.owner=state.candidate;
   store.set(access,JSON.stringify({owner:state.owner}));
  }
 }
 const allowed=String(user.id)===state.owner,en=locale(user)==='en';
 if(cb)await api('answerCallbackQuery',{callback_query_id:cb.id,...(allowed?{}:{text:en?'Access denied':'Нет доступа'})}).catch(()=>{});
 if(!allowed){
  if(!cb)await api('sendMessage',{chat_id:user.id,text:en?'Only the bot owner can access analytics.':'Аналитика доступна только владельцу бота.'});
  return true;
 }
 if(action==='errors'||action==='route'||action?.startsWith('reply:')||action?.startsWith('journal:')||action?.startsWith('names:')){
  await details(api,m,en,action,store,metrics);
  return true;
 }
 if(alertAction){
  if(action==='on')state.alerts=en?'en':'ru';
  else delete state.alerts;
  store.set(access,JSON.stringify(state));
 }
 // Never edit a shareable menu into a private report.
 await sendChart(api,m,action==='open'?null:cb,metrics.today(),tab,en,state.alerts);
 return true;
}
