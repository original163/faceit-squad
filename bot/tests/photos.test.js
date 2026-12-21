import {test} from 'node:test';
import assert from 'node:assert/strict';
import {illustrated,sharePhoto} from '../photos.js';
import {menu} from '../tgcloud/lib/menu.js';
const p={nick:'test',elo:1000,level:4,recent:['1','0']};
const data={chat_id:12,text:'profile',reply_markup:{inline_keyboard:[[{text:'ok',callback_data:'home'}]]}};
test('photo, edit, inline reuse and guide',async()=>{
 const log=[];
 const api=async(method,args)=>{log.push([method,args]);return {photo:[{file_id:'cached'}]}};
 await illustrated(api,'sendMessage',data,{}, {players:[p],caption:'test'});
 assert.equal(log[0][0],'sendPhoto');
 assert.ok(log[0][1].get('photo').size>10000);
 assert.deepEqual(JSON.parse(log[0][1].get('reply_markup')).inline_keyboard[0],data.reply_markup.inline_keyboard[0]);
 assert.equal(sharePhoto({id:'profile'},[p]).photo_file_id,'cached');
 await illustrated(api,'editMessageText',{...data,message_id:7},{photo:[]},{players:[p,{...p,nick:'rival'}],caption:'VS'});
 assert.equal(log[1][0],'editMessageMedia');
 assert.equal(JSON.parse(log[1][1].get('media')).media,'attach://file');
 assert.ok(log[1][1].get('file').size>10000);
 await menu({callback_query:{data:'d:3:guide',from:{id:3},message:{chat:{id:3,type:'private'},message_id:7}}},{api,store:new Map()});
 assert.match(log.at(-1)[1].reply_markup.inline_keyboard[0][0].url,/startgroup=squad/);
});
test('photo rejected falls back to original message',async()=>{
 const api=async(method,args)=>{if(method==='sendPhoto')throw Object.assign(Error(),{code:400});return args};
 assert.equal(await illustrated(api,'sendMessage',data,{}, {players:[]}),data);
});
