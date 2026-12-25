import {weeklySettings} from './weekly.js';

const routes={profile:'mine',form:'form',maps:'maps',compare:'compare',find:'find',badges:'badges'};
export function privateSection(text){
 const slug=text.match(/^\/start(?:@FaceitOriginalBot)? go_([a-z]+)$/i)?.[1]?.toLowerCase();
 return Object.hasOwn(routes,slug)?routes[slug]:'';
}

// inline.js serializes updates by chat. Only the shared message ID and its format persist.
export async function chatMenu({m,cb,requested,added,lang,id,api,store,load}){
 const chat=m.chat.id,key='shared:'+chat,team='team:'+chat;
 const tr=(ru,en)=>lang==='ru'?ru:en;
 const answer=(text,show_alert=false)=>cb&&api('answerCallbackQuery',{callback_query_id:cb.id,text,show_alert}).catch(()=>{});
 const menuAlias=!m.forward_origin&&!m.via_bot&&/^\/(?:start|help)(?:@FaceitOriginalBot)?(?: squad)?$/i.test(m.text?.trim()||'');
 if(!cb&&!requested&&!added&&!menuAlias)return;
 if(cb&&!cb.data?.startsWith('d:'))return;
 const [,owner,op='home',nick]=cb?.data?.split(':')||[];
 const topic=m.is_topic_message?m.message_thread_id:undefined;
 let current=JSON.parse(await store.get(key)||'null');
 const buttons=m.reply_markup?.inline_keyboard?.flat()||[];
 const legacy=buttons.some(b=>b.callback_data==='d:0:mine');
 const recap=buttons.length===1&&buttons[0].callback_data==='d:0:top';
 const hint=tr('Открой личку @FaceitOriginalBot или выбери раздел в общем меню.','Open @FaceitOriginalBot privately or use the shared menu.');
 if(cb){
  if(owner!=='0'||(recap&&op!=='top'))return answer(hint,true);
  if(!recap){
   if(current&&current.msg!==m.message_id)return answer(tr('Это старое меню. Используй последнее меню чата.','Use the latest group menu.'),true);
   if(!current){
    if(!legacy&&!buttons.some(b=>b.callback_data==='d:0:top'))return answer(hint,true);
    current={msg:m.message_id,photo:!!m.photo,topic};
    await store.set(key,JSON.stringify(current));
   }
  }
 }
 const btn=(text,action,style)=>({text,callback_data:'d:0:'+action,style});
 const link=(text,slug)=>({text,url:'https://t.me/FaceitOriginalBot?start='+slug});
 const home=()=>btn(tr('🏠 Меню','🏠 Menu'),'home');
 const links=[
  [link(tr('👤 Мой профиль','👤 My profile'),'go_profile'),link(tr('⚔️ Сравнить','⚔️ Compare'),'go_compare')],
  [link(tr('📈 Форма','📈 Form'),'go_form'),link(tr('🗺 Карты','🗺 Maps'),'go_maps')],
  [link(tr('🔎 Найти игрока','🔎 Find player'),'go_find'),link(tr('🏅 Достижения','🏅 Badges'),'go_badges')]
 ];
 const cleanCommand=!cb&&(requested||menuAlias)&&!m.via_bot&&m.text.trim().startsWith("/")&&m.message_id>0;
 const send=async(text,rows)=>{
  const data={chat_id:chat,parse_mode:'HTML',reply_markup:{inline_keyboard:rows}};
  if(current){
   const edit={...data,message_id:current.msg};
   try{
    return await (current.photo?api('editMessageCaption',{...edit,caption:text}):api('editMessageText',{...edit,text},undefined,{photo:undefined}));
   }catch(e){
    if(e.unchanged)return;
    if(!e.missingMessage||(cb&&!recap))throw e;
   }
  }
  const post=!topic&&(m.reply_to_message?.is_automatic_forward?m.reply_to_message.message_id:m.message_thread_id);
  const sent=await api('sendMessage',{...data,text,message_thread_id:topic,disable_notification:true,
   reply_parameters:cleanCommand&&!post?undefined:{message_id:post||m.message_id,allow_sending_without_reply:true}});
  await store.set(key,JSON.stringify({msg:sent.message_id,topic}));
  return sent;
 };
 if(['weekly','weekon','weekoff','weekzones','weekzone'].includes(op)){
  return weeklySettings({op,nick,api,store,chat,id,topic:current?.topic,lang,btn,home,
   denied:text=>answer(text,true),send:async(text,rows)=>{await answer();return send(text,[...rows,...links])}});
 }
 if(!['top','join','leave'].includes(op)){
  await answer(legacy?tr('Меню обновлено. Нажми нужный раздел ещё раз.','Menu updated. Tap your section again.'):undefined);
  const result=await send('🎮 <b>FACEIT Squad</b> · CS2\n\n'+tr(
   'Личная статистика откроется в боте. Чтобы показать карточку здесь, нажми «Поделиться».\n\nДля участия в рейтинге подтверди ник в «Моём профиле», вернись сюда и нажми «Рейтинг чата» → «Участвовать».',
   'Stats open in private. Tap Share to post a card here.\n\nConfirm your nickname in My profile, then come back and tap Leaderboard → Join.'),
   [...links,[btn(tr('🏆 Рейтинг чата','🏆 Leaderboard'),'top','primary')],
    [link(tr('⚙️ Настройки','⚙️ Settings'),'settings'),link(tr('💬 Фидбек','💬 Feedback'),'feedback')]]);
  // Only remove the triggering command after the menu is available.
  if(cleanCommand)await api('deleteMessage',{chat_id:chat,message_id:m.message_id}).catch(()=>{});
  return result;
 }
 const roster=JSON.parse(await store.get(team)||'{}');
 if(op==='join'){
  const mine=await store.get('player:'+id);
  if(!mine)return answer(tr('Сначала открой «Мой профиль» и подтверди ник в личке. Затем вернись и нажми «Участвовать».','Confirm your nickname in My profile privately, then return and tap Join.'),true);
  if(Object.entries(roster).some(([k,n])=>k!==String(id)&&n.toLowerCase()===mine.toLowerCase()))
   return answer(tr('Этот ник уже в рейтинге.','That nickname is already on the board.'),true);
  roster[id]=mine;
 }else if(op==='leave'){
  if(!roster[id])return answer(tr('Ты не участвуешь в рейтинге.','You are not on the board.'));
  delete roster[id];
 }
 if(op!=='top')await store.set(team,JSON.stringify(roster));
 await answer(op==='join'?tr('Ты в рейтинге','Joined'):op==='leave'?tr('Ты вышел из рейтинга','Left'):tr('Обновляю рейтинг…','Refreshing leaderboard…'));
 const names=Object.values(roster),players=[];let limited=false;
 for(let i=0;i<names.length;i+=5){
  const batch=await Promise.allSettled(names.slice(i,i+5).map(n=>load(n)));
  for(const {value:p} of batch){if(/Лимит FACEIT API/.test(p?.error||p?.warning||''))limited=true;if(Number.isFinite(p?.elo)&&/^[-_a-z0-9]{1,32}$/i.test(p.nick))players.push(p)}
  if(limited)break;
 }
 const rows=players.sort((a,b)=>b.elo-a.elo).slice(0,10).map((p,i)=>(['🥇','🥈','🥉'][i]||i+1+'.')+' <b>'+p.nick+'</b> · '+p.elo+' Elo');
 if(!names.length)rows.push(tr('Список пока пуст. Подтверди ник в «Моём профиле» и вернись сюда.','No players yet. Confirm your nickname in My profile and come back.'));
 if(players.some(p=>p.staleAt))rows.push(tr('Содержит сохранённые данные.','Includes cached data.'));
 if(limited)rows.push(tr('Лимит FACEIT API. Попробуйте позже.','FACEIT API rate limit. Please try again later.'));
 if(players.length<names.length)rows.push(tr('Часть данных недоступна.','Some results unavailable.'));
 return send(tr('🏆 <b>Топ чата по Elo</b>','🏆 <b>Group Elo leaderboard</b>')+' · '+names.length+'\n\n'+rows.join('\n')+'\n\n'+
  tr('При участии твой ник и Elo видны группе.','Joining makes your nickname and Elo public to this group.'),
  [[btn(tr('➕ Участвовать','➕ Join'),'join','success'),btn(tr('Выйти из топа','Leave board'),'leave')],
   [btn(tr('🔄 Обновить','🔄 Refresh'),'top'),btn(tr('📅 Сводка недели','📅 Weekly recap'),'weekly')],...links,[home()]]);
}
