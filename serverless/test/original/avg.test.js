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

test('AVG comparison uses selected windows, renders a new row and distinguishes unmatched counts',async()=>{
 const {compareAVG}=await import('../../tgcloud/lib/original/player.js');
 const {versus,answer}=await import('../../tgcloud/lib/original/inline.js');
 const {publishReply}=await import('../../tgcloud/lib/original/reply-cards.js');
 const a={nick:'Alpha',elo:1873,level:9,kd:1.2,adr:81,wr:52,hs:44,matches:213,recent:[],avgKills:17.4,avgCount:20};
 const b={...a,nick:'Bravo',avgKills:12.3,avgCount:10};
 assert.deepEqual(compareAVG(a,b),{label:'AVG',left:'17.4 (20)',right:'12.3 (10)',comparable:false});
 assert.deepEqual(compareAVG(a,{...b,avgCount:20}),{label:'AVG 20',left:'17.4',right:'12.3',comparable:true});
 assert.match(versus(a,b,'ru').input_message_content.message_text,/17\.4 \(20\).*AVG.*12\.3 \(10\)/);
 const png=Buffer.from(await render({players:[a,b]},'ru',tr));
 assert.notDeepEqual(png,Buffer.from(await render({players:[{...a,avgKills:null},b]},'ru',tr)));
 const calls=[];const load=async(n,full,limit)=>{calls.push([n,full,limit]);return n==='Alpha'?a:b};
 const result=await answer({id:'i',query:'Alpha vs Bravo',from:{language_code:'ru'}},load);
 assert.equal(result.results[0].id,'versus');assert.deepEqual(calls.splice(0),[['Alpha',true,20],['Bravo',true,20]]);
 await publishReply({chat:{id:-10,type:'group'},message_id:4,from:{language_code:'ru'}},{compare:true,names:['Alpha','Bravo'],source:3},{load,api:async()=>({message_id:5})});
 assert.deepEqual(calls.splice(0),[['Alpha',true,20],['Bravo',true,20]]);
 const store=new Map([['player:7','Alpha'],['prefs:7',JSON.stringify({short:true,limit:10})]]);
 const out=[];await menu({callback_query:{data:'d:7:rival:Bravo',id:'q',from:{id:7,language_code:'ru'},message:{chat:{id:7,type:'private'},message_id:4}}},{store,load,games:async()=>[],api:async(method,body,visual)=>{out.push({method,body,visual});return {message_id:4}}});
 assert.deepEqual(calls,[['Alpha',true,10],['Bravo',true,10]]);assert.ok(out.find(o=>o.visual?.players.length===2));
});
test('AVG in form and maps uses complete samples only, and lifetime AVG uses map totals',async()=>{
 const {formStats}=await import('../../tgcloud/lib/original/form.js');
 const {mapRows}=await import('../../tgcloud/lib/original/maps.js');
 const rows=[{map:'mirage',kills:20,win:1,kd:1.2},{map:'mirage',kills:0,win:0,kd:0},{map:'nuke',kills:17,win:1,kd:1.1},{map:'nuke',kills:null,win:0,kd:0}];
 const f=formStats(rows,'ru');assert.equal(f.rows[4].label,'AVG');assert.equal(f.rows[4].value,'—');assert.equal(f.rows[4].now,'10.0');assert.equal(f.rows[4].before,'—');assert.equal(f.avgKills,null);
 assert.equal(formStats(rows.slice(0,2),'en').rows[4].value,'10.0');
 const map=mapRows(rows,[]);assert.equal(map.find(m=>m.map==='mirage').avg,'10.0');assert.equal(map.find(m=>m.map==='nuke').avg,'—');
 const lifetime=mapRows(null,[{map:'mirage',matches:20,kills:324,wins:11},{map:'nuke',matches:10,kills:null,wins:5}]);assert.equal(lifetime[0].avg,'16.2');assert.equal(lifetime[1].avg,'—');
 const visual={players:[{nick:'Alpha',mapView:{rows:map,selected:-1,total:2,count:4,extra:[]}}]};
 const img=Buffer.from(await render(visual,'ru',tr));assert.notDeepEqual(img,Buffer.from(await render({players:[{...visual.players[0],mapView:{...visual.players[0].mapView,rows:map.map(m=>({...m,avg:'—'}))}}]},'ru',tr)));
});
