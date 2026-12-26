import {registerHooks} from 'node:module'
import {test,beforeEach} from 'node:test'
import assert from 'node:assert/strict'
import {api,kv,cache} from '../sdk.mjs'
registerHooks({resolve(id,context,next){return id==='sdk'?{shortCircuit:true,url:new URL('../sdk.mjs',import.meta.url).href}:next(id,context)}})
const {averageKills,avgKillLabel,avgKillText}=await import('../../tgcloud/lib/original/player.js')
const {source}=await import('../../tgcloud/lib/original/data.js')
const {menu}=await import('../../tgcloud/lib/original/menu.js')
const {card}=await import('../../tgcloud/lib/original/inline.js')
const {render}=await import('../../tgcloud/lib/original/visual.js')
const tr={log(){},stage(){},error(){}}
let values,requests
beforeEach(()=>{
 values=new Map([['faceit:api:v1','fixture']]);requests=[]
 kv.get=cache.get=async k=>values.get(k)??null
 kv.set=cache.set=async(k,v)=>values.set(k,v)
 kv.delete=async k=>values.delete(k)
 kv.compareAndSwap=async(k,expected,v)=>{if((values.get(k)??null)!==expected)return {ok:false};values.set(k,v);return {ok:true}}
 api.http=async url=>{
  requests.push(url)
  const data=url.includes('/games/cs2/stats?')?{items:Array.from({length:25},(_,i)=>({stats:{Result:'1',Kills:String(i),Map:'de_mirage','Match Finished At':String(1800000000-i*3600)}}))}
   :url.includes('/stats/cs2')?{lifetime:{Matches:'1000',Wins:'500','Average K/D Ratio':'1.11',ADR:'82','Win Rate %':'50','Average Headshots %':'45'}}
   :{player_id:'alpha-123',nickname:'Alpha',games:{cs2:{skill_level:8,faceit_elo:1676}}}
  return {status:200,json:async()=>data}
 }
})
test('AVG is a completed match mean, including zero; partial missing data stays unknown',()=>{
 assert.deepEqual(averageKills([{kills:0},{kills:19},{kills:17}]),{avgKills:12,avgCount:3})
 assert.deepEqual(averageKills([{kills:20},{kills:null}]),{avgKills:null,avgCount:2})
 assert.deepEqual(averageKills([{kills:-1},{kills:20}]),{avgKills:null,avgCount:2})
 assert.deepEqual(averageKills([]),{avgKills:null,avgCount:0})
 const avg=averageKills([{kills:12},{kills:13}])
 assert.equal(avgKillLabel(avg),'AVG 2');assert.equal(avgKillText(avg),'12.5')
 assert.equal(avgKillText({avgKills:0}), '0.0')
 assert.equal(avgKillText({avgKills:null}),'—')
})
test('original loader uses the existing history request and warm cache; actual sample size',async()=>{
 const p=await source(tr).load('Alpha',true,20)
 assert.equal(p.avgCount,20);assert.equal(p.avgKills,9.5)
 assert.equal(p.matches,1000);assert.equal(requests.length,3)
 const short=await source(tr).load('Alpha',true,10)
 assert.equal(short.avgCount,10);assert.equal(short.avgKills,4.5)
 assert.equal(requests.length,3)
 const noHistory=await source(tr).load('Alpha',false)
 assert.equal(noHistory.avgKills,undefined);assert.equal(requests.length,3)
 assert.match(card(p,'ru').input_message_content.message_text,/AVG 20 9\.5/)
 assert.match(card(p,'en').input_message_content.message_text,/AVG 20 9\.5/)
})
test('recent failure never manufactures AVG or hides the existing profile',async()=>{
 api.http=async url=>{
  requests.push(url)
  if(url.includes('/games/cs2/stats?'))return {status:429,headers:{get:()=> '120'}}
  return {status:200,json:async()=>url.includes('/stats/cs2')?{lifetime:{Matches:'40',Wins:'20'}}:{player_id:'alpha-123',nickname:'Alpha',games:{cs2:{}}}}
 }
 const p=await source(tr).load('Alpha',true,20)
 assert.equal(p.nick,'Alpha');assert.equal(p.avgKills,undefined)
 assert.match(p.warning,/Лимит FACEIT API/)
 assert.equal(avgKillText(p),'—')
 assert.equal(requests.length,3)
})
test('private screen uses AVG from its selected period and text fallback has same value',async()=>{
 const store=new Map([['player:7','Alpha'],['prefs:7',JSON.stringify({short:true,limit:10})]])
 const s=source(tr)
 const out=[]
 await menu({callback_query:{data:'d:7:mine',id:'q',from:{id:7,language_code:'ru'},message:{chat:{id:7,type:'private'},message_id:4}}},{
  store,load:s.load,games:s.games,api:async(method,body,visual)=>{out.push({method,body,visual});return {message_id:4}}
 })
 const result=out.find(x=>x.visual)
 assert.equal(result.visual.players[0].avgCount,10);assert.equal(result.visual.players[0].avgKills,4.5)
 assert.match(result.body.text,/AVG 10  <b>4\.5<\/b>/)
 assert.equal(requests.length,3)
 const good=Buffer.from(await render(result.visual,'ru',tr))
 const absent=Buffer.from(await render({players:[{...result.visual.players[0],avgKills:null}]},'ru',tr))
 assert.equal(good.readUInt32BE(16),640);assert.equal(good.readUInt32BE(20),760)
 assert.notDeepEqual(good,absent)
})
