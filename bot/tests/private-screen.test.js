import test from 'node:test';
import assert from 'node:assert/strict';
import {privateScreen,protectedReplies} from '../private-screen.js';
import {menu} from '../tgcloud/lib/menu.js';
import {eraseUser} from '../privacy.js';
import {sharedCard} from '../photos.js';
function setup(language_code){
 const from={id:71,language_code},chat={id:71,type:'private'};
 const store=new Map(),calls=[];
 const api=async(method,body)=>{
  if(method==='answerCallbackQuery')return true;
  const get=k=>body instanceof FormData?JSON.parse(body.get(k)):body[k];
  const msg=get('message_id')||100+calls.length;
  const photo=['editMessageMedia','sendPhoto'].includes(method);
  calls.push({method,msg,rows:get('reply_markup')?.inline_keyboard.flat()});
  return {message_id:msg,photo:photo?[{file_id:'test-'+calls.length}]:undefined};
 };
 const act=async text=>{
  const message={from,chat,text,message_id:94};
  const u=text.startsWith('d:')?{callback_query:{data:text,id:'q',from,message:{...message,message_id:100,photo:[{}]}}}:{message};
  await menu(u,{store,load:async nick=>({nick,elo:1800,level:9,recent:[]}),api:privateScreen(u,store,api)});
  return calls.at(-1);
 };
 return {act,calls,store,api,from,chat};
}
test('one private message from start through nickname, profile, prompt, VS, deep links and repeated menu',async()=>{
 for(const lang of ['ru','en']){
  const {act,calls,store}=setup(lang);
  await act('/start');
  const first=await act('first');
  const second=await act('second');
  await act(first.rows[0].callback_data);
  assert.equal(store.has('player:71'),false);
  const profile=await act(second.rows[0].callback_data);
  assert.equal(store.get('player:71'),'second');
  assert.match(profile.rows.find(x=>x.switch_inline_query).text,lang==='ru'?/Поделиться/:/Share/);
  await act('/menu');
  await act('d:71:find');
  await act('abc');
  await act('/start settings');
  await act('/stats test');
  const vs=await act('/vs test other');
  const query=vs.rows.find(x=>x.switch_inline_query).switch_inline_query;
  assert.equal(sharedCard({id:'q',query,from:{language_code:lang}}).results.length,1);
  assert.equal(calls.filter(x=>x.method.startsWith('send')).length,1);
  assert.ok(calls.every(x=>x.msg===100));
  assert.equal(calls.at(-1).method,'editMessageMedia');
 }
});
test('recover only missing or uneditable screens, keep groups and protected data separate',async()=>{
 const {store,from,chat,api,calls}=setup('ru'),update={message:{from,chat}};
 const body={chat_id:71,text:'test',reply_markup:{inline_keyboard:[]}};
 await privateScreen(update,store,api)('sendMessage',body);
 for(const e of [{unchanged:true},{code:429},{code:400},{missingMessage:true}]){
  const run=privateScreen(update,store,async(method,data)=>{
   if(method.startsWith('edit'))throw e;
   return api(method,data);
  });
  if(e.code)await assert.rejects(run('sendMessage',body));
  else await run('sendMessage',body);
 }
 assert.equal(calls.length,2);
 const reply=protectedReplies(update,store,api);
 for(let i=0;i<2;i++)await reply('sendMessage',{...body,protect_content:true});
 assert.equal(calls.at(-1).method,'editMessageText');
 assert.notEqual(calls.at(-1).msg,JSON.parse(store.get('screen:71')).msg);
 const group={message:{from,chat:{type:'supergroup',id:-1}}};
 await privateScreen(group,store,api)('sendMessage',{...body,chat_id:-1});
 assert.equal(calls.at(-1).method,'sendMessage');
 eraseUser(71,store,{erase(){}});
 assert.ok(!store.get('screen:71')&&!store.get('protected:71'));
});
test('opening analytics posts a fresh protected chart, tabs follow the tapped message',async t=>{
 const {ownerReport}=await import('../owner-report.js');
 const {analytics}=await import('../analytics.js');
 const metrics=analytics(':memory:');t.after(()=>metrics.close());
 const store=new Map([['report-access','{"owner":"71"}'],['screen:71','{"msg":101}'],['report-screen:71','301'],['report-detail:71','302']]);
 const calls=[];
 const api=async(method,body)=>{
  if(method==='answerCallbackQuery')return;
  calls.push({method,body});
  return {message_id:501,photo:[{}]};
 };
 const act=(action,id,photo=true,lang='ru')=>ownerReport({callback_query:{data:'report:'+action,from:{id:71,language_code:lang},message:{chat:{type:'private',id:71},message_id:id,photo:photo?[{}]:undefined,has_protected_content:id!==101}}},{store,metrics,api});
 await act('open',101);
 assert.equal(calls.at(-1).method,'sendPhoto');
 assert.equal(calls.at(-1).body.get('protect_content'),'true');
 for(const lang of ['ru','en']){
  for(const tab of ['errors','route','reply:1','names:1:0','journal:0','overview','system']){
   await act(tab,501,true,lang);
   const {method,body}=calls.at(-1);
   assert.equal(method,'editMessageMedia');
   assert.equal(body.get('message_id'),'501');
   const {caption}=JSON.parse(body.get('media'));
   if(!['overview','system'].includes(tab))assert.ok(caption&&caption.length<=1024);
   else assert.equal(caption,undefined);
  }
 }
 await act('errors',502,false);
 assert.equal(calls.at(-1).body.message_id,502);
 assert.equal(JSON.parse(store.get('screen:71')).msg,101);
});
