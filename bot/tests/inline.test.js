import {test} from 'node:test';
import assert from 'node:assert/strict';
import {answer} from '../tgcloud/lib/inline.js';
const query=query=>({id:'123',query});
const load=nick=>({nick,elo:nick==='alice'?2345:2010,kd:1.2,recent:['0','1']});
test('single inline profile',async()=>{
 const result=await answer(query(' alice '),load);
 assert.equal(result.inline_query_id,'123');
 const item=result.results[0];
 assert.match(item.input_message_content.message_text,/1.20/);
 assert.equal(item.reply_markup.inline_keyboard[0][0].url,'https://www.faceit.com/en/players/alice');
});
test('VS respects order and Elo',async()=>{
 const [item]=(await answer(query('bob    VS alice'),load)).results;
 assert.equal(item.title,'bob VS alice');
 assert.match(item.input_message_content.message_text,/alice опережает на 335 Elo/);
 assert.equal(item.reply_markup.inline_keyboard[0].length,2);
});
test('help without API calls',async()=>{
 for(const s of ['','alice vs ALICE','a vs b vs c','a vs ','/start']){
  const result=await answer(query(s),()=>assert.fail());
  assert.equal(result.results[0].id,'help');
 }
});
test('unknown opponent',async()=>{
 const result=await answer(query('alice vs bob'),n=>n==='bob'?{error:'Нет данных'}:load(n));
 assert.match(result.results[0].title,/bob · Нет данных/);
});
test('VS table stays aligned in Telegram, including long nicknames',async()=>{
 for(const names of ['original163 vs donk','long_player_name_one vs long_player_name_two']){
  const [item]=(await answer(query(names),load)).results;
  const {message_text:text,entities}=item.input_message_content;
  const pre=entities.find(e=>e.type==='pre');
  const lines=text.slice(pre.offset,pre.offset+pre.length).split('\n');
  assert.equal(lines.length,9);
  assert.ok(lines.every(l=>l.length<=28));
  assert.equal(lines[0].indexOf(names.startsWith('original')?'donk':'B'),lines[2].lastIndexOf('2010'));
  for(const name of names.split(' vs '))assert.ok(text.includes(name));
 }
});
