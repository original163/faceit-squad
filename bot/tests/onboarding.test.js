import test from 'node:test';
import assert from 'node:assert/strict';
import {menu} from '../tgcloud/lib/menu.js';
import {illustrated} from '../photos.js';
import {classify} from '../analytics.js';

const key='player:7',draft='draft:7:0:7';
function setup(language_code='ru',photos=false){
 const store=new Map(),loads=[];
 let serial=21;
 const load=async nick=>{
  loads.push(nick);
  if(nick==='missing')return {error:'Игрок или статистика CS2 не найдены.'};
  if(nick==='offline')throw Error('offline');
  return {nick:nick.toUpperCase(),elo:1542,level:8,recent:['1','0']};
 };
 async function act(value,msg=0,type='private'){
  const from={id:7,language_code},m={from,chat:{type,id:type==='private'?7:-9},message_id:msg||++serial};
  const cb=value.startsWith('d:');
  if(cb&&photos)m.photo=[{}];
  const update=cb?{callback_query:{id:'query',from,message:m,data:value}}:{message:{...m,text:value}};
  let reply;
  const api=async(method,body,visual)=>{
   if(method==='answerCallbackQuery'||method==='deleteMessage')return;
   const field=k=>body instanceof FormData?body.get(k):body[k];
   const rows=field('reply_markup');
   const message_id=Number(field('message_id'))||++serial;
   reply={method,body,visual,msg:message_id,buttons:(typeof rows==='string'?JSON.parse(rows):rows)?.inline_keyboard.flat(),text:field('text')||field('caption')};
   return {message_id,photo:[{file_id:'fixture'}]};
  };
  await menu(update,{store,load,games:async()=>[{map:'mirage',win:1}],api:photos?(method,body,v)=>illustrated(api,method,body,m,v,from):api});
  return reply;
 }
 return {store,act,loads};
}
test('first private start asks only for nickname, canonical name saved only on confirmation',async()=>{
 const {store,act}=setup();
 const hello=await act('/start');
 assert.match(hello.text,/Введи свой ник FACEIT/);
 assert.equal(hello.buttons.length,1);
 const card=await act('demo');
 assert.equal(card.visual.players[0].nick,'DEMO');
 assert.equal(card.buttons.length,2);
 assert.equal(store.has(key),false);
 const profile=await act(card.buttons[0].callback_data,card.msg);
 assert.equal(store.get(key),'DEMO');
 assert.ok(profile.buttons.some(b=>b.callback_data==='d:7:maps:DEMO'));
 assert.ok((await act('/start')).buttons.length>2);
});
test('ad links preserve attribution, skip and cancellation do not bind',async()=>{
 const {act,store}=setup('en');
 for(const src of ['ad4','card','story']){
  const text='/start '+src;
  const hello=await act(text);
  assert.match(hello.text,/Enter your FACEIT nickname/);
  assert.deepEqual(classify({message:{text}},hello.body),['start',src]);
  assert.equal(hello.buttons[0].text,'Skip');
  assert.ok((await act(hello.buttons[0].callback_data,hello.msg)).buttons.length>2);
 }
 await act('/start@FaceitOriginalBot');
 assert.ok((await act('Cancel')).buttons.length>2);
 assert.equal(store.has(key),false);
});
test('lookup failure, format error and retry from a new message',async()=>{
 const {act,loads,store}=setup('en');
 await act('/start');
 assert.match((await act('bad nick')).text,/without a link/);
 assert.equal(loads.length,0);
 assert.match((await act('missing')).text,/not found/);
 assert.match((await act('offline')).text,/Try again/);
 const first=await act('demo');
 assert.match((await act(first.buttons[1].callback_data,first.msg)).text,/Enter your FACEIT nickname/);
 const second=await act('other');
 assert.match(second.text,/OTHER/);
 assert.equal(store.has(key),false);
});
test('stale preview, wrong message, expired and previously saved profiles cannot be rebound',async()=>{
 const {store,act}=setup();
 await act('/start');const a=await act('first'),b=await act('second');
 await act(a.buttons[0].callback_data,a.msg);
 assert.equal(store.has(key),false);
 assert.equal(JSON.parse(store.get(draft)).candidate,'SECOND');
 await act('d:7:accept',b.msg,'supergroup');
 assert.equal(store.has(key),false);
 store.set(draft,JSON.stringify({...JSON.parse(store.get(draft)),until:1}));
 await act('d:7:accept',b.msg);
 assert.equal(store.has(key),false);
 await act('/start');const c=await act('demo');
 store.set(key,'existing');
 await act('d:7:accept',c.msg);
 assert.equal(store.get(key),'existing');
});
test('group start and explicit settings and menu routes stay intact',async()=>{
 const {act}=setup();
 assert.equal((await act('/start squad',0,'supergroup')).buttons[0].url,'https://t.me/FaceitOriginalBot?start=go_profile');
 assert.match((await act('/start settings')).text,/Настройки/);
 for(const cmd of ['/menu','/start menu','/help'])assert.ok((await act(cmd)).buttons.length>2);
});
test('photo preview has two choices only and is edited into full profile',async()=>{
 const {act,store}=setup('en',true);
 await act('/start');
 const preview=await act('preview');
 assert.equal(preview.method,'sendPhoto');
 assert.match(preview.text,/Is this your profile/);
 assert.match(preview.buttons[0].callback_data,/^d:7:accept:[a-f0-9]{12}$/);
 const result=await act(preview.buttons[0].callback_data,preview.msg);
 assert.equal(store.get(key),'PREVIEW');
 assert.equal(result.method,'editMessageMedia');
 assert.ok(result.buttons.some(b=>b.switch_inline_query));
});
test('a maps link survives invalid input, rename and confirmation in both languages',async()=>{
 for(const lang of ['ru','en']){
  const {act,store}=setup(lang);
  await act('/start go_maps');
  await act('not valid');
  const first=await act('one');
  await act(first.buttons[1].callback_data,first.msg);
  const second=await act('two');
  const result=await act(second.buttons[0].callback_data,second.msg);
  assert.equal(store.get(key),'TWO');
  assert.ok(result.visual.players[0].mapView);
 }
});
test('group routes count as chats, unknown routes preserve default attribution',()=>{
 const source=text=>classify({message:{text}},{}).at(-1);
 assert.equal(source('/start go_maps'),'cs2');
 assert.equal(source('/start go_unknown'),'direct');
 assert.equal(source('/start ks_post'),'direct');
});
