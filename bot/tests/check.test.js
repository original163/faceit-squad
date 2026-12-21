import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {lookup,normalize} from '../tgcloud/lib/player.js';
const p={nickname:'Test',player_id:'123',games:{cs2:{faceit_elo:1924,skill_level:9}}};
test('CS2 profile and lifetime stats',async()=>{
 const paths=[];
 const result=await lookup('Test','fake',async(url,opt)=>{
   assert.equal(opt.headers.Authorization,'Bearer fake');
   paths.push(url);
   return {ok:true,json:async()=>paths.length===1?p:{lifetime:{Matches:'100',Wins:'53','Recent Results':['1','0'],'Average K/D Ratio':'1.12'}}};
 });
 assert.ok(paths[0].endsWith('/players?nickname=Test'));
 assert.ok(paths[1].endsWith('/123/stats/cs2'));
 assert.equal(result.wr,53);assert.equal(result.kd,1.12);assert.equal(result.hs,null);assert.equal(result.elo,1924);
});
test('input, missing game, key and quota',async()=>{
 assert.ok((await lookup('../','fake')).error);
 assert.ok(normalize({},{}).error);
 assert.ok((await lookup('Test','')).offline);
 assert.match((await lookup('Test','fake',async()=>({ok:false,status:429}))).error,/Лимит/);
});
function page(protocol='file:'){
 const items={};
 const el=q=>items[q]??={querySelector:el,value:''};
 const ctx=vm.createContext({window:{},document:{querySelector:el},location:{protocol}});
 vm.runInContext(readFileSync('public/app.js','utf8'),ctx);
 return {el,run:code=>vm.runInContext(code,ctx)};
}
test('demo navigation, both signs, duplicate and unknown',async()=>{
 const {el,run}=page();
 assert.match(el('main').innerHTML,/orbit/);
 el('#versus').onclick();assert.match(el('main').innerHTML,/194 Elo меньше/);
 await run("search('nova')");assert.match(el('main').innerHTML,/282 Elo больше/);
 await run("search('ORBIT')");assert.match(el('#status').textContent,/другого/);
 await run("search('fake')");assert.match(el('#status').textContent,/демо/);
 el('#profile').onclick();assert.match(el('main').innerHTML,/Последние/);
});
test('empty startup and demo exit',()=>{
 const {el}=page('http:');
 el('#versus').onclick();assert.match(el('#status').textContent,/Сначала/);
 const click=t=>el('#samples').onclick({target:{tagName:'BUTTON',textContent:t}});
 click('Открыть демо');assert.match(el('main').innerHTML,/orbit/);
 click('Выйти');assert.doesNotMatch(el('main').innerHTML,/orbit/);
});
