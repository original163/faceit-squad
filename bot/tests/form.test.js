import test from 'node:test';
import assert from 'node:assert/strict';
import {formStats} from '../tgcloud/lib/form.js';
import {menu} from '../tgcloud/lib/menu.js';
import {draw} from '../cards.js';
import {imageSize} from 'image-size';
const list=Array.from({length:100},(_,i)=>({win:+(i%5>=2),kd:i%5,adr:50+i,kills:i,deaths:i,assists:1,score:'13 / 9',map:'Dust II'}));
test('form compares equal halves newest first, handles zeros, missing values and streaks',()=>{
 const f=formStats(list.slice(0,5),'en');
 assert.equal(f.half,2);
 assert.equal(f.rows[0].delta,'-100 pp');
 assert.equal(f.rows[1].delta,'-2.00');
 assert.equal(f.rows[5].change,2);
 assert.equal(f.rows[3].delta,'—');
 assert.equal(f.streak,2);
 assert.deepEqual(f.best,[2,3]);
 assert.equal(f.low.kd,'0.00');
 assert.equal(f.matches[0].score,'9 : 13');
 assert.equal(f.matches[2].score,'13 : 9');
 assert.equal(formStats([{win:0}],'ru').rows[0].delta,'—');
});
async function open(action,defaults,lang='en',data=list){
 const from={id:7,language_code:lang},chat={type:'private',id:7};
 const message={chat,message_id:7,photo:[{}]};
 const store=new Map([['player:7','test'],...(defaults?[]:[['prefs:7','{"theme":"neon","limit":50}']])]);
 return menu({callback_query:{data:'d:7:'+action,from,message}},{
  store,load:async()=>({}),games:async(_,n)=>data.slice(0,n),
  api:async(method,body,visual)=>({message_id:7,method,body,visual})
 });
}
test('form navigation preserves period, language, default settings and PNG/Stories export',async()=>{
 for(const defaults of [false,true])for(const lang of ['ru','en']){
  const first=await open('form',defaults,lang);
  assert.equal(first.visual.players[0].period,defaults?20:50);
  assert.equal(first.visual.players[0].theme,defaults?'classic':'neon');
  for(const op of ['formd','trendd','logd19']){
   const {body,method,visual}=await open(op+':test',defaults,lang);
   assert.equal(method,'editMessageText');
   assert.equal(visual.players[0].period,100);
   if(lang==='en')assert.doesNotMatch(JSON.stringify({body,visual}),/[а-яё]/i);
   if(op==='logd19')assert.match(body.text,/96–100/);
   assert.ok(body.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='d:7:'+(op==='formd'?'trendd':'formd')+':test'));
   if(!defaults&&lang==='ru'){
    const img=imageSize(await draw(visual.players,false,lang));
    assert.equal(img.height,1051);
    assert.equal(imageSize(await draw(visual.players,true,lang)).height,1920);
   }
  }
 }
});
test('single game, missing data and empty form',async()=>{
 const one=await open('trenda:test',true,'en',[{win:0}]);
 assert.match(one.body.text,/At least 2/);
 assert.doesNotMatch(one.body.text,/NaN|undefined/);
 const empty=await open('formc:test',false,'ru',[]);
 assert.equal(empty.body.reply_markup.inline_keyboard[0][0].callback_data,'d:7:formc:test');
});
