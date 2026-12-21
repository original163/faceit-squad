import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ownerReport} from '../owner-report.js';
import {analytics} from '../analytics.js';

test('private report requires candidate and valid invitation, then checks owner on every refresh',async t=>{
 const key='1'.repeat(48),hash=createHash('sha256').update(key).digest('hex');
 const store=new Map(),log=[],metrics=analytics(':memory:');
 t.after(()=>metrics.close());
 const request=(id,token='',type='private')=>({message:{message_id:4,chat:{id,type},from:{id},text:'/start analytics'+token}});
 const read=u=>ownerReport(u,{store,metrics,api:async(m,d)=>log.push([m,d])});
 const init=until=>store.set('report-access',JSON.stringify({candidate:'1',hash,until}));
 init(1);
 await read(request(1,'_'+key));
 init(Date.now()+50000);
 await read(request(2,'_'+key));
 await read(request(1,'_'+key,'group'));
 await read(request(1,'_'+'2'.repeat(48)));
 await read(request(1));
 assert.equal(log.length,4);
 assert.ok(log.every(([,d])=>/только владельцу/.test(d.text)));
 await read(request(1,'_'+key));
 assert.equal(log.at(-1)[0],'sendPhoto');
 assert.equal(log.at(-1)[1].get('protect_content'),'true');
 assert.equal(log.at(-1)[1].get('photo').type,'image/png');
 assert.deepEqual(JSON.parse(store.get('report-access')),{owner:'1'});
 await read(request(1));
 assert.equal(JSON.parse(log.at(-1)[1].get('reply_markup')).inline_keyboard[0].length,4);
 const refresh=(id,tab='refresh')=>read({callback_query:{data:'report:'+tab,id:'cb',from:{id},message:request(id).message}});
 for(const tab of ['refresh','overview','growth','retention','hours','sources']){
  await refresh(1,tab);assert.equal(log.at(-1)[0],'editMessageMedia');
  const media=log.at(-1)[1];
  assert.equal(JSON.parse(media.get('media')).media,'attach://file');
  assert.equal(media.get('message_id'),'4');
  assert.equal(media.get('file').type,'image/png');
  assert.equal(JSON.parse(media.get('reply_markup')).inline_keyboard[1][0].callback_data,'report:'+(tab==='refresh'?'overview':tab));
 }
 await refresh(2);assert.equal(log.at(-1)[0],'answerCallbackQuery');
 assert.equal(await read({message:{text:'/start story'}}),false);
});
