import test from 'node:test';
import assert from 'node:assert/strict';
import {analytics,classify} from '../analytics.js';
import {feedbackInbox} from '../feedback.js';
import {chart} from '../report-visual.js';

test('retention separates live returns from completed days, filters inline and deduplicates users',t=>{
 const db=analytics(':memory:',undefined,()=>3);t.after(()=>db.close());
 const day=n=>new Date(Date.parse('2026-12-14T19:59:59Z')+n*86400000);
 const hit=(id,n,group=false,event='menu')=>db.record({message:{chat:{type:group?'supergroup':'private',id:group?-8:id},from:{id}}},event,'',day(n));
 hit(1,0);hit(1,0,true);hit(2,0);hit(1,1,true);hit(2,1,false,'inline');
 hit(3,1);hit(1,1);hit(1,7);hit(2,30);
 db.shared(1,day(1));db.shared(1,day(1));
 const live=db.today(day(1)).retention;
 assert.deepEqual(live.days[0],{n:1,eligible:0,returned:0,today:2,live:1});
 assert.deepEqual([live.dau,live.wau,live.mau,live.regular,live.linked,live.shares],[2,3,3,1,3,1]);
 assert.equal(db.today(day(2)).retention.days[0].returned,1);
 const later=db.today(day(31)).retention;
 assert.deepEqual(later.days.map(x=>[x.eligible,x.returned]),[[3,1],[3,1],[2,1]]);
 assert.deepEqual([later.dau,later.wau,later.mau],[0,1,2]);
 assert.doesNotMatch(chart(db.today(day(1)),'retention'),/NaN|undefined|Infinity/);
 db.erase(1);assert.equal(db.today(day(1)).retention.shares,null);
 assert.equal(db.today(day(91)).retention.days[2].eligible,0);
 assert.deepEqual(classify({message:{text:'/start ad10'}},{}),['start','ad10']);
 assert.deepEqual(classify({message:{text:'/start ad11'}},{}),['start','direct']);
});
function setup(){
 let now=0;
 const inbox=feedbackInbox(()=>now),store=new Map([['report-access','{"owner":"99"}']]),calls=[];
 const api=async(method,body)=>{if(method==='sendMessage')calls.push(body)};
 const act=async(input,id=1,group=false)=>{
  const from={id,language_code:id===1?'ru':'en'},message={from,chat:{type:group?'group':'private',id:group?-5:id},text:input};
  return inbox(input.startsWith('fb:')?{callback_query:{data:input,from,message}}:{message},{store,api});
 };
 return {act,calls,owner:()=>calls.filter(x=>x.chat_id==='99'),button:()=>calls.at(-1).reply_markup.inline_keyboard[0][0].callback_data,expire:()=>now+=601000};
}
test('feedback is private, confirmed, stale-proof and relays only plain text',async()=>{
 const {act,calls,owner,button}=setup();
 assert.equal(await act('fb:write',1,true),false);
 await act('fb:write');await act('<b>idea</b>');
 const stale=button();
 await act('new idea');const send=button();
 await act(stale);await act(send,2);
 assert.equal(owner().length,0);
 await act(send);await act(send);
 assert.equal(owner().length,1);assert.match(owner()[0].text,/new idea/);
 assert.equal(owner()[0].parse_mode,undefined);
 assert.ok(owner()[0].protect_content);assert.ok(owner()[0].link_preview_options.is_disabled);
 assert.equal(calls.at(-1).chat_id,1);
});
test('feedback EN, length, expiry, cancellation and per-author limit',async()=>{
 const {act,calls,owner,button,expire}=setup();
 await act('/start feedback',2);assert.match(calls.at(-1).text,/Feedback/);
 await act('a'.repeat(1001),2);assert.match(calls.at(-1).text,/characters/);
 await act('idea',2);const send=button();expire();await act(send,2);
 await act('fb:write',2);await act('cancel',2);
 assert.equal(owner().length,0);
 for(let i=0;i<4;i++){await act('fb:write',2);await act('hello',2);await act(button(),2)}
 assert.equal(owner().length,3);assert.match(calls.at(-1).text,/limit/);
});
