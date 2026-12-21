import {illustrated} from './photos.js';

// A forwarded button, document or protected report never becomes the public card.
export function privateScreen(update,store,api){
 const cb=update.callback_query,m=cb?.message||update.message,user=cb?.from||m.from;
 const personal=m.chat.type==='private'&&m.chat.id===user.id&&!m.sender_chat;
 const key='screen:'+user.id;
 let current=personal?JSON.parse(store.get(key)||'null'):null;
 if(personal&&!current&&cb?.data?.startsWith('d:')&&m.message_id&&m.from?.username==='FaceitOriginalBot'&&
    !m.has_protected_content&&!m.forward_origin&&!m.via_bot&&!m.document&&(m.photo||m.text)){
  current={msg:m.message_id,photo:!!m.photo};
 }
 return async(method,body,visual,target)=>{
  if(!personal||body.chat_id!==user.id||body.protect_content||!['sendMessage','editMessageText'].includes(method))
   return illustrated(api,method,body,target?{...m,...target}:m,visual,user);
  const {message_id:ignored,...data}=body;
  const deliver=async()=>{
   const source={...m,photo:current?.photo?[{}]:undefined};
   return current?illustrated(api,'editMessageText',{...data,message_id:current.msg},source,visual,user):
    illustrated(api,'sendMessage',data,source,visual,user);
  };
  let result;
  try{result=await deliver()}
  catch(e){
   if(current&&e.unchanged)result={message_id:current.msg,photo:current.photo?[{}]:undefined};
   else if(current&&(e.missingMessage||e.uneditable)){
    current=null;
    result=await deliver();
   }else throw e;
  }
  if(result?.message_id&&!cb?.data?.includes(':purge:')){
   const next={msg:result.message_id,photo:!!result.photo};
   if(store.get(key)!==JSON.stringify(next))store.set(key,JSON.stringify(next));
   current=next;
  }
  return result;
 };
}

// Feedback and giveaway prompts are protected. Keep them out of shareable media.
export function protectedReplies(update,store,api){
 const m=update.callback_query?.message||update.message;
 return async(method,data)=>{
  if(m.chat.type!=='private'||method!=='sendMessage'||data.chat_id!==m.chat.id||!data.protect_content||!data.reply_markup)return api(method,data);
  const key='protected:'+m.chat.id;
  const msg=Number(store.get(key));
  if(msg){
   const {protect_content,...edit}=data;
   try{return await api('editMessageText',{...edit,message_id:msg})}
   catch(e){
    if(e.unchanged)return {message_id:msg};
    if(!e.missingMessage&&!e.uneditable)throw e;
   }
  }
  const sent=await api(method,data);
  if(sent?.message_id)store.set(key,String(sent.message_id));
  return sent;
 };
}
