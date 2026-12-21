import test from 'node:test';
import assert from 'node:assert/strict';
import {replyRequest,publishReply,groupCommands} from '../reply-cards.js';

function message(text,source='Demo',type='supergroup'){
 const chat={type,id:-123};
 return {text,chat,message_id:117,from:{id:5,language_code:'ru'},reply_to_message:{chat,message_id:104,text:source}};
}
const load=async nick=>({nick,elo:1800,level:9,recent:['1','0']});
function field(body,key){
 if(!(body instanceof FormData))return body[key];
 const v=body.get(key);
 return ['reply_markup','reply_parameters'].includes(key)?JSON.parse(v):v;
}
test('reply commands, localized descriptions, captions, no implicit or unrelated requests',()=>{
 for(const ru of [true,false]){
  const commands=groupCommands(ru);
  assert.deepEqual(commands.map(x=>x.command),['menu','profile','compare']);
  assert.match(commands[1].description,ru?/Профиль FACEIT/:/FACEIT profile/);
 }
 for(const text of ['/profile','/profile@FaceitOriginalBot','/профиль фейсит','/ПРОФИЛЬ FACEIT'])
  assert.deepEqual(replyRequest(message(text)).names,['Demo']);
 for(const text of ['/сравнить','/compare@FaceitOriginalBot','/COMPARE'])
  assert.deepEqual(replyRequest(message(text,'Demo  Two_2')).names,['Demo','Two_2']);
 const m=message('/profile');
 for(const bad of [{reply_to_message:null},{chat:{type:'private',id:-123}},{is_automatic_forward:true},{forward_origin:{}},
  {from:{is_bot:true}},{text:'/profile@anotherbot'},{text:'/profile Demo'},{text:'Demo'},{text:'/menu'},
  {reply_to_message:{...m.reply_to_message,chat:{id:-222}}}])assert.equal(replyRequest({...m,...bad}),undefined);
 const caption={...m.reply_to_message,text:undefined,caption:'demo-1',is_automatic_forward:true};
 assert.deepEqual(replyRequest({...m,reply_to_message:caption}).names,['demo-1']);
});
test('RU/EN single PNG and VS attach to original in a group, forum, discussion and channel',async()=>{
 for(const type of ['group','supergroup','channel']){
  for(const compare of [false,true]){
   const m=message(compare?'/compare':'/profile',compare?'one two':'one',type);
   if(type==='channel'){delete m.from;m.sender_chat=m.chat}
   else if(type==='supergroup'){m.is_topic_message=true;m.message_thread_id=12;m.from.language_code='en'}
   else if(compare){m.sender_chat={id:-999};delete m.from}
   const requests=[],calls=[];
   const event=await publishReply(m,replyRequest(m),{load:async(n,p)=>{requests.push([n,p]);return load(n)},api:async(k,b)=>{
    calls.push(k);
    if(k==='deleteMessage'){
     assert.deepEqual(b,{chat_id:m.chat.id,message_id:117});
     return true;
    }
    assert.equal(Number(field(b,'chat_id')),m.chat.id);
    assert.deepEqual(field(b,'reply_parameters'),{message_id:104,allow_sending_without_reply:false});
    assert.equal(Number(field(b,'message_thread_id'))||undefined,m.message_thread_id);
    assert.equal(field(b,'caption'),'@FaceitOriginalBot');
    const buttons=field(b,'reply_markup').inline_keyboard.flat();
    assert.match(buttons.find(x=>x.switch_inline_query).text,type==='supergroup'?/Share/:/Поделиться/);
    assert.equal(buttons.filter(b=>b.url?.endsWith('?start=reply')).length,1);
    assert.ok(!buttons.some(b=>b.url?.endsWith('?start=card')));
    assert.ok(!buttons.some(x=>x.callback_data||x.web_app));
    return {photo:[{file_id:'fixture'}]};
   }});
   assert.deepEqual(calls,['sendPhoto','deleteMessage']);
   assert.deepEqual(requests,compare?[['one',false],['two',false]]:[['one',true]]);
   assert.equal(event,compare?'compare':'profile');
  }
 }
});
test('invalid input, identical names and failed lookup never create a public profile',async()=>{
 const calls=[],api=async(k,b)=>calls.push({k,b});
 for(const text of ['one','one ONE','one two three','one @two','one https://example.com']){
  const m=message('/compare',text);
  await publishReply(m,replyRequest(m),{load:()=>assert.fail(),api});
 }
 assert.equal(calls.length,5);
 assert.ok(calls.every(({k,b})=>k==='sendMessage'&&b.reply_parameters.message_id===104));
 const channel=message('/profile','one two','channel');
 await publishReply(channel,replyRequest(channel),{api,load});
 assert.equal(calls.length,5);
 const m=message('/profile');
 m.from.language_code='en';
 await publishReply(m,replyRequest(m),{api,load:async()=>({error:'sensitive'})});
 assert.match(calls.at(-1).b.text,/Could not load/);
 assert.doesNotMatch(calls.at(-1).b.text,/sensitive/);
});
test('lost upload response does not trigger a duplicate, rejected photo falls back in the same thread',async()=>{
 const m=message('/compare','one two');
 for(const code of [400,429,'ECONNRESET']){
  const methods=[];
  const job=publishReply(m,replyRequest(m),{load,api:async(k,b)=>{
   methods.push(k);
   if(k==='deleteMessage')return true;
   if(k==='sendPhoto')throw Object.assign(Error(),{code});
   assert.equal(b.reply_parameters.message_id,104);
   assert.ok(b.entities.some(x=>x.type==='pre'));
  }});
  if(code===400){await job;assert.deepEqual(methods,['sendPhoto','sendMessage','deleteMessage'])}
  else {await assert.rejects(job);assert.deepEqual(methods,['sendPhoto'])}
 }
});
test('a refused deletion does not retry the card or invalidate a completed lookup',async()=>{
 const m=message('/профиль фейсит'),calls=[];
 const event=await publishReply(m,replyRequest(m),{load,api:async(k,b)=>{
  calls.push(k);
  if(k==='deleteMessage'){
   assert.equal(b.message_id,m.message_id);
   throw Object.assign(Error(),{code:403});
  }
  return {message_id:119};
 }});
 assert.equal(event,'profile');
 assert.deepEqual(calls,['sendPhoto','deleteMessage']);
});
