import {test} from 'node:test';import assert from 'node:assert/strict';import {registerHooks} from 'node:module';
registerHooks({resolve(id,c,next){return id==='sdk'?{shortCircuit:true,url:new URL('../sdk.mjs',import.meta.url).href}:next(id,c)}});
import {achievements,awardText} from '../../tgcloud/lib/original/achievements.js';
import {formStats,showForm} from '../../tgcloud/lib/original/form.js';
const games=Array.from({length:100},(_,i)=>({map:'mirage',kills:i<20?20:17,kd:i<15?1.2:.9,adr:85,win:i%2,hs:44,deaths:15,assists:3}));
test('current achievements equal for 100 and 12000 career games, with honest clutch percentages',()=>{
 const small=achievements(games,{matches:100,solo:12,soloWins:6,pair:25,pairWins:6});const veteran=achievements(games,{matches:12000,solo:12,soloWins:6,pair:25,pairWins:6});assert.deepEqual(small,veteran);assert.deepEqual(small.cards.map(a=>[a.id,a.value,a.level]),[['mastery',85,2],['stability',15,2],['growth',3,3]]);assert.equal(small.earned,3);assert.equal(small.clutches[1].rate,24);assert.equal(awardText(small,'ru').clutches[1].detail,'6 / 25');
 const few=achievements(games.slice(0,19),{solo:0,soloWins:0,pair:5,pairWins:6});assert.deepEqual(few.cards.map(a=>a.level),[null,null,null]);assert.equal(few.clutches[0].rate,null);assert.equal(few.clutches[1].rate,null);assert.equal(few.clutches[1].wins,null);
 const missing=games.map((g,i)=>i===1?{...g,adr:null,kills:null,kd:null}:g);assert.deepEqual(achievements(missing).cards.map(a=>a.level),[null,null,null]);assert.equal(achievements(games).earned,3);assert.equal(achievements(games.map(g=>({...g,kills:10,kd:.5,adr:50}))).earned,0);
});
test('form chart is chronological; only 20/50/100 buttons, old 10 opens 20',async()=>{
 const list=games.slice(0,20).map((g,i)=>({...g,kills:i}));assert.deepEqual(formStats(list,'ru').chart.map(g=>g.kills),Array.from({length:20},(_,i)=>19-i));
 let requested,result;await showForm({rawOp:'forma',target:'Alpha',options:{limit:10,art:true},games:async(n,limit)=>{requested=limit;return list},load:async()=>({}),lang:'ru',send:async(text,keyboard,opts,visual)=>{result={text,keyboard,visual}},btn:(text,data)=>({text,data}),home:()=>({text:'menu'}),t:x=>x,esc:x=>x});assert.equal(requested,20);assert.deepEqual(result.keyboard[0].map(b=>b.text),['✓ 20',50,100].map(String));assert.equal(result.visual.players[0].form.chart.length,20);
});
test('new dashboards produce PNG for form, table, achievement variants and missing data',async()=>{
 const {render}=await import('../../tgcloud/lib/original/visual.js'),{mapRows}=await import('../../tgcloud/lib/original/maps.js');const tr={log(){},stage(){},error(){}};const stats=formStats(games,'ru');const maps=mapRows(games,[]);const variants=[{nick:'Alpha',period:100,form:{...stats,screen:'form'}},{nick:'Alpha',mapView:{rows:maps,selected:-1,count:100,total:maps.length,wins:50,extra:[]}},{nick:'Alpha',screen:'badges',awards:achievements(games,{solo:12,soloWins:6})},{nick:'Alpha',screen:'badges',awards:achievements([],{})}];for(const p of variants){const bytes=Buffer.from(await render({players:[p]},'ru',tr));assert.equal(bytes.readUInt32BE(16),640);assert.ok(bytes.length>10000);assert.equal(bytes[25],2)}
});

test('metal badges have distinct artwork and bronze/silver/gold palettes',async()=>{const {badgeEmblem}=await import('../../tgcloud/lib/original/badge-emblem.js');const a=badgeEmblem('mastery',1),b=badgeEmblem('mastery',2),c=badgeEmblem('mastery',3),d=badgeEmblem('stability',2);assert.equal(a.rgb.length,76*76*3);assert.notDeepEqual(a.rgb,b.rgb);assert.notDeepEqual(b.rgb,c.rgb);assert.notDeepEqual(b.rgb,d.rgb);assert.ok(new Set(b.rgb).size>80);assert.equal(badgeEmblem('mastery',2),b)});
