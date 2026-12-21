import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {serveStories,storyLink,referral} from '../stories.js';
import {sharePhoto} from '../photos.js';
import {classify} from '../analytics.js';
test('story opt-in, random media address, no other files',async t=>{
 assert.equal(storyLink(Buffer.from('test')),undefined);
 const server=serveStories('https://stories.example.org',0);
 await once(server,'listening');
 t.after(()=>server.close());
 const link=storyLink(Buffer.from('example'));
 const root='http://127.0.0.1:'+server.address().port;
 const path=new URL(link).pathname;
 const res=await fetch(root+path);
 const html=await res.text();
 assert.match(html,/shareToStory/);assert.ok(html.includes(referral));
 assert.equal((await fetch(root+'/.env')).status,404);
 assert.equal((await fetch(root+'/story/'+'0'.repeat(48))).status,404);
 assert.equal(await (await fetch(root+path+'.png')).text(),'example');
 assert.equal((await fetch(root+path,{method:'POST'})).status,404);
});
test('uncached inline results can export, story sources tracked',()=>{
 const answer=sharePhoto({type:'article',id:'profile'},[{nick:'test'}]);
 const link=answer.reply_markup.inline_keyboard.at(-1)[1];
 assert.match(link.url,/start=story_[a-f0-9]{24}/);
 assert.deepEqual(classify({message:{text:'/start story'}},{}),['start','story']);
});
import {illustrated} from '../photos.js';
import vm from 'node:vm';
test('private cards launch editor and group cards use private link',async t=>{
 const server=serveStories('https://stories.example.org',0);
 await once(server,'listening');
 t.after(()=>server.close());
 const root='http://127.0.0.1:'+server.address().port;
 const p={nick:'test',elo:1000,level:4,recent:['1','0']};
 for(const players of [[],[p],[p,{...p,nick:'rival'}]]){
  async function button(type){
   const form=await illustrated(async(_,data)=>data,'sendMessage',{chat_id:12,text:'card'},{chat:{type}},{players});
   return JSON.parse(form.get('reply_markup')).inline_keyboard.at(-1).at(-1);
  }
  assert.match((await button('group')).url,/start=story_/);
  const url=(await button('private')).web_app.url;
  const path=new URL(url).pathname;
  const html=await (await fetch(root+path)).text();
  const png=Buffer.from(await (await fetch(root+path+'.png')).arrayBuffer());
  assert.equal(png.readUInt32BE(16),1080);
  assert.equal(png.readUInt32BE(20),1920);
  for(const premium of [true,false]){
   let result;
   const WebApp={ready(){},expand(){},initData:'test',isVersionAtLeast:()=>true,initDataUnsafe:{user:{is_premium:premium}},shareToStory:(src,options)=>{result={src,options}}};
   vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{window:{Telegram:{WebApp}},document:{querySelector:()=>({complete:true,naturalWidth:1080,src:url+'.png'})}});
   assert.equal(result.src,url+'.png');
   if(premium)assert.equal(result.options.widget_link.url,referral);
   else assert.equal(result.options.text,'@FaceitOriginalBot');
  }
 }
});
