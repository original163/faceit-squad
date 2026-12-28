import test from 'node:test';
import assert from 'node:assert/strict';
import {menu,groupMenuRequest} from '../../tgcloud/lib/original/menu.js';

const chat={id:-1,type:'supergroup'};
function setup(){
 const store=new Map(),calls=[];
 const deps={store,load:async nick=>({nick,elo:nick==='alice'?1800:1900}),
  api:async(method,data,visual)=>{
   if(data.chat_id===1)assert.equal(visual?.home,true);else assert.equal(visual,undefined);
   calls.push({method,...data});
   return {message_id:data.message_id||100};
  }};
 async function act(text,id=1,extra={},language_code='ru'){
  const from={id,language_code},message={from,chat,message_id:100,text,...extra};
  const update=text.startsWith('d:')?{callback_query:{data:text,from,message,id:'cb'}}:{message};
  const start=calls.length;
  await menu(update,deps);
  return calls.slice(start).findLast(c=>c.method!=='deleteMessage');
 }
 return {store,calls,act,deps};
}
const markup=(...actions)=>({reply_markup:{inline_keyboard:[actions.map(a=>({callback_data:'d:0:'+a}))]}});
test('20 users share one menu, no public lookup, nick prompt or personal photo',async()=>{
 const {act,calls,deps,store}=setup();
 deps.load=()=>assert.fail();
 for(let id=1;id<=20;id++){
  const out=await act('/menu',id);
  assert.ok(out.reply_markup.inline_keyboard.flat().some(b=>b.url?.endsWith('go_profile')));
  for(const cmd of ['/me alice','/stats','/vs alice bob','/reset','alice'])assert.equal(await act(cmd,id),undefined);
  assert.equal((await act('d:'+id+':mine',id)).show_alert,true);
 }
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
 assert.deepEqual([...store.keys()],['shared:-1']);
});
test('anonymous post and forum anchors, automatic forwards ignored, RU and EN',async()=>{
 for(const forum of [false,true]){
  const {act}=setup();
  const extra={sender_chat:{id:-11},from:undefined,...(forum?{is_topic_message:true,message_thread_id:7}:{reply_to_message:{message_id:4,is_automatic_forward:true}})};
  assert.equal(await act('/menu',1,{...extra,is_automatic_forward:true}),undefined);
  const out=await act('/menu@FaceitOriginalBot',1,extra);
  assert.equal(out.reply_parameters?.message_id,forum?undefined:4);
  assert.equal(out.message_thread_id,forum?7:undefined);
  assert.equal(await act('/me',1,extra),undefined);
 }
 for(const text of ['menu','Меню','/MENU@faceitoriginalbot']){
  assert.ok(groupMenuRequest({chat,text}));
  assert.doesNotMatch(JSON.stringify(await setup().act(text,1,{},'en')),/[а-яё]/i);
 }
});
test('old shared photo upgraded in place, weekly post untouched, stale cards inert',async()=>{
 const {act,calls}=setup();
 const old={photo:[{}],...markup('mine','top')};
 const out=await act('d:0:mine',1,old);
 assert.equal(out.method,'editMessageCaption');
 assert.ok(out.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='d:0:gmaps'));
 const result=await act('d:0:top',2,{message_id:110,...markup('top')});
 assert.equal(result.message_id,100);
 assert.match(result.caption,/Список пока пуст/);
 assert.equal((await act('d:0:join',2,{message_id:111})).show_alert,true);
 assert.ok(!calls.some(c=>c.method==='sendMessage'));
});
test('opt-in by caller, missing nickname, duplicates, ranking, partial failures and exit',async()=>{
 const {store,act,deps}=setup();
 await act('/menu');
 assert.equal((await act('d:0:join')).show_alert,true);
 store.set('player:1','alice');store.set('player:2','bob');store.set('player:3','ALICE');
 assert.doesNotMatch((await act('d:0:top')).text,/alice/);
 await act('d:0:join');
 assert.match((await act('d:0:join',2)).text,/bob.*alice/s);
 assert.equal((await act('d:0:join',3)).show_alert,true);
 deps.load=async nick=>{if(nick==='bob')throw Error();return {nick,elo:1800}};
 assert.match((await act('d:0:top')).text,/alice.*недоступна/s);
 assert.doesNotMatch((await act('d:0:leave')).text,/alice/);
 assert.deepEqual(JSON.parse(store.get('team:-1')),{'2':'bob'});
});
test('unchanged or transient error never duplicates the menu, deleted menu is recoverable',async()=>{
 const {act,deps,calls}=setup();
 await act('/menu');
 const api=deps.api;
 let error={unchanged:true};
 deps.api=(method,...args)=>{if(method==='editMessageText')throw error;return api(method,...args)};
 await act('/menu');
 error={code:429};
 await assert.rejects(act('/menu'));
 assert.equal(calls.filter(c=>c.method==='deleteMessage').length,2);
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
 error={code:400,missingMessage:true};
 assert.equal((await act('/menu')).method,'sendMessage');
});
test('admin controls edit the menu, a non-admin only sees an alert',async()=>{
 const {act,calls,deps}=setup();
 await act('/menu');
 const api=deps.api;
 deps.api=(method,...args)=>method==='getChatAdministrators'?[{user:{id:1},status:'creator'}]:api(method,...args);
 assert.equal((await act('d:0:weekly',2)).show_alert,true);
 assert.equal((await act('d:0:weekly')).method,'editMessageText');
 assert.equal((await act('d:0:weekon')).message_id,100);
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
});
test('recap can open a missing menu once without changing the recap',async()=>{
 const {act,calls}=setup();
 const extra={message_id:7,...markup('top')};
 assert.equal((await act('d:0:top',1,extra)).method,'sendMessage');
 assert.equal((await act('d:0:top',2,extra)).message_id,100);
 assert.ok(!calls.some(c=>c.message_id===7));
});
test('only successful standalone group commands are removed, never the post or menu',async()=>{
 const {act,calls}=setup();
 await act('/menu@FaceitOriginalBot',1,{message_id:21,reply_to_message:{message_id:4,is_automatic_forward:true}});
 assert.equal(calls[0].reply_parameters.message_id,4);
 await act('/MENU',2,{message_id:22},'en');
 await act('меню',1,{message_id:23});
 await act('/menu',1,{message_id:24,forward_origin:{}});
 await act('/menu@OtherBot',1,{message_id:25});
 await act('/menu text',1,{message_id:26});
 await act('d:0:top');
 await act('/menu',1,{message_id:27,chat:{type:'private',id:1}});
 await act('/help@FaceitOriginalBot',1,{message_id:28});
 await act('/start squad',1,{message_id:29});
 await act('/help',1,{message_id:30,forward_origin:{}});
 assert.deepEqual(calls.filter(c=>c.method==='deleteMessage'),[21,22,28,29].map(message_id=>({method:'deleteMessage',chat_id:-1,message_id})));
});
test('missing delete rights leave shared menu functional',async()=>{
 const {act,deps,calls}=setup();
 const api=deps.api;
 let denied=0;
 deps.api=async(method,...args)=>{
  if(method==='deleteMessage'){denied++;throw {code:403}}
  return api(method,...args);
 };
 assert.equal((await act('/menu',1,{message_id:10})).method,'sendMessage');
 assert.equal((await act('/menu',2,{message_id:11})).method,'editMessageText');
 assert.equal(denied,2);
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,1);
});
