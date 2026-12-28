import {weeklySettings} from './weekly.js';
import {announcementSettings} from './release-announcement.js';
import {nonce} from './nonce.js';

const routes={profile:'mine',form:'form',maps:'maps',compare:'compare',find:'find',badges:'badges'};
export function privateSection(text){
 const slug=text.match(/^\/start(?:@FaceitOriginalBot)? go_([a-z]+)$/i)?.[1]?.toLowerCase();
 return Object.hasOwn(routes,slug)?routes[slug]:'';
}

// A group message has one keyboard for everyone. Membership is managed only
// in a short-lived personal panel; the group message stays shared and neutral.
const panelKey=id=>'draft:rank:'+id;
const panelRead=async(store,id)=>{try{return JSON.parse(await store.get(panelKey(id))||'null')}catch{return null}};
function membershipBody(state,id,member,lang){
 const ru=lang==='ru';
 return {chat_id:id,text:(ru?'🏆 Моё участие в рейтинге':'🏆 My leaderboard membership')+
  (state.chat.title?' · '+state.chat.title:'')+'\n\n'+
  (member?(ru?'Ты уже участвуешь в рейтинге этого чата.':'You are already on this group leaderboard.'):(ru?'Ты пока не участвуешь в рейтинге этого чата.':'You are not on this group leaderboard yet.')),
  reply_markup:{inline_keyboard:[[{text:member?(ru?'Выйти из рейтинга':'Leave leaderboard'):(ru?'➕ Участвовать':'➕ Join'),callback_data:'r:'+state.token+':'+(member?'leave':'join'),style:member?'danger':'success'}]]}};
}
async function openMembership({m,id,lang,api,store,answer}){
 const ru=lang==='ru',chat=m.chat;
 const roster=JSON.parse(await store.get('team:'+chat.id)||'{}');
 const state={chat:{id:chat.id,type:chat.type,title:typeof chat.title==='string'?chat.title.slice(0,100):''},token:await nonce(store),until:Date.now()+600000};
 const previous=await panelRead(store,id);
 const body=membershipBody(state,id,Object.hasOwn(roster,String(id)),lang);
 let sent;
 try{
  if(previous?.msg&&previous.until>Date.now())try{sent=await api('editMessageText',{...body,message_id:previous.msg})}catch(e){if(!e.missingMessage&&!e.uneditable&&e.code!==400)throw e}
  if(!sent)sent=await api('sendMessage',{...body,protect_content:true});
  if(!Number.isSafeInteger(sent?.message_id)||sent.message_id<=0)throw Error('missing panel');
  await store.set(panelKey(id),JSON.stringify({...state,msg:sent.message_id}));
 }catch{return answer(ru?'Открой личку с ботом и запусти его, затем нажми «Моё участие» ещё раз.':'Start the bot in private, then tap My membership again.',true)}
 return answer(ru?'Управление участием открыто в личке с ботом.':'Membership controls are in your private bot chat.',true);
}
export async function membershipRequest(cb,store){
 const id=cb?.from?.id,m=cb?.message,parsed=cb?.data?.match(/^r:([a-f0-9]{12}):(join|leave)$/);
 if(!parsed||!Number.isSafeInteger(id)||m?.chat?.type!=='private'||m.chat.id!==id)return null;
 const state=await panelRead(store,id);
 if(!state||state.until<=Date.now()||state.token!==parsed[1]||state.msg!==m.message_id||
  !Number.isSafeInteger(state.chat?.id)||state.chat.id>=0||!['group','supergroup'].includes(state.chat.type))return null;
 return {...state,id,op:parsed[2]};
}
export async function memberAction({cb,lang,store,load,raw,send}){
 const request=await membershipRequest(cb,store),ru=lang==='ru';
 const answer=(text,show_alert=false)=>raw('answerCallbackQuery',{callback_query_id:cb.id,text,show_alert}).catch(()=>{});
 if(!request)return answer(ru?'Открой «Моё участие» в рейтинге чата ещё раз.':'Open My membership from the group leaderboard again.',true);
 const {chat,id,op}=request,team='team:'+chat.id;
 const before=JSON.parse(await store.get(team)||'{}'),member=Object.hasOwn(before,String(id));
 let response;
 if((op==='join'&&!member)||(op==='leave'&&member)){
  const current=JSON.parse(await store.get('shared:'+chat.id)||'null');
  if(!current?.msg)return answer(ru?'Сначала открой рейтинг в своём чате.':'Open the leaderboard in your group first.',true);
  // Reuse the same verified group join/leave path and its duplicate-nickname checks.
  // The caller holds the lock for this group and user.
  const fake={chat,message_id:current.msg,...(current.topic?{is_topic_message:true,message_thread_id:current.topic}:{})};
  try{
   await chatMenu({m:fake,cb:{...cb,data:'d:0:'+op,message:fake},lang,id,store,load,
    api:async(method,body,visual)=>{if(method==='answerCallbackQuery'){response=body;return {}}return send(method,body,visual)}});
  }catch{response??={text:ru?'Не удалось обновить общий рейтинг. Попробуй позже.':'Could not refresh the group leaderboard. Try again later.',show_alert:true}}
 }
 const after=JSON.parse(await store.get(team)||'{}'),now=Object.hasOwn(after,String(id));
 if(!response)response={text:now?(ru?'Ты уже в рейтинге':'Already on the board'):(ru?'Ты не участвуешь в рейтинге':'Not on the board')};
 await answer(response.text,!!response.show_alert);
 try{await raw('editMessageText',{...membershipBody(request,id,now,lang),message_id:request.msg})}catch(e){
  if(e.code!==400||!/not modified/i.test(e.description||e.message||''))return;
 }
}
// inline.js serializes updates by chat. Only the shared message ID and its format persist.
export async function chatMenu({m,cb,requested,requestedOp,added,lang,id,api,store,load}){
 const chat=m.chat.id,key='shared:'+chat,team='team:'+chat;
 const tr=(ru,en)=>lang==='ru'?ru:en;
 const answer=(text,show_alert=false)=>cb&&api('answerCallbackQuery',{callback_query_id:cb.id,text,show_alert}).catch(()=>{});
 const menuAlias=!m.forward_origin&&!m.via_bot&&/^\/(?:start|help)(?:@FaceitOriginalBot)?(?: squad)?$/i.test(m.text?.trim()||'');
 if(!cb&&!requested&&!added&&!menuAlias)return;
 if(cb&&!cb.data?.startsWith('d:'))return;
 const [,owner,op=requestedOp||'home',nick]=cb?.data?.split(':')||[];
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
    current={msg:m.message_id,photo:!!m.photo,topic,lang};
    await store.set(key,JSON.stringify(current));
   }
  }
 }
 const btn=(text,action,style)=>({text,callback_data:'d:0:'+action,style});
 const link=(text,slug)=>({text,url:'https://t.me/FaceitOriginalBot?start='+slug});
 const home=()=>btn(tr('🏠 Меню','🏠 Menu'),'home');
 const links=[
  [btn(tr('👤 Мой профиль','👤 My profile'),'gmine'),btn(tr('⚔️ Сравнение','⚔️ Compare'),'gcompare')],
  [btn(tr('📈 Моя форма','📈 My form'),'gform'),btn(tr('🗺 Мои карты','🗺 My maps'),'gmaps')],
  [btn(tr('🏅 Мои достижения','🏅 My achievements'),'gbadges'),link(tr('👤 Ввести ник','👤 Enter nickname'),'go_profile')],
  [link(tr('🔎 Найти игрока','🔎 Find player'),'go_find')]
 ];
 const cleanCommand=!cb&&(requested||menuAlias)&&!m.via_bot&&(requestedOp||m.text.trim().startsWith("/"))&&m.message_id>0;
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
  await store.set(key,JSON.stringify({msg:sent.message_id,topic,lang}));
  return sent;
 };
 if(['weekly','weekon','weekoff','weekzones','weekzone'].includes(op)){
  return weeklySettings({op,nick,api,store,chat,id,topic:current?.topic,lang,btn,home,
   denied:text=>answer(text,true),send:async(text,rows)=>{await answer();return send(text,[...rows,...links])}});
 }
 if(['announcements','announceon','announceoff'].includes(op))return announcementSettings({op,store,api,chat,id,lang,btn,home,denied:text=>answer(text,true),send:async(text,rows)=>{await answer();return send(text,rows)}});
 if(op==='member')return openMembership({m,id,lang,api,store,answer});
 if(!['top','join','leave'].includes(op)){
  await answer(legacy?tr('Меню обновлено. Нажми нужный раздел ещё раз.','Menu updated. Tap your section again.'):undefined);
  const result=await send('🎮 <b>FACEIT Squad</b> · CS2\n\n'+tr(
   'Карточки публикуются прямо в чате. Сначала сохрани свой ник в личке с ботом.\n\nОтветь на сообщение друга из рейтинга этого чата «Показать профиль» или «Сравнить». Для участия в рейтинге нажми «Рейтинг чата» → «Моё участие».',
   'Cards appear directly in this chat. Save your nickname in private first.\n\nReply to a friend on this group leaderboard with /profile or /compare. To join, tap Leaderboard → My membership.'),
   [...links,[btn(tr('🏆 Рейтинг чата','🏆 Leaderboard'),'gtop','primary')],
    [btn(tr('🔔 Анонсы обновлений','🔔 Release announcements'),'announcements')],
    [link(tr('⚙️ Настройки','⚙️ Settings'),'settings'),link(tr('💬 Фидбек','💬 Feedback'),'feedback')]]);
  // Only remove the triggering command after the menu is available.
  if(cleanCommand)await api('deleteMessage',{chat_id:chat,message_id:m.message_id}).catch(()=>{});
  return result;
 }
 const roster=JSON.parse(await store.get(team)||'{}');
 if(op==='join'){
  const mine=await store.get('player:'+id);
  if(!mine)return answer(tr('Сначала введите свой ник в личке с ботом.','Enter your nickname in private first.'),true);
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
 const result=await send(tr('🏆 <b>Топ чата по Elo</b>','🏆 <b>Group Elo leaderboard</b>')+' · '+names.length+'\n\n'+rows.join('\n')+'\n\n'+
  tr('При участии твой ник и Elo видны группе.','Joining makes your nickname and Elo public to this group.'),
  [[btn(tr('👤 Моё участие','👤 My membership'),'member','primary')],
   [btn(tr('🔄 Обновить','🔄 Refresh'),'gtop'),btn(tr('📅 Сводка недели','📅 Weekly recap'),'weekly')],...links,[btn(tr('🔔 Анонсы обновлений','🔔 Release announcements'),'announcements')],[home()]]);
 if(cleanCommand)await api('deleteMessage',{chat_id:chat,message_id:m.message_id}).catch(()=>{});
 return result;
}
