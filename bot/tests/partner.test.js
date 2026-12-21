import test from 'node:test';
import assert from 'node:assert/strict';
import {retiredPartnerAction} from '../partner.js';
import {menu} from '../tgcloud/lib/menu.js';
import {analytics,classify} from '../analytics.js';
import {ownerReport} from '../owner-report.js';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('retired links and owner actions only acknowledge stale callbacks',async()=>{
 for(const language_code of ['ru','en'])for(const action of ['chat','panel','start','confirm','pause','resume','extend','renew:1234567890123']){
  const calls=[];
  assert.ok(await retiredPartnerAction({callback_query:{id:'cb',from:{language_code},data:'partner:'+action}},async(k,d)=>calls.push([k,d])));
  assert.equal(calls.length,1);assert.equal(calls[0][0],'answerCallbackQuery');
  assert.match(calls[0][1].text,language_code==='ru'?/завершена/:/ended/);
  assert.doesNotMatch(JSON.stringify(calls),/https/);
 }
 assert.equal(await retiredPartnerAction({callback_query:{data:'report:open'}}),false);
});
test('private and group menus and owner analytics omit partner controls in both languages',async t=>{
 const metrics=analytics(':memory:');t.after(()=>metrics.close());
 const store=new Map([['report-access','{"owner":"1"}']]);
 for(const language_code of ['ru','en']){
  const from={id:1,language_code};
  const calls=[],api=async(k,d)=>{if(k!=='answerCallbackQuery')calls.push(d instanceof FormData?d.get('reply_markup'):JSON.stringify(d));return {message_id:7}};
  const message={message_id:7,chat:{type:'private',id:1}};
  await menu({callback_query:{from,message,data:'d:1:guide'}},{store,api});
  await menu({message:{chat:{type:'supergroup',id:-2},from,text:'/menu',message_id:9}},{store,api});
  await ownerReport({callback_query:{from,message,data:'report:open'}},{store,metrics,api});
  assert.match(calls[0],/startgroup=squad/);
  assert.match(calls[1],/go_profile/);
  assert.match(calls.at(-1),/give:list/);
  assert.doesNotMatch(calls.join(''),/partner:|t\.me\/\+|Найти тиммейтов|Find CS2 teammates/);
 }
});
test('old tags are direct and existing pilot rows remain subject to expiry and erasure',t=>{
 const dir=mkdtempSync(join(tmpdir(),'retired-')),file=join(dir,'metrics.sqlite');
 const db=new DatabaseSync(file);
 db.exec('CREATE TABLE partner_events(u TEXT,bucket INTEGER)');
 const metrics=analytics(file,join(dir,'mock.html'));
 t.after(()=>{metrics.close();db.close();rmSync(dir,{recursive:true,force:true})});
 for(const tag of ['ks_post','ks_welcome','ks_pin']){
  const u={message:{from:{id:5},chat:{id:5,type:'private'},text:'/start '+tag}};
  assert.deepEqual(classify(u,{}),['start','direct']);metrics.record(u,'start','direct');
 }
 const total=()=>db.prepare('SELECT count(*) n FROM partner_events').get().n;
 assert.equal(total(),0);
 db.prepare('INSERT INTO partner_events SELECT u,? FROM stats').run(Math.floor(Date.now()/86400000));
 db.exec("INSERT INTO partner_events VALUES('old',1)");
 metrics.render();assert.equal(total(),1);
 metrics.erase(5);assert.equal(total(),0);
});
