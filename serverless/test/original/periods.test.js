import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,recent} from '../../tgcloud/lib/original/player.js';
import {menu} from '../../tgcloud/lib/original/menu.js';
const profile={nickname:'player',games:{cs2:{}}};
const segment={label:'Nuke',mode:'5v5',type:'Map',stats:{Matches:'100',Wins:'45'}};
function page(action,list=[],maps=[]){
 return menu({callback_query:{data:'d:7:'+action+':player',id:'q',from:{id:7},message:{chat:{type:'private',id:7},message_id:4}}},
 {store:new Map(),load:async()=>({maps}),games:async()=>list,api:async(_,data)=>data});
}
test('lifetime includes CS2 map segments only, even without recent games',async()=>{
 const p=normalize(profile,{lifetime:{},segments:[segment,{...segment,mode:'2v2'},{...segment,type:'Region'},{...segment,stats:{Matches:'0'}}]});
 assert.deepEqual(p.maps.map(({map,matches,wins})=>({map,matches,wins})),[{map:'Nuke',matches:100,wins:45}]);
 const all=await page('allmaps',[],p.maps);
 assert.match(all.text,/45 из 100/);
 assert.equal(all.reply_markup.inline_keyboard[0][1].callback_data,'d:7:mapsb:player');
 const missing=await page('maps');
 assert.equal(missing.reply_markup.inline_keyboard[0][4].callback_data,'d:7:mapse:player');
 assert.match((await page('allmaps')).text,/не вернул/);
});
test('recent KDA parses zero values and avoids incomplete totals',async()=>{
 const stats={Result:'1',Kills:'20',Deaths:'0',Assists:'0',Map:'de_mirage'};
 const list=await recent('player','key',async url=>({ok:true,json:async()=>url.includes('?nickname')?{player_id:'id'}:{items:[{stats},{stats:{...stats,Assists:null}}]}}),new Map());
 assert.equal(list[0].assists,0);
 assert.equal(list[1].assists,null);
 const out=await page('form0',list);
 assert.match(out.text,/40 \/ 0 \/ —/);
 assert.match(out.text,/20\/0\/0/);
 assert.match(out.text,/20\/0\/—/);
});
test('all four pages keep totals and show only five games each',async()=>{
 const list=Array.from({length:20},(_,i)=>({win:i%2,kills:i,deaths:15,assists:2,kd:i/15,map:'map'+i}));
 for(let i=0;i<4;i++){
  const out=await page('form'+i,list);
  assert.match(out.text,/190 \/ 300 \/ 40/);
  assert.equal(out.text.match(/K\/D\/A/g).length,5);
  assert.ok(out.text.includes('<b>map'+(i*5)+'</b>'));
  assert.ok(out.text.length<1024);
 }
});
