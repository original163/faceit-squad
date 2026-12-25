import test from 'node:test';
import assert from 'node:assert/strict';
import {respond} from '../../tgcloud/lib/original/commands.js';
const store=new Map();
const load=nick=>nick==='missing'?{error:'нет'}:{nick,recent:[],elo:2000};
const send=(text,id=1,extra={})=>respond({text,chat:{id:-10,type:'supergroup'},message_id:123,from:{id},...extra},load,store);
test('shared chat with separate profiles',async()=>{
 await send('/me alice');
 await send('/me@FaceitOriginalBot bob',2);
 await send('/me missing');
 assert.match((await send('/vs donk')).text,/alice/);
 assert.match((await send('/me',2)).text,/bob/);
 await send('/reset');
 assert.match((await send('/vs bob')).text,/Сначала/);
 assert.match((await send('/me',2)).text,/bob/);
});
test('explicit group command, no registration, topic reply',async()=>{
 const out=await send('/vs@FaceitOriginalBot original163 donk',3,{is_topic_message:true,message_thread_id:22});
 assert.equal(out.message_thread_id,22);
 assert.equal(out.reply_parameters.message_id,123);
 assert.match(out.text,/original163/);
 assert.equal(out.entities[1].type,'pre');
 assert.match((await send('/stats donk')).text,/donk/);
});
test('ignore chatter, other bots, channel posts',async()=>{
 for(const t of ['hello','/me@OtherBot','/random'])assert.equal(await send(t),undefined);
 assert.equal(await send('/me',1,{chat:{type:'channel'}}),undefined);
});
