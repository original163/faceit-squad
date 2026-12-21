import test from 'node:test';
import assert from 'node:assert/strict';
import {locale} from '../tgcloud/lib/language.js';
import {menu} from '../tgcloud/lib/menu.js';
import {answer} from '../tgcloud/lib/inline.js';
import {respond} from '../tgcloud/lib/commands.js';
import {illustrated,sharePhoto,exportCard} from '../photos.js';
import {draw} from '../cards.js';
import {classify} from '../analytics.js';

const p={nick:'test',elo:1676,level:8,wr:48,kd:1.10,adr:75.94,hs:42,matches:3440,wins:1650,recent:['0','1','0','0','1']};
const load=async nick=>({...p,nick,elo:nick==='test'?1676:2090});
const user={id:11,language_code:'en-US',first_name:'Алексей'};
const m={from:user,chat:{type:'private',id:10},message_id:4};
test('client language is request scoped including group callbacks',async()=>{
 assert.equal(locale({language_code:'ru-RU'}),'ru');
 assert.equal(locale({language_code:'de'}),'en');
 assert.equal(locale({}),'ru');
 for(const action of ['home','guide','find','compare','settings','reset','view:test','maps:test','form:test','allmaps:test','rival:other','top']){
  let result;
  const store=new Map([['player:11','test'],['shared:10','{"msg":4}']]);
  const group=action==='top';
  const message={...m,chat:{...m.chat,type:group?'group':'private'},from:{language_code:'ru',is_bot:true}};
  await menu({callback_query:{data:(group?'d:0:':'d:11:')+action,from:user,message}},{store,load,games:async()=>[{map:'mirage',win:true,kills:20,deaths:15,assists:3}],api:async(k,d)=>{if(k!=='answerCallbackQuery')result=d;return {message_id:d.message_id??1}}});
  assert.ok(result?.text,action);
  assert.doesNotMatch(JSON.stringify(result),/[а-яё]/i,action);
  if(action.startsWith('form'))assert.equal(classify({},result)[0],'form');
 }
});
test('text comparisons keep Telegram entity offsets in English',async()=>{
 const result=await respond({...m,text:'/vs test other'},load,new Map());
 assert.match(result.text,/other leads by 414 Elo/);
 assert.equal(result.text.slice(result.entities[2].offset),'other leads by 414 Elo');
 const out=await answer({id:'i',from:user,query:'test vs other'},load,sharePhoto);
 assert.doesNotMatch(JSON.stringify(out),/[а-яё]/i);
});
test('cached photos are language-specific, exports use the current user',async()=>{
 const [en,ru,ad]=await Promise.all([draw([p],true,'en'),draw([p],true,'ru'),draw([p],true,'en',true)]);
 assert.notDeepEqual(en,ru);
 assert.notDeepEqual(en,ad);
 assert.equal(ad.readUInt32BE(20),1920);
 let keyboard;
 const send=async(method,body)=>{
  keyboard=JSON.parse(body.get('reply_markup')).inline_keyboard;
  return {photo:[{file_id:'english'}]};
 };
 await illustrated(send,'sendMessage',{chat_id:10,text:'x'},m,{players:[p]},user);
 assert.match(keyboard.at(-1)[1].text,/Share to story/);
 assert.equal(sharePhoto({id:'p'},[p],'en').photo_file_id,'english');
 assert.equal(sharePhoto({id:'p'},[p],'ru').photo_file_id,undefined);
 let file;
 await exportCard({callback_query:{from:user,data:keyboard.at(-1)[1].callback_data,message:{...m,from:{language_code:'ru'}}}},async(k,b)=>{if(k==='sendDocument')file=b});
 assert.doesNotMatch(file.get('caption'),/[а-яё]/i);
 assert.ok(Buffer.from(await file.get('document').arrayBuffer()).equals(en));
});
