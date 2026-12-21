import test from 'node:test';
import assert from 'node:assert/strict';
import {mapRows} from '../tgcloud/lib/maps.js';
import {menu} from '../tgcloud/lib/menu.js';
import {draw} from '../cards.js';
import {illustrated,sharedCard} from '../photos.js';
import {normalize} from '../tgcloud/lib/player.js';
const segments=Array.from({length:7},(_,i)=>({label:i?'Map'+i:'Dust II',mode:'5v5',type:'Map',
 stats:{Matches:100-i,Wins:40,'Average K/D Ratio':'1.22',ADR:75,'Average Headshots %':43,'Total Entry Count':60,'Total Entry Wins':42,
 'Total 1v1 Count':0,'Total 1v1 Wins':0,'Utility Damage per Round':'0',MVPs:180,Rounds:2000,Kills:400,'Total Sniper Kills':44}}));
const player=normalize({nickname:'demo',games:{cs2:{}}},{lifetime:{},segments});
test('recent map averages, name aliases, absent values, lifetime and unknown wins',()=>{
 const rows=mapRows([{map:'de_dust2',win:1,kd:1,adr:0},{map:'Dust II',kd:2,win:0,adr:null}],player.maps);
 assert.equal(rows.length,1);
 assert.equal(rows[0].wr,'50%');assert.equal(rows[0].kd,'1.50');assert.equal(rows[0].adr,'0.0');
 assert.equal(rows[0].base.first,42);
 assert.equal(mapRows(null,[{map:'new',matches:10,wins:null}])[0].wr,'—');
 assert.equal(mapRows(null,player.maps)[0].kd,'1.22');
});
async function open(action,english=false){
 const from={id:7,language_code:english?'en':'ru'},chat={id:7,type:'private'};
 const message={chat,message_id:12,photo:[{}]};
 const games=async(_,n)=>Array.from({length:n},(_,i)=>({map:i%7?'map'+i%7:'dust2',win:i%2,kd:.5,hs:44,adr:60}));
 const result=await menu({callback_query:{data:action,from,message}},{store:new Map(),load:async()=>player,games,
 api:async(method,body,visual)=>({message_id:12,method,body,visual})});
 assert.equal(result.method,'editMessageText');
 const keyboard=result.body.reply_markup.inline_keyboard;
 for(const b of keyboard.flat())assert.ok(Buffer.byteLength(b.callback_data)<=64);
 if(english)assert.doesNotMatch(JSON.stringify(result.body),/[а-яё]/i);
 return {...result,keyboard,p:result.visual.players[0],message,from};
}
test('five periods, second page, previous/next, correct return page, RU/EN and private',async()=>{
 for(const english of [false,true]){
  const start=await open('d:7:maps:demo',english);
  for(const [i,n] of [10,20,50,100,undefined].entries()){
   const first=await open(start.keyboard[0][i].callback_data,english);
   assert.equal(first.p.period,n);
   const second=await open(first.keyboard[3][0].callback_data,english);
   assert.equal(second.p.mapView.page,1);
   const one=await open(second.keyboard[1][0].callback_data,english);
   assert.equal(one.p.mapView.selected,5);
   const next=await open(one.keyboard[0][1].callback_data,english);
   assert.equal(next.p.mapView.selected,6);
   const back=await open(next.keyboard[1][0].callback_data,english);
   assert.deepEqual(back.p,second.p);
   assert.equal((await open(next.keyboard[0][0].callback_data,english)).p.mapView.selected,5);
  }
 }
});
test('map details use lifetime counters, support Stories and share exact image without CDN',async()=>{
 const overview=await open('d:7:mapsc:demo');
 const details=await open(overview.keyboard[1][0].callback_data);
 assert.equal(details.p.mapView.extra[0][1],'70%');
 assert.equal(details.p.mapView.extra[1][1],'—');
 assert.deepEqual(details.p.mapView.extra.slice(3).map(r=>r[1]),['11.0%','9.0%']);
 assert.match(details.body.text,/Раунды с MVP/);
 for(const item of [overview,details]){
  const {body,visual,message,from}=item;
  assert.equal((await draw(visual.players,true)).readUInt32BE(20),1920);
  await illustrated(async(k,d)=>{
   assert.equal(k,'editMessageMedia');
   const [button]=JSON.parse(d.get('reply_markup')).inline_keyboard.at(-1);
   item.query=button.switch_inline_query;
   return {photo:[{file_id:item.p.mapView.selected+'-test'}]};
  },'editMessageText',body,message,visual,from);
  assert.equal(sharedCard({id:'i',query:item.query,from}).results[0].photo_file_id,item.p.mapView.selected+'-test');
 }
 assert.notEqual(overview.query,details.query);
});
