import test from 'node:test';
import assert from 'node:assert/strict';
import {createJournal,journalPage,telegramReason} from '../journal.js';
import {ownerReport} from '../owner-report.js';
import {failed,startJournal,trackTelegram,faceitFetch} from '../runtime.js';

test('one entry per exception, sanitized operation and reason, recovery by method only',async()=>{
 const store=new Map();
 startJournal(store);
 let broken=true;
 const api=trackTelegram(async()=>{
  if(broken)throw Object.assign(Error('sensitive'),{code:429,retry:17});
  return true;
 });
 for(let i=0;i<2;i++)await api('getUpdates',{private:'secret'}).catch(e=>failed('other',e));
 broken=false;
 await api('getMe');
 const before=journalPage(store,false,0);
 assert.equal(before.total,2);
 assert.match(before.text,/Таких за сутки · 2/);
 assert.match(before.text,/повтор через 17 с/);
 assert.doesNotMatch(before.text,/Следующий успех/);
 startJournal(store);
 await api('getUpdates');
 assert.match(journalPage(store,true,0).text,/Next success/);
 failed('other',{code:'secret',reason:'sensitive'},'secret');
 assert.doesNotMatch(store.get('error-journal'),/sensitive|secret|private/);
});
test('critical polling, deletion, timeout, network, FACEIT, unknown and 24h expiry',async t=>{
 let time=Date.parse('2026-12-15T20:01:02Z');
 const store=new Map(),journal=createJournal(store,()=>time);
 journal.add('telegram','getUpdates',{code:409});
 journal.add('delete','deleteMessage',{code:400,reason:telegramReason('not enough rights secret')});
 journal.add('timeout','sendPhoto',{});
 journal.add('telegram','editMessageMedia',{cause:{code:'ECONNRESET'}});
 const page=journalPage(store,false,0,time);
 for(const re of [/Критическая/,/Недостаточно прав/,/00:01:02/,/ECONNRESET/,/TIMEOUT/])assert.match(page.text,re);
 time+=86400000;journal.prune();
 assert.equal(journalPage(store,true,0,time).total,0);
 startJournal(store);
 t.mock.method(globalThis,'fetch',async()=>({ok:false,status:503}));
 await faceitFetch('https://example.test/secret/stats/cs2');
 failed('other',Error('secret'));
 assert.match(journalPage(store,true,0).text,/FACEIT.stats · 503/);
 assert.doesNotMatch(store.get('error-journal'),/secret/);
});
test('journal protected, owner private only, RU/EN paging and navigation',async()=>{
 const store=new Map([['report-access','{"owner":"1"}']]);
 const journal=createJournal(store);
 for(let i=0;i<6;i++)journal.add('telegram','sendPhoto',{code:403});
 const calls=[];
 async function act(data,id=1,type='private',language_code='ru'){
  const message={chat:{id,type},message_id:7,has_protected_content:data==='journal:1'};
  await ownerReport({callback_query:{data:'report:'+data,from:{id,language_code},message}},{store,api:async(k,d)=>calls.push({k,...d})});
  return calls.at(-1);
 }
 await act('journal:0',1,'supergroup');
 assert.equal(calls.length,0);
 assert.equal((await act('journal:0',2)).k,'answerCallbackQuery');
 const buttons=r=>r.reply_markup.inline_keyboard.flat().map(b=>b.callback_data);
 assert.ok(buttons(await act('errors')).includes('report:journal:0'));
 const page=await act('journal:0');
 assert.equal(page.protect_content,true);
 assert.match(page.text,/#6/);
 assert.doesNotMatch(page.text,/#1 /);
 assert.ok(buttons(page).includes('report:journal:1'));
 const last=await act('journal:1',1,'private','en');
 assert.equal(last.k,'editMessageText');
 assert.match(last.text,/Access denied/);
 assert.ok(buttons(last).includes('report:errors'));
});
