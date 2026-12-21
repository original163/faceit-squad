import test from 'node:test';
import assert from 'node:assert/strict';
import {menu} from '../tgcloud/lib/menu.js';
import {coverStory,illustrated} from '../photos.js';
import {isReportOwner,ownerReport} from '../owner-report.js';
import {analytics} from '../analytics.js';

const store=new Map([['report-access',JSON.stringify({owner:'11'})],['player:11','alice'],['player:22','alice']]);
async function simulate(id,type='private',action='',language_code='ru'){
 const user={id,language_code},chat={id:type==='private'?id:-12,type};
 const m={chat,message_id:7,from:user,text:'/menu'};
 const update=action?{callback_query:{data:'d:'+id+':'+action,from:user,message:{...m,from:{is_bot:true},photo:[{}]}}}:{message:m};
 const homeExtras=()=>({story:coverStory(type==='private',user),report:isReportOwner(update,store)});
 let keyboard;
 const deliver=async(method,body)=>{
  const raw=body instanceof FormData?JSON.parse(body.get('reply_markup')):body.reply_markup;
  keyboard=raw.inline_keyboard;
  return {photo:[{file_id:'cover'}]};
 };
 await menu(update,{store,homeExtras,api:(method,data,visual)=>illustrated(deliver,method,data,m,visual,user)});
 return keyboard;
}
test('owner-only analytics, same nick, cached cover, shared group menu and back navigation',async()=>{
 const owner=await simulate(11);
 assert.deepEqual(owner.map(row=>row.length),[2,2,2,2,2,1]);
 assert.equal(owner[3][1].callback_data,'d:11:settings');
 assert.equal(owner.at(-1)[0].callback_data,'report:open');
 assert.doesNotMatch(JSON.stringify(owner),/PNG|png_/);
 assert.equal(owner[2][1].text,'📲 В историю');
 const again=await simulate(11,'private','home','en-US');
 assert.equal(again.at(-1)[0].text,'📊  Bot analytics');
 assert.doesNotMatch(JSON.stringify(again),/[а-яё]/i);
 const other=await simulate(22);
 assert.deepEqual(other.map(row=>row.length),[2,2,2,2,2]);
 assert.doesNotMatch(JSON.stringify(other),/report:|PNG/);
 const group=await simulate(11,'supergroup');
 assert.equal(other.at(-1)[0].callback_data,'fb:write');
 assert.match(other.at(-1)[1].url,/share\/url/);
 assert.match(group.at(-1)[1].url,/start=feedback/);
 assert.ok(group.flat().some(b=>b.callback_data==='d:0:top'));
 assert.doesNotMatch(JSON.stringify(group),/report:|PNG/);
 const friends=await simulate(11,'private','guide');
 assert.match(friends[0][0].url,/startgroup=squad/);
 assert.match(friends[1][0].url,/share\/url/);
 assert.doesNotMatch(JSON.stringify(friends),/report:|PNG|story_/);
});
test('report button sends protected chart only to the bound owner',async t=>{
 const metrics=analytics(':memory:');
 t.after(()=>metrics.close());
 const calls=[];
 const read=(id,chat={type:'private',id})=>ownerReport({callback_query:{id:'cb',from:{id,language_code:'en'},data:'report:open',message:{message_id:4,chat,photo:[{}]}}},{store,metrics,api:async(k,v)=>calls.push([k,v])});
 await read(22);
 await read(11,{type:'group',id:-1});
 await read(11,{type:'private',id:22});
 assert.deepEqual(calls.map(x=>x[0]),['answerCallbackQuery']);
 await read(11);
 assert.equal(calls.at(-1)[0],'sendPhoto');
 assert.equal(calls.at(-1)[1].get('protect_content'),'true');
 assert.match(calls.at(-1)[1].get('reply_markup'),/Refresh/);
});
