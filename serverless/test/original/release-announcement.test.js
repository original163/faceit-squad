import test from 'node:test'
import assert from 'node:assert/strict'
import {releasePage,releaseCallback,announcementSettings} from '../../tgcloud/lib/original/release-announcement.js'

const prefix='original:state:',version='1.3.0',opts={version,mode:'send'}
const mkey=chat=>'original:release-announcement:'+version+':'+chat
function setup(){
 const values=new Map([['original:mode',true]]),store=new Map(),calls=[]
 const kv={
  get:async k=>values.get(k)??null,
  set:async(k,v)=>values.set(k,v),
  compareAndSwap:async(k,b,a)=>{if((values.get(k)??null)!==b)return {ok:false};values.set(k,a);return {ok:true}},
  list:async({prefix,cursor,limit})=>{
   assert.equal(limit,8)
   const keys=[...values.keys()].filter(k=>k.startsWith(prefix)),i=Number(cursor||0),next=i+limit<keys.length?String(i+limit):null
   return {keys:keys.slice(i,i+limit),cursor:next}
  }}
 const known=(scope,chat,record={})=>{values.set(prefix+scope+':'+chat,JSON.stringify(record));store.set(scope+':'+chat,JSON.stringify(record))}
 const deps={kv,store,prefix,lock:async(c,u,job)=>{assert.equal(c,u);await job();return true},
  api:async(method,body)=>{
   calls.push({method,...body})
   if(method==='getMe')return {id:123,username:'FaceitOriginalBot'}
   if(method==='getChat')return {id:body.chat_id,type:body.chat_id===-3?'channel':'supergroup',is_forum:body.chat_id===-1}
   if(method==='getChatMember')return {user:{id:123},status:body.chat_id===-4?'left':'member'}
   if(method==='sendMessage')return {message_id:1000+calls.length}
   if(method==='getChatAdministrators')return [{user:{id:7},status:'creator'}]
  }}
 return {values,store,calls,known,deps}
}

test('release preview verifies known groups, never sends, ignores channels, nonmembers, positive IDs and opt-out',async()=>{
 const {known,store,calls,values,deps}=setup()
 for(const n of [-1,-2,-3,-4,-5,6])known('shared',n,{msg:50})
 store.set('announce:-5','off')
 const r=await releasePage({...opts,mode:'preview'},deps)
 assert.equal(r.scanned,6);assert.equal(r.eligible,2);assert.equal(r.optOut,1);assert.equal(r.skipped,1);assert.equal(r.unverified,2)
 assert.equal(r.next.scope,'team')
 assert.ok(!calls.some(c=>c.method==='sendMessage'))
 assert.ok(![...values.keys()].some(k=>k.startsWith('original:release-announcement:')))
})
test('release posts exactly once per version across overlapping known stores and pages; RU and EN, forum anchor, no IDs leak in summary',async()=>{
 const {known,store,calls,values,deps}=setup()
 known('shared',-1,{msg:50,topic:7,lang:'ru'})
 known('shared',-2,{msg:60,lang:'en'})
 known('team',-1,{'7':'Alpha'});known('weekly',-2,{lang:'en'})
 known('team',-6,{'8':'Bravo'})
 const a=await releasePage(opts,deps)
 assert.equal(a.sent,2);assert.equal(a.next.scope,'team')
 const b=await releasePage({...opts,...a.next},deps);assert.equal(b.sent,1);assert.equal(b.already,1)
 const c=await releasePage({...opts,...b.next},deps);assert.equal(c.sent,0);assert.equal(c.already,1);assert.equal(c.next,null)
 const posts=calls.filter(x=>x.method==='sendMessage')
 assert.equal(posts.length,3);assert.equal(posts[0].message_thread_id,7)
 assert.match(posts[0].text,/FACEIT Squad обновился до v1\.3\.0/);assert.match(posts[1].text,/has been updated/)
 assert.equal(posts[0].reply_markup.inline_keyboard[0][0].callback_data,'a:1.3.0:menu')
 assert.equal(values.get(mkey(-1)).status,'sent')
 assert.equal((await releasePage(opts,deps)).sent,0);assert.equal(calls.filter(x=>x.method==='sendMessage').length,3)
 assert.ok(!JSON.stringify(a).includes('Alpha'))
 // Joining a different team is not an announcement trigger.
 assert.equal(store.get('team:-1'),JSON.stringify({'7':'Alpha'}))
})
test('version gate, correct bot and production switch required before any dispatch',async()=>{
 const {known,values,deps,calls}=setup();known('shared',-1)
 await assert.rejects(releasePage({...opts,version:'0.0.0'},deps),/Explicit current/)
 const api=deps.api
 deps.api=async(m,b)=>m==='getMe'?{id:123,username:'OtherBot'}:api(m,b)
 await assert.rejects(releasePage(opts,deps),/Original production/)
 deps.api=api;values.set('original:mode',false)
 await assert.rejects(releasePage(opts,deps),/Original production/)
 assert.ok(!calls.some(c=>c.method==='sendMessage'))
})
test('durable claim prevents duplicate after timeout, rejected/429 stops page without touching next group, explicit rerun safely continues',async()=>{
 const {known,values,deps,calls}=setup()
 known('shared',-1);known('shared',-2);known('shared',-6)
 const api=deps.api
 deps.api=async(m,b)=>{
  if(m==='sendMessage'&&b.chat_id===-1){calls.push({method:m,...b});throw Error('timeout')}
  if(m==='sendMessage'&&b.chat_id===-2){calls.push({method:m,...b});throw {code:429,retry:120}}
  return api(m,b)
 }
 const a=await releasePage(opts,deps)
 assert.equal(a.uncertain,1);assert.equal(values.get(mkey(-1)).status,'uncertain');assert.equal(a.next.scope,'shared')
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,1)
 const b=await releasePage({...opts,...a.next},deps)
 assert.equal(b.rateLimited,true);assert.equal(b.retryAfter,120);assert.equal(b.rejected,1);assert.equal(values.get(mkey(-2)).status,'rejected')
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,2)
 const c=await releasePage({...opts,...b.next},deps);assert.equal(c.sent,1);assert.equal(c.already,2)
 assert.deepEqual(calls.filter(c=>c.method==='sendMessage').map(c=>c.chat_id),[-1,-2,-6])
})
test('release callback validates exact message and admin-only opt-out; shared control can re-enable',async()=>{
 const {known,values,store,calls,deps}=setup();known('shared',-1)
 await releasePage(opts,deps);const mid=values.get(mkey(-1)).message
 let menu=0
 const tap=async(id,action,midOverride=mid)=>releaseCallback({m:{chat:{id:-1,type:'supergroup'},message_id:midOverride},cb:{id:'q',from:{id,language_code:'ru'},data:'a:1.3.0:'+action},store,kv:deps.kv,api:deps.api,openMenu:async()=>menu++})
 await tap(8,'menu',mid+1);assert.equal(menu,0)
 await tap(8,'menu');assert.equal(menu,1)
 await tap(8,'off');assert.equal(store.get('announce:-1'),undefined)
 assert.equal(calls.at(-1).show_alert,true)
 await tap(7,'off');assert.equal(store.get('announce:-1'),'off')
 const admin=async(id,op)=>announcementSettings({op,id,chat:-1,lang:'ru',store,api:deps.api,btn:(text,op)=>({text,op}),home:()=>({op:'home'}),denied:text=>({denied:text}),send:(text,rows)=>({text,rows})})
 assert.ok((await admin(8,'announceon')).denied);assert.equal(store.get('announce:-1'),'off')
 assert.match((await admin(7,'announceon')).text,/Включены/);assert.equal(store.get('announce:-1'),'on')
})
