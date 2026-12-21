import test from 'node:test';
import assert from 'node:assert/strict';
import {admission,asUser,bindUser,renderer,monitor,stats} from '../runtime.js';
import {menu} from '../tgcloud/lib/menu.js';
import {eraseUser} from '../privacy.js';
import {analytics} from '../analytics.js';
import {ownerReport} from '../owner-report.js';

test('sliding quotas, duplicate taps, global capacity and group ceiling',()=>{
 let now=0;
 const g=admission(()=>now);
 assert.ok(g.enter(1,1,'tap'));g.leave();
 assert.equal(g.enter(1,1,'tap'),false);
 now=60000;
 for(let i=0;i<30;i++)assert.ok(g.enter(1,1));
 assert.equal(g.enter(2,2),false);g.leave();
 assert.equal(g.enter(1,1),false);
 const a=admission(()=>now);
 for(let i=0;i<40;i++){assert.ok(a.enter(i,-1));a.leave()}
 assert.equal(a.enter(44,-1),false);
 now+=60001;assert.ok(a.enter(44,-1));
});
test('render serialization, dedup and deferred Stories retain actor quotas',async()=>{
 const render=renderer();
 let running=0,count=0;
 const work=async()=>{count++;assert.equal(running++,0);await new Promise(r=>setImmediate(r));running--};
 const later=asUser(1,()=>bindUser(()=>render('story',work)));
 await asUser(1,async()=>{
  await Promise.all(['a','a','b','c','d','e','f','g','h','i','j'].map(k=>render(k,work)));
 });
 assert.equal(count,10);
 assert.throws(later,{code:'BUSY'});
 await asUser(2,()=>render('new',work));
});
test('deletion removes just the requester, including membership, analytics and drafts',t=>{
 const db=analytics(':memory:');t.after(()=>db.close());
 const s=new Map([['team:-4','{"1":"one","2":"two"}'],['weekly:-4','{"scores":{"one":10,"two":15}}'],['player:1','one'],['player:2','two'],['goal:1','x'],['prefs:1','{}'],['draft:-4:0:1','x'],['card:-4:1','x'],['report-access','{"owner":"1"}']]);
 for(const id of [1,2])db.record({message:{chat:{type:'private',id},from:{id}}},'menu');
 eraseUser(1,s,db);
 assert.equal(db.today().users,1);assert.equal(db.today().growth.total,1);
 for(const key of ['player:1','goal:1','prefs:1','card:-4:1','draft:-4:0:1'])assert.equal(s.get(key),'');
 assert.equal(s.get('player:2'),'two');assert.equal(s.get('team:-4'),'{"2":"two"}');
 assert.equal(s.get('weekly:-4'),'{"scores":{"two":15}}');
 assert.equal(s.get('report-access'),'{"owner":"1"}');
});
test('confirmation is private and bound to the right account',async()=>{
 const s=new Map();let called=0;
 s.confirm=(id,k)=>{if(k===null)return;called++;return k?k==='ok':'ok'};
 const act=async(type,data,id=1)=>menu({callback_query:{data,from:{id,language_code:'en'},message:{message_id:4,chat:{type,id}}}},
  {store:s,api:async(k,d)=>d});
 await act('group','d:1:purge:ok');await act('private','d:1:purge:ok',2);
 assert.equal(called,0);
 const start=await act('private','d:1:erase');
 assert.match(start.text,/permanent/);
 assert.equal((await act('private','d:1:purge:ok')).text,'Data deleted.');
});
test('owner-only system chart, opt-in and alert cooldown',async t=>{
 const db=analytics(':memory:');t.after(()=>db.close());
 const store=new Map([['report-access','{"owner":"1"}']]),calls=[];
 const api=async(k,d)=>calls.push([k,d]);
 const act=(id,type,action)=>ownerReport({callback_query:{data:'report:'+action,from:{id},message:{message_id:8,chat:{id,type}}}},{store,metrics:db,api});
 await act(1,'group','on');await act(2,'private','on');
 assert.equal(JSON.parse(store.get('report-access')).alerts,undefined);
 await act(1,'private','system');assert.equal(calls.at(-1)[0],'editMessageMedia');
 await act(1,'private','on');
 const run=monitor(store,api);
 stats.errors=6;await run();stats.errors+=5;await run();
 assert.equal(calls.filter(([k])=>k==='sendMessage').length,1);
 await act(1,'private','off');assert.equal(JSON.parse(store.get('report-access')).alerts,undefined);
});
test('map cache respects origin no-store, max-age and Age',async()=>{
 const {avatar}=await import('../identity.js');
 const {draw}=await import('../cards.js');
 const png=await draw([]);
 for(const [control,age,expected] of [['no-store',0,2],['max-age=90',90,2],['max-age=90',0,1]]){
  let requests=0;
  const get=async()=>{requests++;return new Response(png,{headers:{'content-type':'image/png','cache-control':control,age:String(age)}})};
  for(let i=0;i<2;i++)assert.ok(await avatar('https://assets.faceit-cdn.net/mock'+control+age,get,86400000));
  assert.equal(requests,expected);
 }
});
