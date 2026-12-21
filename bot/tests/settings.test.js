import test from 'node:test';
import assert from 'node:assert/strict';
import {menu} from '../tgcloud/lib/menu.js';
import {lastMatch} from '../tgcloud/lib/last-match.js';
import {prefs,progress} from '../tgcloud/lib/settings.js';
import {publishWeekly} from '../tgcloud/lib/weekly.js';
import {recent} from '../tgcloud/lib/player.js';
import {draw} from '../cards.js';
const p={nick:'test',elo:1676,level:8,wr:48,kd:1.10,adr:75.94,hs:42,matches:3440,wins:1650,recent:['0','1','0','0','1']};
function setup(){
 const store=new Map([['player:7','test'],['player:8','test'],['shared:-30','{"msg":4}'],['team:-30','{"7":"test"}']]);
 async function act(action,{language_code='ru',id=7,group=false,text}={}){
  const from={id,language_code},message={from,chat:{type:group?'supergroup':'private',id:group?-30:id},message_id:4,text};
  const update=text?{message}:{callback_query:{data:'d:'+(group?0:id)+':'+action,from,message,id:'cb'}};
  let result;
  await menu(update,{store,load:async nick=>({...p,nick}),games:async(name,n)=>Array.from({length:n},(_,i)=>({win:i%2,kd:1,adr:70,hs:51,kills:22,deaths:15,assists:5,map:'Dust2'})),
    api:async(k,d,v)=>{
     if(k==='getChatAdministrators')return [{user:{id:7},status:'administrator'}];
     if(k!=='answerCallbackQuery'||d.show_alert)result={...d,visual:v};
     return {message_id:d.message_id??10};
    }});
  assert.ok(result,action);
  for(const b of result.reply_markup?.inline_keyboard?.flat()??[])if(b.callback_data)assert.ok(Buffer.byteLength(b.callback_data)<=64);
  return result;
 }
 return {store,act};
}
test('all private settings pages, prompts, location picker and admin pages respect Telegram locale',async()=>{
 const {act}=setup();
 for(const action of ['settings','account','appearance','toggle:noFlag','theme:neon','period','window:100','window:profile','goal','target:2000','custom','favorites','addfav','addfav:rival','compare','mine','view:rival','zones',...Array.from({length:9},(_,i)=>'zones:'+i),'zone:Asia-Tokyo','weekly','weekzones','weekon','weekoff']){
  const out=await act(action,{language_code:'en-US',group:action.startsWith('week')});
  assert.doesNotMatch(JSON.stringify(out),/[а-яё]/i,action);
 }
 assert.match((await act('settings')).text,/Настройки/);
 assert.match((await act('',{text:'/start settings'})).text,/Настройки/);
});
test('goals private to owner, cleared on nickname change, custom validation and celebration',async()=>{
 const {act,store}=setup();
 assert.match((await act('target:2000')).text,/324 Elo/);
 assert.equal((await act('mine')).visual.players[0].goal,2000);
 assert.equal((await act('mine',{id:8})).visual.players[0].goal,undefined);
 assert.equal((await act('mine',{group:true})).visual,undefined);
 await act('custom');
 assert.ok((await act('',{text:'-4'})).reply_markup.inline_keyboard.flat().some(b=>b.callback_data.endsWith(':home')));
 await act('',{text:'1650'});
 assert.equal(progress((await act('mine')).visual.players[0],'ru').left,0);
 await act('save');await act('',{text:'other'});
 assert.ok(!store.get('goal:7'));
});
test('favorites are private, deduplicated and offer quick VS',async()=>{
 const {act,store}=setup();
 await act('addfav:Other');await act('addfav:other');
 assert.deepEqual((await prefs(store,7)).favorites,['Other']);
 assert.match(JSON.stringify(await act('compare')),/rival:Other/);
 assert.doesNotMatch(JSON.stringify(await act('compare',{group:true})),/rival:Other/);
 await act('removefav:Other');
 assert.deepEqual((await prefs(store,7)).favorites,[]);
});
test('last match uses city time, seasonal time and fractional offsets',async()=>{
 const {act,store}=setup();
 await act('zone:Europe-London');
 const zone=(await prefs(store,7)).zone;
 const t=Date.parse('2026-07-07T20:25Z'),now=t+3600000;
 assert.equal(lastMatch(t,'en',now,zone).value,'Today at 21:25');
 assert.equal(lastMatch(t,'ru',now,'Europe/Moscow').value,'Вчера в 23:25');
 await act('zone:utc345');
 assert.equal(lastMatch(t,'en',now,(await prefs(store,7)).zone).value,'Today at 02:10');
 assert.equal((await prefs(store,8)).zone,'Europe/Samara');
});
test('100 game pages and correct period scope',async()=>{
 const {act}=setup();
 await act('window:100');
 assert.match((await act('form19:test')).text,/96–100/);
 assert.match((await act('maps:test')).text,/Игр: 100/);
 assert.equal((await act('mine')).visual.players[0].matches,3440);
 await act('window:profile');
 const card=(await act('mine')).visual.players[0];
 assert.equal(card.period,100);assert.equal(card.hs,51);assert.equal(card.wr,50);
 assert.equal((await act('rival:other')).visual.players[0].matches,3440);
 const cache=new Map();
 for(const n of [10,100]){
  const list=await recent('test','fake',async url=>{
   assert.ok(url.endsWith('limit='+n));
   return {ok:true,json:async()=>({items:Array.from({length:n},()=>({stats:{Result:'1'}}))})};
  },cache,'id',n);
  assert.equal(list.length,n);
 }
});
test('weekly opt-in is admin-only, time zone aware, idempotent and uses roster',async()=>{
 const {act,store}=setup(),group={group:true};
 const sent=[];
 const ctx={store,load:async nick=>({...p,nick}),api:async(k,d)=>sent.push(d)};
 const now=Date.parse('2026-12-20T17:01Z');
 await act('weekon',{...group,id:8});
 assert.ok(!store.has('weekly:-30'));
 await act('weekzone:Europe-Moscow',group);
 await publishWeekly(-30,ctx,now);
 await act('weekon',group);
 await publishWeekly(-30,ctx,now-3600000);
 assert.equal(sent.length,0);
 await publishWeekly(-30,ctx,now);await publishWeekly(-30,ctx,now);
 assert.equal(sent.length,1);
 ctx.load=async nick=>({nick,elo:1800});
 await publishWeekly(-30,ctx,now+7*86400000);
 assert.match(sent[1].text,/\+124/);
 await act('weekoff',group);
 await publishWeekly(-30,ctx,now+14*86400000);
 assert.equal(sent.length,2);
});
test('settings never mutate public profile, custom card also renders a story',async()=>{
 const {act}=setup();
 await act('theme:neon');await act('target:2000');await act('toggle:noFlag');
 const v=(await act('mine')).visual.players;
 assert.equal(v[0].theme,'neon');assert.equal(v[0].country,'');
 assert.ok(!Buffer.from(await draw(v)).equals(Buffer.from(await draw([p]))));
 assert.equal((await draw([{...v[0],goal:1500}],true,'en')).readUInt32BE(20),1920);
});
