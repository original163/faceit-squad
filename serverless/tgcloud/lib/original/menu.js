import {nonce} from './nonce.js';
import {showMaps} from './maps.js';
import {describe} from './career.js';
import {showForm} from './form.js';
import {chatMenu,privateSection} from './chat-menu.js';
import {settingsActions,settings,prefs,setNick,getGoal,progress,styled} from './settings.js';
import {lastMatch} from './last-match.js';
import {locale,translator} from './language.js';
import {respond} from './commands.js';
import {versus} from './inline.js';
import {averageKills,avgKillLabel,avgKillText} from './player.js';
import {achievements,awardText} from './achievements.js';
const esc=v=>String(v??'—').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const valid=s=>/^[-_a-z0-9]{1,32}$/i.test(s);
const heading='🎮 <b>FACEIT Squad</b>   ·   CS2';
const bot='FaceitOriginalBot';
const avg=(games,k)=>{
 const values=games.map(g=>g[k]).filter(Number.isFinite);
 return values.length?(values.reduce((a,b)=>a+b,0)/values.length).toFixed(k==='kd'?2:1):'—';
};
// Only an explicit, standalone group command may use the anonymous sender path.
export function groupMenuRequest(m){
 if(!['group','supergroup'].includes(m?.chat?.type)||m.is_automatic_forward||m.forward_origin)return false;
 const text=m.text?.trim()||'';
 return /^\/menu(?:@FaceitOriginalBot)?$/i.test(text)||
  (!m.reply_to_message&&!m.sender_chat&&/^(меню|menu)$/i.test(text));
}
export async function menu(update,{api,store,load,games,homeExtras}){
 const cb=update.callback_query,m=cb?.message||update.message;
 if(!m||!['private','group','supergroup'].includes(m.chat.type))return;
 const chat=m.chat.id, group=m.chat.type!=='private';
 const requested=!cb&&groupMenuRequest(m);
 const anonymous=requested&&!!m.sender_chat;
 const user=cb?.from||m.from||(anonymous?m.sender_chat:null);
 if(!cb&&group&&m.is_automatic_forward)return;
 const lang=locale(user),t=translator(lang);
 const added=m.new_chat_members?.some(x=>x.username===bot);
 if(!user||(!added&&!anonymous&&(user.is_bot||(!cb&&m.sender_chat))))return;
 const id=user.id, topic=m.is_topic_message?m.message_thread_id:undefined;
 if(group)return chatMenu({m,cb,requested,added,lang,id,api,store,load});
 const key='player:'+id, draft='draft:'+chat+':'+(topic||0)+':'+id;
 let action='',owner='',input='';
 const text=m.text?.trim()||'';
 const privateChat=chat===id;
 const start=privateChat&&!cb&&/^\/start(?:@FaceitOriginalBot)?(?:\s+(?!menu$|settings$)\S+)?$/i.test(text);
 let next=start?privateSection(text):'';
 const deliver=(data,visual)=>api('sendMessage',{...data,message_thread_id:topic},visual);
 if(cb){
  if(!cb.data?.startsWith('d:'))return;
  [,owner,...action]=cb.data.split(':');
  action=action.join(':');
  await api('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
  if(owner!=='0'&&owner!==String(id))action='home';
  if(!/^[a-z]+[0-9]{0,2}(?::[-_a-zA-Z0-9]{1,32})?$/.test(action))action='home';
 }else if(/^\/(start|menu|help)(@FaceitOriginalBot)?(\s.*)?$/i.test(text)||(/^(Меню|Menu)$/i.test(text))){
  action=/^\/start(?:@FaceitOriginalBot)? settings$/i.test(text)?'settings':'home';
 }else if(text.startsWith('/')){
  const cmd=text.split('@')[0].toLowerCase();
  if(/^\/(vs|stats|me|reset)(@FaceitOriginalBot)?$/i.test(text)){
   action=({'/me':'mine','/stats':'find','/vs':'compare','/reset':'reset'})[cmd];
  }else{
   let players;
   const reply=await respond(m,load,store,p=>{players=p});
   if(reply){
    await store.set(draft,'');
    reply.reply_markup??={inline_keyboard:[]};
    reply.reply_markup.inline_keyboard.push([{text:t('🏠  Меню'),callback_data:'d:0:home'}]);
    return deliver(reply,players?{players}:undefined);
   }
   return;
  }
 }else{
  if(!text)return;
  const state=JSON.parse(await store.get(draft)||'null');
  if(state&&state.until>Date.now()){
   action=state.action;input=text;next=state.next;
  }else action='home';
 }
 const btn=(label,a,style)=>({text:label,callback_data:'d:'+id+':'+a,...(style?{style}:{})});
 const home=()=>btn(t('🏠  Меню'),'home');
 const back=()=>[home()];
 const send=async(body,rows,extra={},visual)=>{
  const data={chat_id:chat,text:body,parse_mode:'HTML',reply_markup:{inline_keyboard:rows},...extra};
  if(cb&&owner===String(id)){
   try{return await api('editMessageText',{...data,message_id:m.message_id},visual)}
   catch(e){if(e.unchanged||/message is not modified/i.test(e.description||''))return;if(!e.missingMessage&&!e.uneditable)throw e}
  }
  return deliver(data,visual);
 };
 const prompt=async(a,label)=>{
  const sent=await deliver({chat_id:chat,message_thread_id:topic,parse_mode:'HTML',
   text:label+'\n\n'+t('Для выхода напиши «Отмена».'),
   reply_markup:{inline_keyboard:[[btn(lang==='ru'?'Отмена':'Cancel','home')]]}});
  await store.set(draft,JSON.stringify({action:a,msg:sent.message_id,until:Date.now()+600000}));
 };
 if(/^(отмена|cancel)$/i.test(input)){action='home';input=''}
 let mine=await store.get(key);
 // Bind confirmation to the latest successful lookup in this private chat.
 const confirmation=action.match(/^(accept|rename)(?::([a-f0-9]{12}))?$/);
 if(confirmation){
  action=confirmation[1];
  if(!privateChat||!cb||owner!==String(id))return;
  const state=JSON.parse(await store.get(draft)||'null');
  if(state?.token&&state.token!==confirmation[2])return;
  if(mine||state?.action!=='intro'||!state.candidate||state.until<=Date.now()||!state.msg||state.msg!==m.message_id){
   return send(lang==='ru'?'Подтверждение устарело. Открой последнее сообщение или начни заново.':'Confirmation expired. Use the latest message or start again.',
    [[mine?btn(t('👤  Мой профиль'),'mine'):btn(lang==='ru'?'Ввести ник':'Enter nickname','intro'),home()]]);
  }
  next=state.next;
  if(action==='accept'){
   await setNick(store,id,state.candidate);
   mine=state.candidate;
   action=next||'mine';
  }else action='intro';
 }
 await store.set(draft,'');
 if(start){
  if(next)action=next;
  if(!mine&&!['compare','find'].includes(next))action='intro';
 }
 const [rawOp,nick]=action.split(':');
 const formAction=/^(form|trend|log)[a-d]?\d{0,2}$/.test(rawOp);
 const mapAction=/^(?:(?:allmaps|maps[a-e]?)\d{0,2}|arena[a-e][a-z]{7})$/.test(rawOp);
 let op=formAction?'form':mapAction?'maps':rawOp;
 const options=await prefs(store,id);
 if((op==='erase'||op==='purge')&&(owner!==String(id)||chat!==id))return;
 if(op!=='purge'&&op!=='erase'&&store.confirm)await store.confirm(id,null);
 if(op==='intro'&&privateChat&&!mine){
  const tr=(ru,en)=>lang==='ru'?ru:en;
  const skip=btn(tr('Пропустить','Skip'),'home');
  const ask=async body=>{
   await store.set(draft,JSON.stringify({action:'intro',next,until:Date.now()+600000}));
   return send(body,[[skip]]);
  };
  if(!input)return ask(tr('👋 <b>Введи свой ник FACEIT</b>\n\nПокажу твой профиль CS2. Сохраню ник только после подтверждения.',
   '👋 <b>Enter your FACEIT nickname</b>\n\nI’ll show your CS2 profile and save the nickname only after you confirm.'));
  if(!valid(input))return ask(tr('Пришли только ник FACEIT, без ссылки и пробелов.','Send just your FACEIT nickname, without a link or spaces.'));
  let player;
  try{player=await load(input,true,20)}catch{player=null}
  if(!player?.nick||player.error||!valid(player.nick)){
   const error=player?.error||'Не удалось получить данные FACEIT. Повтори позже.';
   return ask(esc(t(error))+'\n\n'+tr('Введи ник ещё раз или пропусти этот шаг.','Enter your nickname again or skip this step.'));
  }
  const caption=tr('Это твой профиль?','Is this your profile?');
  const body='<b>'+esc(player.nick)+'</b> · '+(player.elo??'—')+' Elo · '+tr('Уровень ','Level ')+(player.level??'—')+'\n\n'+caption;
  const token=await nonce(store);
  const rows=[[btn(tr('Да, это я','Yes, that’s me'),'accept:'+token,'success'),btn(tr('Другой ник','Try another'),'rename:'+token)]];
  const sent=await send(body,rows,{},{players:[player],caption,home:true});
  await store.set(draft,JSON.stringify({action:'intro',next,token,msg:sent.message_id,candidate:player.nick,until:Date.now()+600000}));
  return;
 }
 if(op==='intro')op='home';
 if(settingsActions.has(op)){
  return settings({op,nick,mine,id,lang,store,load,send,home,prompt,btn,input,t,options});
 }
 if(op==='home'){
  const {report}=homeExtras?.(update)??{};
  const social=[btn(lang==='ru'?'👥  Интеграция в чат':'👥  Chat integration','guide')];
  const rows=[
   [btn(t('👤  Мой профиль'),'mine','primary'),btn(t('⚔️  Сравнить'),'compare','primary')],
   [btn(t('🔎  Найти игрока'),'find'),btn(t('📈  Моя форма'),'form')],
   social,
   [btn(t('⭐  Избранное'),'favorites'),btn(t('⚙️  Настройки'),'settings')]
  ];
  rows.push([{text:lang==='ru'?'💬 Фидбек':'💬 Feedback',callback_data:'fb:write'},
   {text:t('↗  Поделиться'),url:'https://t.me/share/url?url='+encodeURIComponent('https://t.me/FaceitOriginalBot?start=card')}]);
  if(report)rows.push([{text:t('📊  Аналитика бота'),callback_data:'report:open'}]);
  return send(heading+'\n\n'+(mine?t('Твой профиль   ·   <b>')+esc(mine)+'</b>':t('Нажми «Мой профиль» и укажи ник FACEIT один раз.\nМожно сразу найти или сравнить любых игроков.')),rows,{},{players:[],home:true});
 }
 if(op==='guide'){
  const ru=lang==='ru';
  const text=ru?'👥 <b>Интеграция в чат</b>\n\nДобавь FACEIT Squad в вашу группу, чтобы показывать карточки игроков, сравнивать участников и вести общий рейтинг Elo.\n\n<b>1. Добавь бота</b> — нажми кнопку ниже и выбери группу.\n<b>2. Открой общее меню</b> — отправь /menu@FaceitOriginalBot и закрепи меню.\n<b>3. Вступи в рейтинг</b> — каждый участник сохраняет свой ник в личке. Карточки открываются прямо в общем чате; для рейтинга нажми «Рейтинг чата» → «Моё участие».\n\nКарточку друга по ответу можно показать, если он вступил в рейтинг этого чата. Для кнопок и рейтинга права администратора не нужны. Для русских текстовых команд и удаления команд после карточки нужны права администратора.':
   '👥 <b>Chat integration</b>\n\nAdd FACEIT Squad to your group to compare players and keep a shared Elo leaderboard.\n\n<b>1. Add the bot</b> — use the button below and choose a group.\n<b>2. Open the shared menu</b> — send /menu@FaceitOriginalBot and pin the menu.\n<b>3. Join the leaderboard</b> — each participant links their nickname in private, then taps Leaderboard → My membership.\n\nReply-based friend profiles require their participation in this group leaderboard. Buttons and the leaderboard do not require admin privileges. For Russian text commands and command cleanup, make the bot an admin.';
  return send(text,[[{text:ru?'➕ Добавить бота в чат':'➕ Add bot to chat',url:'https://t.me/FaceitOriginalBot?startgroup=squad',style:'primary'}],
   [btn(ru?'📢 Интеграция в канал':'📢 Channel integration','guidechannel')],[{text:ru?'📨 Пригласить друзей':'📨 Invite friends',url:'https://t.me/share/url?url='+encodeURIComponent('https://t.me/FaceitOriginalBot?start=invite')}],back()]);
 }
 if(op==='guidechannel'){
  const ru=lang==='ru';
  const text=ru?'📢 <b>Интеграция в канал</b>\n\n1. Открой настройки канала → Администраторы → Добавить администратора. Найди @FaceitOriginalBot.\n2. Разреши ему публиковать сообщения. Право удаления сообщений нужно только для очистки команд.\n3. Опубликуй пост с ником FACEIT и ответь на него командой /profile. Для сравнения двух ников используй /compare.\n\nОбщий рейтинг доступен в группе обсуждений канала: добавь бота туда и вызови /menu.':
   '📢 <b>Channel integration</b>\n\n1. Open Channel Settings → Administrators → Add Administrator. Find @FaceitOriginalBot.\n2. Allow posting messages. Delete permission is only needed for cleaning up commands.\n3. Publish a post containing a FACEIT nickname and reply with /profile. To compare two nicknames, use /compare.\n\nThe leaderboard is available in the linked discussion group: add the bot there and send /menu.';
  return send(text,[[btn(ru?'‹ Интеграция в чат':'‹ Chat integration','guide'),home()]]);
 }

 if(op==='reset')return send(t('Забыть сохранённый ник? Участие в рейтингах чатов управляется отдельно.'),[[btn(t('Забыть'),'forget','danger'),home()]]);
 if(op==='forget'){await setNick(store,id,'');return send(t('Ник удалён.'),[back()])}
 if(op==='compare'){
  const rows=[];
  if(mine)rows.push([btn(t('⚔️  Я против игрока'),'duel','primary')]);
  else rows.push([btn(t('👤  Сохранить свой ник'),'save')]);
  rows.push([btn(t('Сравнить двух игроков'),'pair')]);
  if(mine){
   const rivals=options.favorites.filter(n=>n.toLowerCase()!==mine.toLowerCase());
   for(let i=0;i<rivals.length;i+=2)rows.push(rivals.slice(i,i+2).map(n=>btn('VS  '+n,'rival:'+n)));
  }
  return send(t('⚔️  <b>Сравнение</b>\n\n')+(mine?esc(mine)+t(' против кого?'):t('Выбери, кого сравнить.')),[...rows,back()]);
 }
 if(op==='pair'||op==='duel'||op==='rival'){
  const pair=op==='pair';
  if(!pair&&!mine)return prompt('save',t('введи свой ник FACEIT.'));
  const ask=pair?t('введи два ника через пробел, например <code>original163 donk</code>.'):t('введи ник соперника.');
  if(!input&&!nick)return prompt(op,ask);
  const names=pair?input.split(/\s+(?:vs\s+)?/i):[mine,nick||input];
  if(names.length!==2||!names.every(valid)||names[0].toLowerCase()===names[1].toLowerCase())return prompt(pair?'pair':'duel',t('нужны разные игроки. ')+ask);
  const ps=(await Promise.all(names.map(n=>load(n,true,options.short?options.limit:20)))).map(p=>p.error?p:styled(p,options));
  const bad=ps.findIndex(p=>p.error);
  if(bad>=0)return send(esc(names[bad])+' · '+esc(t(ps[bad].error)),[[btn(t('Попробовать снова'),pair?'pair':'duel'),home()]]);
  const v=versus(...ps,lang).input_message_content;
  return send(v.message_text,[[btn(t('⚔️  Ещё сравнение'),'compare'),home()]],{parse_mode:undefined,entities:v.entities},{players:ps,caption:ps.map(p=>p.nick).join(' VS ')+' · CS2'+(ps.every(p=>Number.isFinite(p.elo))?'\n'+v.message_text.split('\n').at(-1):'')});
 }
 if(!['save','mine','form','maps','allmaps','view','find','details','badges'].includes(op))return;
 const save=op==='save'||(op==='mine'||op==='form'&&!nick)&&!mine;
 const target=input||nick||(op==='find'||save?'':mine);
 if(!target||!valid(target))return prompt(save?'save':'find',save?t('введи свой ник FACEIT. Я запомню его для твоего аккаунта.'):t('введи ник игрока FACEIT.'));
 if(op==='form')return showForm({rawOp,target,options,games,load,lang,send,btn,home,t,esc});
 if(op==='maps')return showMaps({rawOp,target,options,games,load,lang,send,btn,home,t,esc});
 const extra=op==='details'||op==='badges';
 const base=await load(target,true,options.short?options.limit:20);
 const p=styled(base,options);
 if(p.error){
  const retry=mine&&mine===target?btn(t('⚙️  Мой ник'),'settings'):btn(t('Другой ник'),save?'save':'find');
  return send(esc(t(p.error)),[[retry,home()]]);
 }
 const ru=lang==='ru';
 const details=btn(ru?'📊 Стиль игры':'📊 Play style','details:'+p.nick);
 const badges=btn(ru?'🏅 Достижения Squad':'🏅 Squad achievements','badges:'+p.nick);
 const info=p.career?describe(p.career,lang):null;
 if(op==='badges'){
  const stats=p.awards??achievements(await games(target,100).catch(()=>[]),p.career),awards=awardText(stats,lang);
  const body=awards.cards.map(b=>b.title+' · '+b.display+' · '+b.status+'\n'+b.desc+' · '+b.goal).join('\n\n')+'\n\n'+(ru?'Клатчи · за всё время':'Clutches · lifetime')+'\n'+awards.clutches.map(c=>c.id+'  '+c.display+'  ('+c.detail+')').join('\n');
  return send('🏅 '+esc(p.nick)+' · '+badges.text+'\n'+body,[[details,btn(t('👤  Профиль'),'view:'+p.nick)],[home()]],{},{players:[{...p,screen:'badges',awards:stats}],caption:''});
 }
 if(extra){
  const summary=!info?(ru?'Нет данных':'No data'):info.style+'\n'+avgKillLabel(p)+'   '+avgKillText(p)+'\n'+info.metrics.map(r=>r.label+'   '+r.text).join('\n')+'\n'+(ru?'За раунд':'Per round')+'\n'+info.perRound.map(r=>r.label+'   '+r.text).join('\n');
  return send('🎯 '+esc(p.nick)+' · '+details.text+' · '+t('За всё время')+'\n'+summary,[[badges,btn(t('👤  Профиль'),'view:'+p.nick)],[home()]],{},info?{players:[{...p,screen:op}],caption:''}:undefined);
 }
 if(save)await setNick(store,id,p.nick);
 const own=save||p.nick.toLowerCase()===mine?.toLowerCase();
 if(own)p.goal=await getGoal(store,id,p.nick);
 const goal=progress(p,lang);
 const last=lastMatch(p.lastMatchAt,lang,Date.now(),p.zone);
 if(options.short){
  const list=await games(target,options.limit);
  if(!list.length)return send(t('Не удалось получить историю матчей.'),[[btn(t('Повторить'),'view:'+p.nick),btn(t('⚙️  Настройки'),'period')]]);
  const wins=list.filter(g=>g.win).length;
  const mean=k=>list.every(g=>Number.isFinite(g[k]))?Number(avg(list,k)):null;
  Object.assign(p,{...averageKills(list),period:list.length,matches:list.length,wins,wr:Math.round(wins*100/list.length),kd:mean('kd'),adr:mean('adr'),hs:Math.round(mean('hs')??NaN),recent:list.slice(0,5).map(g=>String(g.win))});
  if(!Number.isFinite(p.hs))p.hs=null;
 }
 const label=p.period?t('Последние ')+p.period:t('За всё время');
 const pct=v=>v==null?'—':v+'%';
 const body='🎯  <b>'+esc(p.nick)+'</b>   ·   CS2\n<b>'+esc(p.elo)+t(' Elo</b>   ·   Уровень ')+esc(p.level)+'\n\n'+
  (goal?goal.text+'\n\n':'')+'<b>'+label+'</b>\n'+esc(p.matches)+t(' матчей   ·   ')+pct(p.wr)+t(' побед\nK/D  <b>')+esc(p.kd?.toFixed(2))+'</b>   ·   ADR  <b>'+esc(p.adr)+'</b>   ·   HS  <b>'+pct(p.hs)+'</b>\n'+avgKillLabel(p)+'  <b>'+avgKillText(p)+'</b>\n\n'+
  t('Последние игры   ')+(p.recent.map(v=>+v?'🟩':'🟥').join('')||'—')+(last?'\n'+last.line:'')+(save?t('\n\n✓ Ник сохранён'):'');
 const rows=[[btn(t('📊  Форма'),'form:'+p.nick),btn(t('🗺  Карты'),'maps:'+p.nick)],
  [btn(own||!mine?t('⚔️  Сравнить'):t('⚔️  Сравнить со мной'),own||!mine?'compare':'rival:'+p.nick,'primary')]];
 rows.splice(1,0,info?[details,badges]:[badges]);
 rows.push([home(),own?(btn(t('⚙️  Настройки'),'settings')):{text:'FACEIT ↗',url:'https://www.faceit.com/en/players/'+encodeURIComponent(p.nick)}]);
 if(!own){
  const favorite=options.favorites.some(n=>n.toLowerCase()===p.nick.toLowerCase());
  rows.push([btn(favorite?t('⭐  В избранном'):t('☆  В избранное'),favorite?'favorites':'addfav:'+p.nick)]);
 }else rows.push([btn(t('🎯  Цель по Elo'),'goal')]);
 return send(body+(info?'\n'+t('За всё время')+' · '+info.style:''),rows,{},{players:[p],caption:save?t('  ✓ Ник сохранён').trim():''});
}
