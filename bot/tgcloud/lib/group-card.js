// The polling worker serializes updates per chat. Keep one slot across forum topics.
export async function groupCard({api,store,chat,id,topic,thread,anchor,previous,replyTo},data,visual){
 const key='card:'+chat+':'+id;
 const old=JSON.parse(await store.get(key)||'null')??previous;
 const prompt=!!data.reply_markup?.force_reply;
 // Keep personal navigation and ForceReply answers under the original post.
 if(old&&old.topic===topic&&(old.msg===anchor||(previous&&(!thread||old.msg===previous.msg))||old.msg===replyTo))thread=old.thread;
 else thread=thread||anchor;
 const reply=thread?{reply_parameters:{message_id:thread,allow_sending_without_reply:true}}:{};
 let result;
 if(old&&!old.prompt&&!prompt&&old.topic===topic&&old.thread===thread&&!data.reply_parameters){
  const target={...reply,photo:old.photo,is_topic_message:!!topic,message_thread_id:topic};
  try{
   result=await api('editMessageText',{...data,message_id:old.msg},visual,target);
  }catch(e){
   if(e.unchanged||/message is not modified/i.test(e.description||''))return;
   if(e.code!==400)throw e;
  }
 }
 if(!result)result=await api('sendMessage',{...data,...reply,message_thread_id:topic},visual);
 if(!result?.message_id)return result;
 const msg=result.message_id;
 await store.set(key,JSON.stringify({msg,topic,thread,photo:!!result.photo,prompt}));
 if(old&&old.msg!==msg){
  // ForceReply, topic switches and media fallback require a replacement.
  try{await api('deleteMessage',{chat_id:chat,message_id:old.msg})}
  catch{
   if(!old.prompt)await api('editMessageReplyMarkup',{chat_id:chat,message_id:old.msg,reply_markup:{inline_keyboard:[]}}).catch(()=>{});
  }
  if(old.prompt&&old.topic!==topic)await store.set('draft:'+chat+':'+(old.topic||0)+':'+id,'');
 }
 return result;
}
