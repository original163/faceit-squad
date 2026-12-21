import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rank,avatar,flag} from '../identity.js';
import {imageSize} from 'image-size';
import {illustrated,exportCard} from '../photos.js';
import {draw} from '../cards.js';
test('level boundaries and missing stats',()=>{
 for(const [i,start] of [100,501,751,901,1051,1201,1351,1531,1751,2001].entries()){
  if(i)assert.equal(rank({level:i,elo:start-1}).remaining,1);
  assert.equal(rank({level:i+1,elo:start}).fraction,i===9?1:0);
 }
 assert.equal(rank({level:8,elo:1676}).remaining,75);
 assert.equal(rank({level:10,elo:2600}).max,true);
 assert.equal(rank({level:8,elo:null}).remaining,undefined);
 assert.equal(rank({level:8,elo:1900}).remaining,undefined);
});
test('flag and avatar restrictions',async()=>{
 assert.ok(flag('ru',1,1));assert.equal(flag('../',1,1),'');
 let requests=0;
 for(const u of ['http://distribution.faceit-cdn.net/','https://other.invalid/','https://distribution.faceit-cdn.net.evil.example','data:text/plain,x']){
  assert.equal(await avatar(u,async()=>{requests++}),null)
 }
 assert.equal(requests,0);
 const src='https://distribution.faceit-cdn.net/test';
 assert.equal(await avatar(src,async()=>new Response('wrong',{headers:{'content-type':'image/jpeg'}})),null);
 const pic=await draw([]);
 const img=await avatar(src,async(u,opts)=>{
  assert.equal(opts.headers,undefined);assert.equal(opts.redirect,'error');
  return new Response(pic,{headers:{'content-type':'image/png'}});
 });
 assert.equal(img.width,900);
});
test('share replaces PNG, legacy export and group story links stay private',async()=>{
 const log=[];
 const api=async(method,args)=>{log.push([method,args]);return {photo:[{file_id:'cached'}]}};
 const p={nick:'test-player',elo:2600,level:10,recent:[],country:'rs'};
 const data={chat_id:12,text:'ok',reply_markup:{inline_keyboard:[]}};
 await illustrated(api,'sendMessage',data,{chat:{type:'private'}},{players:[p]});
 const buttons=JSON.parse(log.at(-1)[1].get('reply_markup')).inline_keyboard.at(-1);
 assert.match(buttons[0].switch_inline_query,/^card /);
 const legacy=buttons[1].callback_data.replace('story_','png_');
 await exportCard({callback_query:{data:legacy,message:{chat:{type:'private',id:12}}}},api);
 assert.equal(log.at(-1)[0],'sendDocument');
 const img=log.at(-1)[1].get('document');
 assert.equal(imageSize(new Uint8Array(await img.arrayBuffer())).height,1051);
 await illustrated(api,'sendMessage',data,{chat:{type:'supergroup'}},{players:[p,{...p,nick:'player2'}]});
 const url=JSON.parse(log.at(-1)[1].get('reply_markup')).inline_keyboard.at(-1)[1].url;
 const text='/start '+new URL(url).searchParams.get('start');
 assert.equal(await exportCard({message:{chat:{type:'group'},text}},api),false);
 await exportCard({message:{chat:{type:'private',id:44},text}},api);
 assert.equal(log.at(-1)[0],'sendDocument');
 const size=imageSize(new Uint8Array(await log.at(-1)[1].get('document').arrayBuffer()));
 assert.equal(size.width,1080);assert.equal(size.height,1920);
});
