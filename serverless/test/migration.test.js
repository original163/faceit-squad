import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {api,kv,cache} from './sdk.mjs'
registerHooks({resolve(id,context,next){return id==='sdk'?{shortCircuit:true,url:new URL('./sdk.mjs',import.meta.url).href}:next(id,context)}})
const {default:importer}=await import('../scripts/import-module.js')
const {runOriginal}=await import('../tgcloud/lib/original/runtime.js')
const {default:message}=await import('../tgcloud/handlers/message.js')
const setup=()=>{
 const state=new Map();api.getMe=async()=>({username:'FaceitOriginalBot'})
 kv.get=cache.get=async k=>state.get(k)??null;kv.getMany=async keys=>keys.map(k=>state.get(k)??null);kv.list=async({prefix})=>({keys:[...state.keys()].filter(k=>k.startsWith(prefix)),cursor:null});kv.set=cache.set=async(k,v)=>state.set(k,v);kv.delete=async k=>state.delete(k)
 kv.incr=async k=>{const n=(state.get(k)??0)+1;state.set(k,n);return n}
 kv.compareAndSwap=async(k,expected,v)=>{if(JSON.stringify(state.get(k)??null)!==JSON.stringify(expected))return {ok:false};state.set(k,v);return {ok:true}}
 return state
}
test('migration imports known entries once, verifies readback, refuses conflicts and wrong destination',async()=>{
 const state=setup(),entries=[{key:'original:state:player:7',value:'LabFox'},{key:'original:state:team:-9',value:'{"7":"LabFox"}'},{key:'original:first:'+'a'.repeat(24),value:'2026-12-01'}]
 assert.deepEqual(await importer({entries}),{inserted:3,matched:0,replaced:0,total:3,verified:true})
 assert.deepEqual(await importer({entries}),{inserted:0,matched:3,replaced:0,total:3,verified:true})
 await assert.rejects(importer({entries:[{key:entries[0].key,value:'Other'}]}),/conflict/)
 assert.equal(state.get(entries[0].key),'LabFox')
 await assert.rejects(importer({entries:[{key:'faceit:api:v1',value:'not-permitted'}]}),/invalid/)
 api.getMe=async()=>({username:'FaceitOriginalLabBot'})
 await assert.rejects(importer({entries}),/Original only/)
 api.getMe=async()=>({username:'FaceitOriginalBot'});await kv.set('original:mode',true)
 await assert.rejects(importer({entries}),/already live/)
})
test('actual production entry stays inert before import; old account links stay exact after switch',async()=>{
 setup();let sent=[]
 api.sendPhoto=api.sendMessage=async body=>{sent.push(body);return {message_id:123,photo:[{}],chat:{id:7}}}
 api.deleteMessage=async()=>{}
 const m={chat:{id:7,type:'private'},from:{id:7,language_code:'ru'},message_id:8,text:'/menu'}
 await message(m);assert.equal(sent.length,0)
 await kv.set('original:mode',true)
 await kv.set('original:state:player:7','LabFox')
 await message(m);assert.equal(sent.length,1)
 const buttons=sent[0].reply_markup.inline_keyboard.flat()
 assert.ok(buttons.some(b=>b.text.includes('Интеграция в чат')))
 assert.doesNotMatch(JSON.stringify(sent[0].reply_markup),/FaceitOriginalLabBot/)
 api.getMe=async()=>({username:'FaceitOriginalLabBot'})
 await assert.rejects(runOriginal({message:m}),/Original only/)
})

test('staged retry can reconcile a changed source, and retention uses scheduled pruning instead of invalid TTL',async()=>{
 const state=setup(),key='original:state:player:7'
 await importer({entries:[{key,value:'Old'}]})
 await kv.set('original:migration:staging',true)
 const result=await importer({entries:[{key,value:'New'}],replaceStaged:true})
 assert.equal(result.replaced,1)
 await importer({entries:[{key:'original:state:player:8',value:'Gone'}]})
 assert.equal((await importer({expectedKeys:[key]})).removed,1)
 const {pruneAnalytics}=await import('../tgcloud/lib/original/analytics.js')
 await kv.set('original:metric:0:2026-01-01:0:profile:direct',1)
 await kv.set('original:metric:0:2026-12-24:0:profile:direct',1)
 assert.equal(await pruneAnalytics(Date.parse('2026-12-25T10:00:00Z')),1)
 assert.equal(await kv.get('original:metric:0:2026-12-24:0:profile:direct'),1)
})
