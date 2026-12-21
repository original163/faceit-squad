import test from 'node:test';
import assert from 'node:assert/strict';
import {career,describe} from '../tgcloud/lib/career.js';
import {normalize} from '../tgcloud/lib/player.js';
import {draw} from '../cards.js';
import {menu} from '../tgcloud/lib/menu.js';
const lifetime={Matches:'1050','Total Rounds with extended stats':'12000','Total Entry Count':'3600','Total Entry Wins':'1800',
 'Total Sniper Kills':'1100','Total Enemies Flashed':'5000','Total 1v1 Count':'20','Total 1v1 Wins':'20','Total Flash Count':'10','Total Flash Successes':'0'};
const player=normalize({nickname:'Demo',games:{cs2:{faceit_elo:1920,skill_level:9}}},{lifetime});
test('lifetime role, insufficient samples, zero and missing counters',()=>{
 const c=career(lifetime),info=describe(c,'en');
 assert.equal(info.style,'Opener');
 assert.equal(info.main,'First blood');
 assert.equal(info.earned,3);
 assert.deepEqual(info.metrics.map(x=>x.text),['30.0%','50.0%','100.0%','—','0.0%']);
 assert.equal(describe({...c,rounds:499},'en').style,'Limited data');
 assert.equal(describe({...c,sniper:3600},'en').style,'Sniper');
 assert.equal(describe(career({}),'ru').main,'Пока нет');
});
test('career pages in both languages and chats keep lifetime scope and exclude private goal',async()=>{
 for(const lang of ['ru','en'])for(const group of [false,true]){
  const store=new Map([['player:7','Demo'],['goal:7','{"nick":"Demo","elo":2000}'],['prefs:7','{"short":true,"limit":10}']]);
  const from={id:7,language_code:lang},message={chat:{id:group?-1:7,type:group?'group':'private'},message_id:4};
  for(const action of ['mine','details:Demo','badges:Demo']){
   const {body,visual}=await menu({callback_query:{data:'d:7:'+action,from,message}},{
    store,load:async()=>player,games:async()=>[{win:1,kd:1,adr:70,hs:44}],
    api:async(method,body,visual)=>({message_id:4,body,visual})
   });
   if(group){assert.equal(visual,undefined);assert.equal(body.show_alert,true);continue}
   const p=visual.players[0];
   if(lang==='en')assert.doesNotMatch(JSON.stringify(body),/[а-яё]/i);
   if(action==='mine'){
    assert.match(JSON.stringify(body),/details:Demo/);
    assert.match(JSON.stringify(body),/badges:Demo/);
    assert.equal(p.career.matches,1050);
    if(!group)assert.equal(p.matches,1);
   }else{
    assert.equal(p.matches,1050);
    assert.equal(p.goal,undefined);
    assert.equal(p.screen,action.split(':')[0]);
    if(!group)assert.equal((await draw([p],lang==='en',lang)).readUInt32BE(20),lang==='en'?1920:1051);
   }
  }
 }
});
