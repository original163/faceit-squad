import {locale} from './language.js';
import {card,versus} from './inline.js';

export function groupCommands(ru){
 return [
  {command:'menu',description:ru?'🎮 Общее меню':'🎮 Shared menu'},
  {command:'myprofile',description:ru?'👤 Мой профиль':'👤 My profile'},
  {command:'form',description:ru?'📈 Моя форма · 20/50/100':'📈 My form · 20/50/100'},
  {command:'maps',description:ru?'🗺 Мои карты':'🗺 My maps'},
  {command:'achievements',description:ru?'🏅 Мои достижения':'🏅 My achievements'},
  {command:'compare',description:ru?'⚔️ Сравнить · выбор или ответ другу':'⚔️ Compare · choose or reply'},
  {command:'rating',description:ru?'🏆 Рейтинг чата':'🏆 Group leaderboard'},
  {command:'profile',description:ru?'👤 Показать профиль · ответ другу':'👤 Show profile · reply to friend'}
 ];
}

export function replyRequest(m){
 if(!['group','supergroup','channel'].includes(m?.chat?.type)||m.is_automatic_forward||m.forward_origin||m.via_bot)return;
 if(m.from?.is_bot&&!m.sender_chat)return;
 const match=m.text?.trim().match(/^\/(profile|compare|profile_nick|compare_nicks|профиль(?:[ \t]+(?:фейсит|faceit))?|сравнить)(?:@FaceitOriginalBot)?$/i);
 if(!match)return;
 const source=m.reply_to_message;
 if(!source?.message_id||source.chat?.id!==m.chat.id)return;
 const compare=/^(compare|compare_nicks|сравнить)$/i.test(match[1]);
 const names=(source.text??source.caption??'').trim().split(/\s+/);
 const valid=names.length===(compare?2:1)&&names.every(n=>/^[-_a-z0-9]{1,32}$/i.test(n))&&
  (!compare||names[0].toLowerCase()!==names[1].toLowerCase());
 return {compare,names:valid?names:[],source:source.message_id};
}

export async function publishReply(m,request,{load,api}){
 const {compare,names,source}=request;
 const lang=locale(m.from),tr=(ru,en)=>lang==='ru'?ru:en;
 const base={chat_id:m.chat.id,reply_parameters:{message_id:source,allow_sending_without_reply:false},
  ...(m.is_topic_message?{message_thread_id:m.message_thread_id}:{})};
 // Do not turn input errors into broadcasts to channel subscribers.
 const hint=async text=>{
  if(m.chat.type!=='channel')await api('sendMessage',{...base,text,disable_notification:true});
 };
 if(!names.length)return hint(compare?
  tr('Ответь на сообщение с двумя разными никами FACEIT через пробел.','Reply to two different FACEIT nicknames separated by a space.'):
  tr('Ответь на сообщение с одним ником FACEIT.','Reply to a message containing one FACEIT nickname.'));
 const results=await Promise.allSettled(names.map(async n=>load(n,true,20)));
 const invalid=results.findIndex(r=>r.status==='rejected'||r.value?.error||!r.value?.nick);
 if(invalid>=0){
  const reason=results[invalid].value?.error;
  if(/не найдены|нет профиля CS2/.test(reason||''))return hint(tr('Не найден профиль CS2 для ','No CS2 profile found for ')+names[invalid]+'.');
  if(/Лимит FACEIT API/.test(reason||''))return hint(tr('Лимит FACEIT API. Попробуйте позже.','FACEIT API rate limit. Please try again later.'));
  return hint(tr('Не удалось получить данные FACEIT. Попробуй позже.','Could not load FACEIT stats. Try again later.'));
 }
 const players=results.map(r=>r.value);
 const item=compare?versus(...players,lang):card(players[0],lang);
 const {message_text:text,entities}=item.input_message_content;
 // Only the original public reply carries this source. Inline shares keep their own link.
 for(const button of item.reply_markup.inline_keyboard.flat()){
  if(button.url==='https://t.me/FaceitOriginalBot?start=card')button.url='https://t.me/FaceitOriginalBot?start=reply';
 }
 const data={...base,text,entities,reply_markup:item.reply_markup};
 const sent=await api('sendMessage',data,{players,publicReply:true});
 // The result replies directly to the original, so the command can go away.
 if(sent?.photo?.length&&Number.isSafeInteger(sent.message_id)&&sent.message_id>0&&m.message_id>0&&m.message_id!==source){
  try{await api('deleteMessage',{chat_id:m.chat.id,message_id:m.message_id})}
  catch{/* trackTelegram records deletion failures separately. */}
 }
 return compare?'compare':'profile';
}
