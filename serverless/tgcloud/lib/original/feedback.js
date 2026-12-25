import {kv} from 'sdk';
import {locale} from './language.js';
export function feedbackInbox(clock=Date.now){
 async function allow(id,limit,span=60000){
  const key='original:feedback-limit:'+id+':'+Math.floor(clock()/span);
  return await kv.incr(key,1,{ttl:Math.ceil(span/1000)})<=limit;
 }
 return async function feedback(update,{store,api}){
  const cb=update.callback_query,m=cb?.message||update.message,user=cb?.from||m?.from;
  if(!user||user.is_bot||m?.chat?.type!=='private'||m.chat.id!==user.id||m.sender_chat)return false;
  const id=user.id,text=m.text?.trim()||'',ru=locale(user)==='ru';
  const tr=(a,b)=>ru?a:b;
  const action=cb?.data?.match(/^fb:(write|cancel|send)(?::([a-f0-9]{16}))?$/);
  const start=!cb&&/^\/start(?:@FaceitOriginalBot)? feedback$/i.test(text);
  const slot='draft:feedback:'+id;
  const draft=JSON.parse(await store.get(slot)||'null');
  if(!action&&!start&&(cb||text.startsWith('/')||!draft)){
   await store.set(slot,'');return false;
  }
  if(action)await api('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
  const button=(text,callback_data)=>({text,callback_data});
  const home=button(tr('🏠 Меню','🏠 Menu'),'d:0:home');
  const write=button(tr('💬 Написать','💬 Write'),'fb:write');
  const reply=(text,row=[home])=>api('sendMessage',{chat_id:id,text,protect_content:true,
   link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:[row]}});
  const owner=JSON.parse(await store.get('report-access')||'{}').owner;
  if(!/^[1-9]\d*$/.test(owner||'')){
   await store.set(slot,'');await reply(tr('Фидбек временно недоступен.','Feedback is temporarily unavailable.'));return true;
  }
  if(start||action?.[1]==='write'){
   await store.set('draft:'+id+':0:'+id,'');
   const code=(await store.nonce()).padStart(16,'0');
   await store.set(slot,JSON.stringify({code,until:clock()+600000}));
   await reply(tr('💬 Фидбек\n\nЧто улучшить в FACEIT Squad? Напиши одно сообщение до 1000 символов. После подтверждения владелец получит только текст. Не указывай личные данные.',
    '💬 Feedback\n\nHow can we improve FACEIT Squad? Write up to 1,000 characters in one message. After confirmation the owner will receive only your text. Leave out personal data.'),
    [button(tr('Отмена','Cancel'),'fb:cancel:'+code)]);
   return true;
  }
  if(!draft||draft.until<=clock()||(action&&action[2]!==draft.code)){
   await reply(tr('Черновик недоступен.','Draft unavailable.'),[write,home]);return true;
  }
  if(action?.[1]==='cancel'||(!cb&&/^(отмена|cancel)$/i.test(text))){
   await store.set(slot,'');await reply(tr('Отправка отменена.','Cancelled.'));return true;
  }
  if(action?.[1]==='send'&&draft.text){
   await store.set(slot,'');
   if(!await allow(id,3,3600000)||!await allow('inbox',10)){
    await reply(tr('Лимит отзывов. Попробуй позже.','Feedback limit reached. Try later.'),[write,home]);return true;
   }
   try{
    await api('sendMessage',{chat_id:owner,text:'💬 FACEIT Squad · Фидбек\n\n'+draft.text,
     protect_content:true,link_preview_options:{is_disabled:true}});
   }catch{
    await reply(tr('Не удалось подтвердить доставку.','Delivery could not be confirmed.'),[write,home]);return true;
   }
   await reply(tr('Спасибо! Отзыв отправлен владельцу.','Thank you! Your feedback was sent to the owner.'));
   return true;
  }
  if(cb||!text||text.length>1000){
   await reply(tr('Нужен текст до 1000 символов.','Send up to 1,000 characters of text.'),[button(tr('Отмена','Cancel'),'fb:cancel:'+draft.code)]);
   return true;
  }
  const code=(await store.nonce()).padStart(16,'0');
  await store.set(slot,JSON.stringify({text,code,until:clock()+600000}));
  await reply(tr('Отправить владельцу этот текст?','Send this text to the owner?')+'\n\n'+text,
   [button(tr('Отправить','Send'),'fb:send:'+code),button(tr('Изменить','Edit'),'fb:write'),button(tr('Отмена','Cancel'),'fb:cancel:'+code)]);
  return true;
 };
}
