import test from 'node:test';
import assert from 'node:assert/strict';
import {menu} from '../tgcloud/lib/menu.js';
import {illustrated,sharedCard} from '../photos.js';

const games=async(_,n)=>Array.from({length:n},(_,i)=>({win:i%2,map:'Dust II',kd:i/20}));
const load=async nick=>({nick,elo:1800,level:9,recent:[]});
async function open(action,english,goal=false){
 const from={id:7,language_code:english?'en':'ru'};
 const chat={id:7,type:'private'};
 const message={chat,message_id:12,photo:[{}]};
 const store=new Map([['player:7','test']]);
 if(goal)store.set('goal:7',JSON.stringify({nick:'test',elo:2000}));
 let keyboard,caption;
 const api=async(method,body)=>{
  if(method==='answerCallbackQuery')return true;
  const get=k=>body instanceof FormData?JSON.parse(body.get(k)):body[k];
  keyboard=get('reply_markup').inline_keyboard;
  caption=get('media').caption;
  return {message_id:12,photo:[{file_id:'photo-'+action}]};
 };
 await menu({callback_query:{data:'d:7:'+action,from,message}},{
  games,load,store,api:(k,d,v)=>illustrated(api,k,d,message,v,from)
 });
 const [share,story]=keyboard.at(-1);
 assert.equal(share.text,english?'↗  Share':'↗  Поделиться');
 assert.match(story.text,/историю|story/);
 assert.equal(keyboard.flat().filter(b=>b.switch_inline_query).length,1);
 assert.doesNotMatch(JSON.stringify(keyboard),/PNG|png_/);
 if(action==='mine')assert.equal(caption,'@FaceitOriginalBot');
 return {id:'q',query:share.switch_inline_query,from};
}
test('share exact image across pages, periods, VS and profiles, with a clean recipient keyboard',async()=>{
 for(const english of [false,true]){
  const queries=[];
  for(const action of ['mine','rival:other','formb:test','trendb:test','logb1:test','logb2:test','loga1:test']){
   queries.push([action,await open(action,english)]);
  }
  for(const [action,q] of queries){
   const response=sharedCard(q);
   assert.equal(response.results.length,1);
   const item=response.results[0];
   assert.equal(item.photo_file_id,'photo-'+action);
   assert.equal(item.caption,'@FaceitOriginalBot');
   assert.match(item.reply_markup.inline_keyboard[0][0].url,/start=card$/);
   assert.equal(sharedCard({...q,offset:'1'}).results.length,0);
  }
 }
});
test('private goals use public lookup and expired queries offer a refresh',async()=>{
 const q=await open('mine',false,true);
 assert.equal(q.query,'test');
 assert.equal(sharedCard(q),null);
 assert.equal(sharedCard({...q,query:'test vs other'}),null);
 const expired=sharedCard({...q,query:'card '+'0'.repeat(24)});
 assert.equal(expired.results.length,0);
 assert.equal(expired.button.start_parameter,'menu');
});
