import {menu} from '../../tgcloud/lib/original/menu.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const store=new Map(),calls=[];
const api=async(method,body)=>{calls.push({method,...body});return {message_id:body.message_id??calls.length}};
const load=async nick=>({nick,elo:1800,kd:1.04,recent:['0','1']});
const games=async()=>[{map:'mirage',win:1,kd:1.2,adr:80,score:'13 / 9'}];
async function act(input,id=1,priv=false,reply){
 const chat={type:priv?'private':'supergroup',id:priv?id:-50};
 const from={id,first_name:'A&B'};
 const message={chat,from,message_id:7,text:input};
 if(reply)message.reply_to_message={message_id:reply,from:{username:'FaceitOriginalBot'}};
 const update=input.startsWith('d:')?{callback_query:{data:input,id:'q',message,from}}:{message};
 const len=calls.length;
 await menu(update,{api,store,load,games});
 const out=calls.slice(len).findLast(c=>c.method!=='deleteMessage');
 for(const b of out?.reply_markup?.inline_keyboard?.flat()||[])if(b.callback_data)assert.ok(Buffer.byteLength(b.callback_data)<=64);
 return out;
}
test('private deep links route to the chosen screen',async()=>{
 store.set('player:1','alice');
 for(const [slug,expected] of [['profile',/alice/],['form',/Форма/],['maps',/mirage/i],['compare',/Сравнение/],['badges',/Достижения/],['find',/ник игрока/]]){
  assert.match((await act('/start go_'+slug,1,true)).text,expected);
 }
 assert.match((await act('/start go_forget',1,true)).text,/Squad/);
 assert.equal(store.get('player:1'),'alice');
});
test('private input, two nicks, cancel and unknown command',async()=>{
 await act('d:3:pair',3,true);
 assert.match((await act('alice vs bob',3,true)).text,/alice.*VS.*bob/);
 await act('d:3:save',3,true);
 assert.match((await act('Отмена',3,true)).text,/Squad/);
 assert.equal(await act('/other',3,true),undefined);
});
