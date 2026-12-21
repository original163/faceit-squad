import test from 'node:test';
import assert from 'node:assert/strict';
import {finishedAt,lastMatch} from '../tgcloud/lib/last-match.js';
import {lookup,recent} from '../tgcloud/lib/player.js';
import {answer} from '../tgcloud/lib/inline.js';
import {menu} from '../tgcloud/lib/menu.js';
import {draw} from '../cards.js';
import {illustrated,sharePhoto} from '../photos.js';
const now=Date.parse('2026-12-14T20:01:00Z'),day=86400000;
const stamp=now-120000;
test('Samara midnight, clock, plurals and week boundary',()=>{
 assert.equal(lastMatch(stamp,'ru',now).line,'Последняя игра вчера в 23:59');
 assert.equal(lastMatch(stamp,'en',now).line,'Last match yesterday at 23:59');
 assert.equal(lastMatch(now,'ru',now).value,'Сегодня в 00:01');
 assert.equal(lastMatch(now,'en',now).value,'Today at 00:01');
 for(const [n,label] of [[2,'2 дня назад'],[4,'4 дня назад'],[5,'5 дней назад'],[7,'7 дней назад'],[8,'Более недели назад']]){
  assert.equal(lastMatch(now-n*day,'ru',now).value,label);
  assert.equal(lastMatch(now-n*day,'en',now).value,n>7?'Over a week ago':n+' days ago');
 }
 assert.equal(finishedAt(String(stamp/1000),now),stamp);
 for(const t of [now+1,0,null,'',undefined,'bad'])assert.equal(lastMatch(t,'ru',now),null);
});
test('single profile reuses CS2 form, excludes missing results, VS skips history',async()=>{
 const paths=[],cache=new Map();
 const request=async url=>{
  paths.push(url);
  return {ok:true,json:async()=>url.includes('?nickname=')?{nickname:'demo',games:{cs2:{}},player_id:'id'}:
    url.endsWith('/stats/cs2')?{lifetime:{}}:{items:[['0',1500000000],['1','1600000000000'],[null,1700000000000]].map(([Result,t])=>({stats:{Result,'Match Finished At':t}}))}};
 };
 const load=(name,profile)=>lookup(name,'test',request,cache,profile);
 await answer({query:'demo vs other',id:1},load);
 assert.equal(paths.length,4);
 const p=await load('demo',true);
 assert.equal(p.lastMatchAt,1600000000000);
 assert.equal((await recent('demo','test',request,cache))[0].finishedAt,p.lastMatchAt);
 assert.equal(paths.length,5);
 assert.equal((await load('demo',false)).lastMatchAt,undefined);
 const failure=await lookup('demo','test',url=>url.includes('/games/')?Promise.reject(Error()):request(url),new Map(),true);
 assert.equal(failure.nick,'demo');
 assert.equal(failure.lastMatchAt,undefined);
 const msg=await menu({callback_query:{data:'d:7:view:demo',id:'q',from:{id:7},message:{chat:{type:'private',id:7},message_id:4}}},
  {store:new Map(),load,api:async(_,data)=>data});
 assert.match(msg.text,/Последняя игра более недели назад/);
 const reply=await answer({query:'demo',id:1,from:{language_code:'en'}},load);
 assert.match(reply.results[0].input_message_content.message_text,/Last match over a week ago/);
});
test('new render and Telegram photo after local midnight',async t=>{
 const players=[{nick:'example',elo:1000,level:4,recent:['1','0'],lastMatchAt:stamp}];
 t.mock.method(Date,'now',()=>stamp);
 const before=await draw(players);
 const data={chat_id:1,reply_markup:{inline_keyboard:[]}};
 await illustrated(async()=>({photo:[{file_id:'cached'}]}),'sendMessage',data,{from:{language_code:'ru'},chat:{type:'private'}},{players});
 assert.equal(sharePhoto(data,players).photo_file_id,'cached');
 Date.now.mock.mockImplementation(()=>now);
 assert.equal(sharePhoto(data,players).photo_file_id,undefined);
 assert.ok(!Buffer.from(before).equals(Buffer.from(await draw(players))));
});
