import test from 'node:test';
import assert from 'node:assert/strict';
import {analytics} from '../analytics.js';
import {ownerReport} from '../owner-report.js';
import {failed,monitor,errorSummary,faceitFetch,trackTelegram} from '../runtime.js';

function setup(t){
 const metrics=analytics(':memory:'),store=new Map([['report-access','{"owner":"1"}']]);
 t.after(()=>metrics.close());
 function visit(id,nick,date,event='menu'){
  if(nick)store.set('player:'+id,nick);
  metrics.record({message:{from:{id},chat:{id,type:'private'}}},event,'',date);
 }
 return {store,metrics,visit};
}
test('active profiles use Samara days, current links, unique names and exclude inline',t=>{
 const {store,metrics,visit}=setup(t);
 const now=new Date('2026-12-15T20:00:00Z');
 visit(1,'Beta',now);visit(2,'beta',now);visit(3,'Alpha',new Date(+now-1));
 visit(4,'Inline',now,'inline');visit(5,null,now);visit(6,'Omega',new Date(+now-7*86400000));
 visit(7,'Old',new Date(+now-30*86400000));
 const names=n=>metrics.activeNames(store,n,now).map(x=>x.toLowerCase());
 assert.deepEqual(names(1),['beta']);
 assert.deepEqual(names(7),['alpha','beta']);
 assert.deepEqual(names(30),['alpha','beta','omega']);
 store.delete('player:1');metrics.erase(2);
 assert.deepEqual(names(1),[]);
});
test('private owner only, protected RU/EN list, paging, refresh, empty and errors',async t=>{
 const {store,metrics,visit}=setup(t);
 const calls=[],api=async(method,data)=>calls.push({method,...data});
 async function act(key,id=1,type='private',language_code='ru',protectedText=false){
  const message={message_id:4,chat:{id,type},has_protected_content:protectedText};
  await ownerReport({callback_query:{data:'report:'+key,id:'cb',from:{id,language_code},message}},{store,metrics,api});
  return calls.at(-1);
 }
 for(const key of ['names:1:0','names:7:1','errors']){
  await act(key,1,'supergroup');
  assert.equal((await act(key,2)).method,'answerCallbackQuery');
 }
 assert.equal(calls.length,3);
 assert.match((await act('names:1:0')).text,/Нет активных/);
 for(let i=10;i<37;i++)visit(i,'Test'+i);
 const page=await act('names:1:0');
 assert.equal(page.protect_content,true);
 assert.match(page.text,/Активные ники FACEIT · 27/);
 assert.equal(page.text.split('\n').length,28);
 assert.ok(page.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='report:names:1:1'));
 const last=await act('names:30:99',1,'private','en',true);
 assert.equal(last.method,'editMessageText');
 assert.match(last.text,/30 days · Samara · 2\/2/);
 assert.match(last.text,/27\. Test36/);
 const errors=await act('errors',1,'private','en');
 assert.equal(errors.protect_content,true);
 assert.match(errors.text,/Message deletion/);
 assert.match((await act('errors')).text,/Таймауты/);
});
test('24h categories survive flush, legacy counters expire and exceptions count once',async t=>{
 const now=Date.now(),minute=Math.floor(now/60000);
 const store=new Map([['health',JSON.stringify({bins:[[minute-1440,9],[minute-1,2]]})]]);
 const run=monitor(store,async()=>{},()=>now);
 const e=Object.assign(new Error('private payload'),{code:403});
 const api=trackTelegram(async()=>{throw e});
 await assert.rejects(api('deleteMessage'),err=>err===e);
 failed('other',e);
 failed('telegram',{unchanged:true});failed('render',{code:'BUSY'});
 const poll=trackTelegram(async()=>{throw new DOMException('timeout','TimeoutError')});
 await assert.rejects(poll('getUpdates'));
 const edit=trackTelegram(async()=>{throw new Error('test')});
 await edit('editMessageMedia').catch(err=>failed('render',err));
 failed('render');failed();
 t.mock.method(globalThis,'fetch',async()=>({ok:false,status:503}));
 await faceitFetch('mock');
 const expected={telegram:1,faceit:1,render:1,delete:1,timeout:1,other:1,legacy:2};
 assert.deepEqual(errorSummary(store,now),expected);
 await run();await run();
 assert.deepEqual(errorSummary(store,now),expected);
 assert.doesNotMatch(store.get('health'),/private payload/);
 assert.ok(Object.values(errorSummary(store,now+86400000)).every(n=>n===0));
});
