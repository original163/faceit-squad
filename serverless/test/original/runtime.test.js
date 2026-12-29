import {registerHooks} from 'node:module'
import {test,beforeEach} from 'node:test'
import assert from 'node:assert/strict'
import {api,kv,cache,tasks} from '../sdk.mjs'
registerHooks({resolve(id,context,next){return id==='sdk'?{shortCircuit:true,url:new URL('../sdk.mjs',import.meta.url).href}:next(id,context)}})
const {runOriginal}=await import('../../tgcloud/lib/original/runtime.js')
const {render}=await import('../../tgcloud/lib/original/visual.js')
const {source}=await import('../../tgcloud/lib/original/data.js')
const {storage,locked}=await import('../../tgcloud/lib/original/store.js')
const p={nick:'Alpha',elo:1873,level:9,kd:1.2,adr:81,wr:52,hs:44,matches:213,wins:110,recent:['0','1'],career:{rounds:1000,entry:250,sniper:180,blind:1000}}
const games=[{map:'mirage',win:1,kd:1.2,adr:81,kills:20,deaths:15,assists:5,hs:44,score:'13 / 9'}]
let calls,values,n,queued
const screen=()=>calls.findLast(c=>c.method!=='deleteMessage')
const tr={log(){},stage(){},error(){}}
beforeEach(()=>{
 calls=[];values=new Map();n=100;queued=[]
 tasks.enqueue=async(name,input,options)=>{queued.push({name,input:JSON.parse(JSON.stringify(input)),options})}
 api.getMe=async()=>({username:'FaceitOriginalBot'})
 for(const k of ['sendMessage','sendPhoto','editMessageMedia','editMessageText','editMessageCaption','answerCallbackQuery','deleteMessage','getChatAdministrators']){
  api[k]=async body=>{calls.push({method:k,...body});return {chat:{id:body.chat_id},message_id:body.message_id??++n,photo:k==='sendPhoto'||k==='editMessageMedia'?[{file_id:'fixture'}]:undefined}}
 }
 kv.get=cache.get=async k=>values.get(k)??null
 kv.set=cache.set=async(k,v)=>values.set(k,v)
 kv.delete=async k=>values.delete(k)
 kv.list=async({prefix})=>({keys:[...values.keys()].filter(k=>k.startsWith(prefix)),cursor:null})
 kv.incr=async k=>{const x=(values.get(k)??0)+1;values.set(k,x);return x}
 kv.compareAndSwap=async(k,expected,v)=>{if((values.get(k)??null)!==expected)return {ok:false};values.set(k,v);return {ok:true}}
})
const {default:photoWorker}=await import('../../tgcloud/tasks/originalGroupPhoto.js')
async function upgrade(){
 const watch=queued.shift()
 assert.deepEqual(watch.options,{delay:12})
 assert.equal(watch.input.watch,true)
 const task=queued.shift()
 assert.equal(task.input.token,watch.input.token)
 assert.equal(task?.name,'originalGroupPhoto')
 assert.deepEqual(Object.keys(task.input),['token'])
 await kv.set('original:mode',true)
 await photoWorker(task.input)
 const count=calls.length
 await photoWorker(watch.input)
 assert.equal(calls.length,count)
 return calls.findLast(x=>x.method==='editMessageMedia')
}
const ctx=()=>({trace:tr,source:{load:async n=>({...p,nick:n}),games:async()=>games}})
const privateMessage=(text,mid=1)=>({message:{chat:{id:7,type:'private'},from:{id:7,language_code:'ru'},message_id:mid,text}})
const group={id:-10,type:'supergroup'}
const groupMessage=(text,mid=1)=>({message:{chat:group,from:{id:7,language_code:'ru'},message_id:mid,text}})
const tap=(chat,mid,data,id=7)=>({callback_query:{id:'q',from:{id,language_code:'ru'},message:{chat,message_id:mid},data}})
test('original start, saved nickname, navigation and one menu photo through Serverless transport',async()=>{
 await runOriginal(privateMessage('/start'),ctx())
 assert.equal(screen().method,'sendMessage')
 await runOriginal(privateMessage('Alpha',2),ctx())
 const result=screen(),button=result.reply_markup.inline_keyboard[0][0]
 assert.equal(result.method,'editMessageMedia')
 assert.equal(await storage.get('player:7'),undefined)
 await runOriginal(tap({id:7,type:'private'},result.message_id,button.callback_data),ctx())
 assert.equal(await storage.get('player:7'),'Alpha')
 assert.equal(screen().method,'editMessageMedia')
 await runOriginal(privateMessage('/menu',3),ctx())
 assert.equal(screen().method,'sendPhoto')
 assert.ok(screen().reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='d:7:guide'))
})
test('one shared chat menu, join requires saved nick, leave and channel replies preserve source',async()=>{
 await runOriginal(groupMessage('/menu'),ctx())
 const msg=calls.find(c=>c.method==='sendMessage')
 assert.ok(msg.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='d:0:gtop'))
 await runOriginal(tap(group,101,'d:0:join'),ctx())
 assert.equal(screen().show_alert,true)
 await storage.set('player:7','Alpha')
 await runOriginal(tap(group,101,'d:0:join'),ctx())
 assert.match(screen().text,/Alpha/)
 await runOriginal(tap(group,101,'d:0:leave'),ctx())
 assert.doesNotMatch(screen().text,/Alpha/)
 const channel={id:-22,type:'channel'}
 const source={chat:channel,message_id:33,text:'Alpha'}
 calls.length=0
 await runOriginal({channel_post:{chat:channel,message_id:34,text:'/profile',reply_to_message:source}},ctx())
 assert.equal(calls[0].method,'sendPhoto')
 assert.deepEqual(calls[0].reply_parameters,{message_id:33,allow_sending_without_reply:false})
 assert.equal(calls.at(-1).message_id,34)
 calls.length=0
 await runOriginal({channel_post:{chat:channel,message_id:35,text:'/profile',reply_to_message:{...source,text:'wrong nick'}}},ctx())
 assert.equal(calls.length,0)
})
test('original renderer outputs PNG, profile and pair, no live API',async()=>{
 for(const players of [[],[p],[p,{...p,nick:'Bravo',elo:1900}]]){
  const bytes=Buffer.from(await render({players},'ru',tr))
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16),640)
  assert.equal(bytes.readUInt32BE(20),players.length===1?700:players.length===2?760:300)
 }
})
test('serverless original data source uses real provider 429 cooldown and no further GET',async()=>{
 await kv.set('faceit:api:v1','fixture')
 let gets=0
 api.http=async()=>{gets++;return {status:429,headers:{get:()=> '120'}}}
 const s=source(tr)
 assert.match((await s.load('Alpha')).error,/Лимит FACEIT API/)
 assert.match((await source(tr).load('Bravo')).error,/Лимит FACEIT API/)
 assert.equal(gets,1)
})
test('original controller refuses other bots, shared state is isolated',async()=>{
 api.getMe=async()=>({username:'UnrelatedBot'})
 await assert.rejects(runOriginal(privateMessage('/menu'),ctx()),/Original only/)
 assert.equal(calls.length,0)
 await kv.set('lab:prefs:7',{nick:'Existing'})
 assert.equal(await storage.get('player:7'),undefined)
})

test('feedback follows old confirmed flow and sends only once to configured owner',async()=>{
 await storage.set('report-access',JSON.stringify({owner:'99'}))
 await runOriginal(privateMessage('/start feedback'),ctx())
 assert.match(screen().text,/Что улучшить/)
 await runOriginal(privateMessage('Пожелание',2),ctx())
 const btn=screen().reply_markup.inline_keyboard[0][0]
 await runOriginal(tap({id:7,type:'private'},100,btn.callback_data),ctx())
 assert.equal(calls.filter(c=>c.chat_id==='99').length,1)
 assert.equal(calls.find(c=>c.chat_id==='99').text,'💬 FACEIT Squad · Фидбек\n\nПожелание')
 await runOriginal(tap({id:7,type:'private'},100,btn.callback_data),ctx())
 assert.equal(calls.filter(c=>c.chat_id==='99').length,1)
})
test('privacy confirms and deletes only own migrated user data and roster membership',async()=>{
 await storage.set('player:7','Alpha');await storage.set('player:8','Bravo')
 await storage.set('team:-10',JSON.stringify({'7':'Alpha','8':'Bravo'}))
 await kv.set('lab:prefs:7',{nick:'Previously saved'})
 let token=await storage.confirm(7)
 assert.equal(await storage.confirm(8,token),false)
 assert.equal(await storage.confirm(7,token),true)
 assert.equal(await storage.get('player:7'),undefined)
 assert.equal(await storage.get('player:8'),'Bravo')
 assert.deepEqual(JSON.parse(await storage.get('team:-10')),{'8':'Bravo'})
 assert.deepEqual(await kv.get('lab:prefs:7'),{nick:'Previously saved'})
})
test('weekly recap is opt-in, after local Sunday 20:00, one message, no stale ranking',async()=>{
 const {publishWeekly}=await import('../../tgcloud/lib/original/weekly.js')
 const dep={store:storage,load:async n=>({...p,nick:n}),api:async(method,body)=>calls.push({method,...body})}
 await storage.set('team:-10',JSON.stringify({'7':'Alpha'}))
 await storage.set('weekly:-10',JSON.stringify({zone:'Europe/Samara',enabled:true,lang:'ru'}))
 const now=Date.parse('2026-12-27T16:01:00Z')
 await publishWeekly(-10,dep,now);await publishWeekly(-10,dep,now)
 assert.equal(calls.length,1);assert.match(calls[0].text,/Alpha/)
 await storage.set('weekly:-10',JSON.stringify({zone:'Europe/Samara',enabled:true,lang:'ru'}))
 await publishWeekly(-10,{...dep,load:async n=>({...p,nick:n,staleAt:1})},now)
 assert.equal(calls.length,1)
})

test('actual Telegram entry points use Original only with local migration switch',async()=>{
 const {default:message}=await import('../../tgcloud/handlers/message.js')
 const {default:callback}=await import('../../tgcloud/handlers/callback_query.js')
 const {default:channel}=await import('../../tgcloud/handlers/channel_post.js')
 await kv.set('original:mode',true)
 await message(privateMessage('/menu').message)
 assert.ok(screen().reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='d:7:guide'))
 const c={id:-10,type:'supergroup'}
 await message(groupMessage('/menu').message)
 const id=calls.filter(x=>x.method==='sendMessage').at(-1).message_id
 // The send mock does not expose the generated id in its call, so read the persisted shared screen.
 const shared=JSON.parse(await storage.get('shared:-10'))
 await storage.set('player:7','Alpha')
 await callback(tap(c,id??shared.msg,'d:0:gtop').callback_query)
 assert.equal(queued[0].name,'originalGroupCard')
 const {default:worker}=await import('../../tgcloud/tasks/originalGroupCard.js')
 await worker(queued[0].input)
 assert.match(screen().text,/Топ чата/)
 calls.length=0
 await channel({chat:{id:-22,type:'channel'},message_id:4,text:'Ordinary channel post'})
 assert.equal(calls.length,0)
})
test('analytics is visible only to configured owner and protected, no live provider calls',async()=>{
 await storage.set('report-access',JSON.stringify({owner:'7'}))
 await runOriginal(privateMessage('/menu'),ctx())
 assert.ok(screen().reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='report:open'))
 calls.length=0
 await runOriginal(tap({id:8,type:'private'},100,'report:open',8),ctx())
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,0)
 calls.length=0
 await runOriginal(tap({id:7,type:'private'},100,'report:open',7),ctx())
 assert.equal(screen().protect_content,true)
 assert.match(screen().text,/Пользователи/)
})

test('retired Stories and giveaway buttons have no active entry points',async()=>{
 await storage.set('report-access',JSON.stringify({owner:'7'}))
 await runOriginal(privateMessage('/menu'),ctx())
 assert.doesNotMatch(JSON.stringify(screen().reply_markup),/story_|give:|В историю|Розыгрыш/)
 await runOriginal(tap({id:7,type:'private'},100,'report:open',7),ctx())
 assert.doesNotMatch(JSON.stringify(screen().reply_markup),/give:|Розыгрыш/)
 for(const action of ['story_0123456789ab','give:list']){
  calls.length=0
  await runOriginal(tap({id:7,type:'private'},100,action,7),ctx())
  assert.equal(calls.length,1);assert.equal(calls[0].method,'answerCallbackQuery')
 }
})
test('original sharing uses a public-safe inline file, goal photos are never cached publicly',async()=>{
 const {shareMarkup,saveSharedPhoto,originalInline}=await import('../../tgcloud/lib/original/sharing.js')
 const u={id:7,language_code:'ru'}
 const ordinary={players:[p]},goal={players:[{...p,goal:2000}]}
 const a=await shareMarkup(ordinary,{inline_keyboard:[]},u,storage)
 const b=await shareMarkup(goal,{inline_keyboard:[]},u,storage)
 await saveSharedPhoto(u,a.token,ordinary,{photo:[{file_id:'PUBLIC_FIXTURE'}]})
 await saveSharedPhoto(u,b.token,goal,{photo:[{file_id:'PRIVATE_FIXTURE'}]})
 api.answerInlineQuery=async v=>calls.push(v)
 await originalInline({id:'i',from:u,query:'card '+a.token},tr)
 assert.equal(screen().results[0].photo_file_id,'PUBLIC_FIXTURE')
 await originalInline({id:'i',from:u,query:'card '+b.token},tr)
 assert.equal(screen().results.length,0)
 await originalInline({id:'i',from:{id:8},query:'card '+a.token},tr)
 assert.equal(screen().results.length,0)
 assert.doesNotMatch(JSON.stringify(a.markup),/story_|В историю/)
})
test('rate-limit stale data is marked and old snapshot remains usable',async()=>{
 const old={...p,asOf:Date.now()-86400000,playerId:'fixture'}
 await kv.set('original:profile:alpha',old)
 await kv.set('faceit:api:v1','fixture')
 api.http=async()=>({status:429,headers:{get:()=> '120'}})
 const result=await source(tr).load('Alpha')
 assert.equal(result.staleAt,old.asOf)
 assert.match(result.warning,/Лимит FACEIT API/)
})
test('owner alert is opt-in and at most once in thirty minutes',async()=>{
 const {alertCheck}=await import('../../tgcloud/lib/original/analytics.js')
 const now=Date.now(),id=now.toString(36)+'-x'
 await kv.set('diag:v1:'+id,Array.from({length:5},()=>({requestId:id,event:'error',elapsedMs:0})))
 await storage.set('report-access',JSON.stringify({owner:'7'}))
 assert.equal(await alertCheck(storage,now),false)
 await storage.set('report-access',JSON.stringify({owner:'7',alerts:'ru'}))
 assert.equal(await alertCheck(storage,now),true)
 assert.equal(await alertCheck(storage,now+1000),false)
 assert.equal(calls.filter(c=>c.method==='sendMessage').length,1)
})

test('chat integration is clear and separate from the channel onboarding instructions in both languages',async()=>{
 for(const language_code of ['ru','en']){
  const chat={id:7,type:'private'},from={id:7,language_code}
  await runOriginal({message:{chat,from,message_id:7,text:'/menu'}},ctx())
  const main=screen(),button=main.reply_markup.inline_keyboard.flat().find(b=>b.callback_data==='d:7:guide')
  assert.equal(button.text,language_code==='ru'?'👥  Интеграция в чат':'👥  Chat integration')
  await runOriginal({callback_query:{id:'q',from,message:{chat,message_id:101},data:button.callback_data}},ctx())
  let shown=screen()
  assert.ok(shown.reply_markup.inline_keyboard.flat().some(b=>b.url?.endsWith('startgroup=squad')))
  assert.match(shown.media?.caption??shown.text,/menu@FaceitOriginalBot/)
  const channel=shown.reply_markup.inline_keyboard.flat().find(b=>b.callback_data==='d:7:guidechannel')
  assert.ok(channel)
  await runOriginal({callback_query:{id:'q',from,message:{chat,message_id:101},data:channel.callback_data}},ctx())
  shown=screen()
  assert.match(shown.media?.caption??shown.text,/\/profile[\s\S]*\/compare/)
  assert.ok(shown.reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='d:7:guide'))
 }
})

test('form card shows match count on image and no repeated caption; stale data remains marked',async()=>{
 await storage.set('player:7','Alpha')
 await runOriginal(privateMessage('/menu'),ctx())
 const chat={id:7,type:'private'}
 await runOriginal(tap(chat,101,'d:7:form'),ctx())
 let result=screen()
 assert.equal(result.method,'editMessageMedia')
 assert.equal(result.media.caption,'')
 const stale=Object.assign([...games],{staleAt:Date.now()-86400000,warning:'Лимит FACEIT API. Попробуйте позже.'})
 await runOriginal(tap(chat,101,'d:7:form'),{...ctx(),source:{load:async n=>({...p,nick:n}),games:async()=>stale}})
 result=screen()
 assert.match(result.media.caption,/Сохранённые данные/)
 assert.match(result.media.caption,/Лимит FACEIT API/)
 assert.doesNotMatch(result.media.caption,/Alpha · Форма/)
})

test('the expanded career details button is labelled Play style in both languages',async()=>{
 await storage.set('player:7','Alpha')
 for(const language_code of ['ru','en']){
  const chat={id:7,type:'private'},from={id:7,language_code}
  await runOriginal({callback_query:{id:'q',from,message:{chat,message_id:101},data:'d:7:mine'}},ctx())
  const button=screen().reply_markup.inline_keyboard.flat().find(b=>b.callback_data==='d:7:details:Alpha')
  assert.equal(button.text,language_code==='ru'?'📊 Стиль игры':'📊 Play style')
  await runOriginal({callback_query:{id:'q',from,message:{chat,message_id:101},data:button.callback_data}},ctx())
  assert.ok(screen().reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='d:7:badges:Alpha'))
 }
})

test('original high quality cover ships as JPEG rather than a pixel-art redraw',async()=>{
 await storage.set('player:7','Alpha')
 await runOriginal(privateMessage('/menu'),ctx())
 const photo=screen().photo
 assert.equal(photo.options.type,'image/jpeg')
 assert.equal(photo.bytes[0],255);assert.equal(photo.bytes[1],216)
 assert.ok(photo.bytes.length>100000)
})
test('real map artwork is fetched only once, cached, and rendered behind the stats',async()=>{
 const {readFileSync}=await import('node:fs')
 const {mapArt}=await import('../../tgcloud/lib/original/map-art.js')
 const buf=readFileSync(new URL('./fixtures/map-example.jpg',import.meta.url))
 const url='https://assets.faceit-cdn.net/maps/example.jpg'
 let requests=0
 api.http=async(input)=>{assert.equal(input,url);requests++;return {ok:true,url,headers:{get:k=>k==='content-type'?'image/jpeg':k==='content-length'?String(buf.length):k==='cache-control'?'max-age=86400':null},body:(async function*(){yield buf})()}}
 const row={title:'Mirage',map:'mirage',image:url,matches:20,wins:11,kd:'1.2',adr:'80',hs:'42%',wr:'55%',rate:55}
 const a=await mapArt(row,tr),b=await mapArt(row,tr)
 assert.ok(a.rgb.length===352*96*3)
 assert.deepEqual(a,b);assert.equal(requests,1)
 const png=Buffer.from(await render({players:[{nick:'Alpha',mapView:{rows:[row],selected:0,total:1,count:20,extra:[]}}]},'ru',tr))
 assert.equal(png[25],2)
 assert.equal(requests,1)
 const fallback=await mapArt({...row,image:'https://example.net/map.jpg'},tr)
 assert.equal(fallback,null);assert.equal(requests,1)
})

test('owner can use one-time private link; wrong token or other chat cannot bind',async()=>{
 const token='a'.repeat(48),other='b'.repeat(48)
 await kv.set('original:owner-bind',{token,expires:Date.now()+600000})
 await runOriginal(groupMessage('/start owner_'+token),ctx())
 assert.equal(await storage.get('report-access'),undefined)
 await runOriginal(privateMessage('/start owner_'+other),ctx())
 assert.equal(await storage.get('report-access'),undefined)
 await runOriginal(privateMessage('/start owner_'+token),ctx())
 assert.deepEqual(JSON.parse(await storage.get('report-access')),{owner:'7'})
 assert.equal(await kv.get('original:owner-bind'),null)
 await runOriginal({message:{chat:{id:8,type:'private'},from:{id:8,language_code:'ru'},message_id:4,text:'/start owner_'+token}},ctx())
 assert.deepEqual(JSON.parse(await storage.get('report-access')),{owner:'7'})
})

test('play style progress bars represent actual percentages, missing and per-round metrics stay neutral',async()=>{
 const {inflateSync}=await import('node:zlib')
 const card=Buffer.from(await render({players:[{...p,screen:'details',career:{rounds:1000,entry:250,first:125,sniper:180,blind:1000,solo:0,soloWins:0,pair:10,pairWins:4,flashes:10,success:10}}]},'ru',tr))
 const idat=[];for(let i=8;i<card.length;){const n=card.readUInt32BE(i);if(card.toString('ascii',i+4,i+8)==='IDAT')idat.push(card.subarray(i+8,i+8+n));i+=12+n}
 const pixels=inflateSync(Buffer.concat(idat))
 assert.equal(card[25],2)
 const sample=(x,y)=>{const k=y*1921+1+3*x;return pixels[k]*65536+pixels[k+1]*256+pixels[k+2]}
 // 25% of 568 pixels, 50%, no data, and 100%.
 assert.equal(sample(34,370),0xff6726);assert.equal(sample(175,370),0xff6726);assert.equal(sample(176,370),0x303a4b)
 assert.equal(sample(317,415),0xff6726);assert.equal(sample(318,415),0x303a4b)
 assert.equal(sample(34,460),0x303a4b);assert.equal(sample(601,550),0xff6726)
 assert.notEqual(sample(34,595),0xff6726)
})

test('comparison uses full resolution non-pixelated original hero background',async()=>{
 const {highQualityHero}=await import('../../tgcloud/lib/original/hero-hi.js')
 const art=highQualityHero()
 assert.equal(art.w,640);assert.equal(art.h,256)
 assert.ok(new Set(art.rgb).size>100)
 const png=Buffer.from(await render({players:[p,{...p,nick:'Bravo'}]},'ru',tr))
 assert.equal(png[25],2)
})

test('one visible personal card across menu, navigation, nickname input, and safe replacement',async()=>{
 const live=new Map(),deleted=[];let serial=1000
 for(const method of ['sendPhoto','sendMessage'])api[method]=async body=>{const message_id=++serial;live.set(message_id,{message_id,chat:{id:body.chat_id},photo:method==='sendPhoto'?[{}]:undefined});calls.push({method,...body,message_id});return live.get(message_id)}
 for(const method of ['editMessageMedia','editMessageText','editMessageCaption'])api[method]=async body=>{const prior=live.get(body.message_id);if(!prior)throw Object.assign(Error('message to edit not found'),{code:400});const next={...prior,photo:method==='editMessageMedia'?[{}]:prior.photo};live.set(body.message_id,next);calls.push({method,...body});return next}
 api.deleteMessage=async data=>{deleted.push(data.message_id);live.delete(data.message_id)}
 await storage.set('player:7','Alpha')
 await runOriginal(privateMessage('/menu',10),ctx())
 let current=JSON.parse(await storage.get('screen:7')).msg
 assert.ok(deleted.includes(10));assert.equal(live.size,1)
 await runOriginal(privateMessage('/menu',11),ctx())
 assert.ok(deleted.includes(current));assert.equal(live.size,1)
 current=JSON.parse(await storage.get('screen:7')).msg
 const chat={id:7,type:'private'}
 await runOriginal(tap(chat,current,'d:7:compare'),ctx())
 await runOriginal(tap(chat,current,'d:7:pair'),ctx())
 await runOriginal(privateMessage('Alpha Bravo',12),ctx())
 assert.ok(deleted.includes(12));assert.equal(live.size,1)
 assert.equal(JSON.parse(await storage.get('screen:7')).msg,current)
 // If the Telegram edit is not deliverable, post exactly once and retire the original screen.
 api.editMessageMedia=async()=>{throw Object.assign(Error('message to edit not found'),{code:400})}
 await runOriginal(tap(chat,current,'d:7:mine'),ctx())
 assert.ok(deleted.includes(current));assert.equal(live.size,1)
 current=JSON.parse(await storage.get('screen:7')).msg
 const count=serial
 api.editMessageMedia=async()=>{throw Error('timeout')}
 await assert.rejects(runOriginal(tap(chat,current,'d:7:mine'),ctx()),/processing failed/)
 assert.equal(serial,count);assert.equal(live.size,1)
})

test('group leaderboard keyboard stays shared; each personal panel offers only the correct action',async()=>{
 await storage.set('player:7','Alpha');await storage.set('player:8','Bravo')
 await storage.set('team:-10',JSON.stringify({'7':'Alpha'}))
 await runOriginal(groupMessage('/menu'),ctx())
 const state=JSON.parse(await storage.get('shared:-10'))
 await runOriginal(tap(group,state.msg,'d:0:top'),ctx())
 const board=calls.findLast(x=>x.chat_id===-10&&x.reply_markup)
 const actions=board.reply_markup.inline_keyboard.flat().map(b=>b.callback_data)
 assert.ok(actions.includes('d:0:member'));assert.ok(!actions.includes('d:0:join'));assert.ok(!actions.includes('d:0:leave'))
 calls.length=0
 await runOriginal(tap(group,state.msg,'d:0:member',7),ctx())
 const p7=calls.find(x=>x.chat_id===7&&x.method==='sendMessage')
 const s7=JSON.parse(await storage.get('draft:rank:7'))
 const leave=p7.reply_markup.inline_keyboard[0][0]
 assert.equal(leave.text,'Выйти из рейтинга');assert.match(leave.callback_data,/:leave$/)
 assert.ok(!calls.some(x=>x.chat_id===-10))
 calls.length=0
 await runOriginal(tap(group,state.msg,'d:0:member',8),ctx())
 const p8=calls.find(x=>x.chat_id===8&&x.method==='sendMessage')
 const s8=JSON.parse(await storage.get('draft:rank:8'))
 const join=p8.reply_markup.inline_keyboard[0][0]
 assert.match(join.text,/Участвовать/);assert.match(join.callback_data,/:join$/)
 assert.ok(!calls.some(x=>x.chat_id===-10))
 calls.length=0
 await runOriginal(tap({id:8,type:'private'},s8.msg,leave.callback_data,8),ctx())
 assert.deepEqual(JSON.parse(await storage.get('team:-10')),{'7':'Alpha'})
 assert.ok(calls.some(x=>x.method==='answerCallbackQuery'&&x.show_alert))
 await runOriginal(tap({id:8,type:'private'},s8.msg,join.callback_data,8),ctx())
 assert.deepEqual(JSON.parse(await storage.get('team:-10')),{'7':'Alpha','8':'Bravo'})
 assert.equal(calls.findLast(x=>x.chat_id===8&&x.method==='editMessageText').reply_markup.inline_keyboard[0][0].text,'Выйти из рейтинга')
 await runOriginal(tap({id:7,type:'private'},s7.msg,leave.callback_data,7),ctx())
 assert.deepEqual(JSON.parse(await storage.get('team:-10')),{'8':'Bravo'})
 assert.match(calls.findLast(x=>x.chat_id===7&&x.method==='editMessageText').reply_markup.inline_keyboard[0][0].text,/Участвовать/)
 assert.equal(await storage.get('screen:7'),undefined)
 assert.equal(JSON.parse(await storage.get('shared:-10')).msg,state.msg)
})

test('map regular image is preferred, thumb keeps true aspect and caches safely with small fallback',async()=>{
 const {mapArt}=await import('../../tgcloud/lib/original/map-art.js'),{readFileSync}=await import('node:fs');const buf=readFileSync(new URL('./fixtures/map-example.jpg',import.meta.url));let urls=[];const large='https://assets.faceit-cdn.net/maps/large.jpg',small='https://assets.faceit-cdn.net/maps/small.jpg';api.http=async url=>{urls.push(url);return url===large?{ok:false}:{ok:true,url,headers:{get:k=>k==='content-type'?'image/jpeg':k==='cache-control'?'max-age=86400':null},body:(async function*(){yield buf})()}};const row={map:'Mirage',image:large,imageSmall:small};const a=await mapArt(row,tr,'thumb'),b=await mapArt(row,tr,'thumb');assert.equal(a.w,160);assert.equal(a.h,96);assert.deepEqual(a,b);assert.deepEqual(urls,[large,small]);
});

test('larger regular JPEG decodes for maps only, detail is cached intact across chunks',async()=>{
 const {mapArt}=await import('../../tgcloud/lib/original/map-art.js'),{decode}=await import('../../tgcloud/lib/jpeg.js'),{readFileSync}=await import('node:fs');const buf=readFileSync(new URL('./fixtures/map-regular-demo.jpg',import.meta.url));assert.throws(()=>decode(buf));assert.equal(decode(buf,{map:true}).width,800);let count=0;const url='https://assets.faceit-cdn.net/maps/real-size.jpg';api.http=async x=>{assert.equal(x,url);count++;return {ok:true,url,headers:{get:k=>k==='content-type'?'image/jpeg':k==='cache-control'?'max-age=86400':null},body:(async function*(){yield buf})()}};const row={map:'Ancient',image:url,imageSmall:'https://assets.faceit-cdn.net/maps/small.jpg'};const a=await mapArt(row,tr),b=await mapArt(row,tr);assert.equal(a.w,352);assert.equal(a.h,96);assert.deepEqual(a,b);assert.equal(count,1);assert.ok([...values.values()].filter(x=>typeof x==='string').every(x=>x.length<=62000));
});

test('group shared menu exposes all six Russian controls, missing nick never calls FACEIT',async()=>{
 await runOriginal(groupMessage('/menu'),ctx())
 const state=JSON.parse(await storage.get('shared:-10'))
 const menu=calls.find(x=>x.method==='sendMessage')
 const keys=menu.reply_markup.inline_keyboard.flat().map(b=>b.callback_data)
 for(const op of ['gmine','gform','gmaps','gbadges','gcompare','gtop'])assert.ok(keys.includes('d:0:'+op))
 const source={load:()=>assert.fail('missing nick lookup'),games:()=>assert.fail('missing nick history')}
 for(const op of ['gmine','gform','gmaps','gbadges','gcompare','gtop']){
  calls.length=0;await runOriginal(tap(group,state.msg,'d:0:'+op),{...ctx(),source})
  assert.equal(calls.length,1);assert.match(calls[0].text,/Сначала введите свой ник/);assert.equal(calls[0].show_alert,true)
 }
 calls.length=0
 await runOriginal(groupMessage('Мой профиль',52),{...ctx(),source})
 assert.equal(calls.length,1);assert.equal(calls[0].method,'sendMessage');assert.match(calls[0].text,/Сначала введите свой ник/)
 assert.match(calls[0].reply_markup.inline_keyboard[0][0].url,/go_profile/)
})

test('personal cards publish directly in group, only caller controls card and commands are deleted after photo',async()=>{
 await storage.set('player:7','Alpha');await storage.set('player:8','Bravo')
 await storage.set('goal:7',JSON.stringify({nick:'Alpha',elo:9999}))
 await storage.set('prefs:7',JSON.stringify({theme:'neon',favorites:['SecretFavorite']}))
 await runOriginal(groupMessage('/menu',10),ctx())
 const shared=JSON.parse(await storage.get('shared:-10'))
 calls.length=0
 await runOriginal(tap(group,shared.msg,'d:0:gmine',7),ctx())
 const first=calls.find(x=>x.method==='sendMessage')
 assert.equal(first.chat_id,-10);assert.equal(first.text,'⏳ Готовлю карточку…');assert.ok(!calls.some(x=>x.method==='editMessageMedia'||x.method==='deleteMessage'))
 const initial=await upgrade()
 assert.ok(initial.media.media.bytes)
 const stateKey=[...values.keys()].find(k=>k.startsWith('original:state:draft:group:-10:7:'))
 const mid=Number(stateKey.split(':').at(-1))
 const form=initial.reply_markup.inline_keyboard.flat().find(b=>b.callback_data==='g:7:form')
 assert.ok(form)
 calls.length=0
 await runOriginal(tap(group,mid,form.callback_data,8),ctx());assert.equal(calls.length,1);assert.equal(calls[0].show_alert,true)
 calls.length=0
 const next=tap(group,mid,form.callback_data,7)
 next.callback_query.message.photo=[{}]
 await runOriginal(next,ctx())
 assert.ok(calls.some(x=>x.method==='editMessageCaption'))
 await upgrade()
 const edited=calls.find(x=>x.method==='editMessageMedia')
 assert.equal(edited.message_id,mid);assert.deepEqual(edited.reply_markup.inline_keyboard[0].map(b=>b.text),['✓ 20','50','100'])
 calls.length=0
 await runOriginal(tap(group,shared.msg,'d:0:gmine',8),ctx())
 assert.ok(calls.some(x=>x.method==='sendMessage'))
 assert.ok(!calls.some(x=>x.method==='editMessageMedia'||x.method==='deleteMessage'))
 assert.equal(JSON.parse(await storage.get('shared:-10')).msg,shared.msg)
 calls.length=0
 await upgrade()
 const msg=groupMessage('Мои достижения',77);msg.message.is_topic_message=true;msg.message.message_thread_id=12
 await runOriginal(msg,ctx())
 await upgrade()
 const photoIndex=calls.findIndex(x=>x.method==='sendMessage'),del=calls.findIndex(x=>x.method==='deleteMessage')
 assert.ok(photoIndex>=0&&del>photoIndex);assert.equal(calls[photoIndex].message_thread_id,12);assert.equal(calls[del].message_id,77)
 calls.length=0
 await runOriginal(groupMessage('/maps',78),ctx());await upgrade();assert.ok(calls.some(x=>x.method==='sendMessage'));assert.equal(calls.find(x=>x.method==='deleteMessage').message_id,78)
 assert.deepEqual(JSON.parse(await storage.get('goal:7')),{nick:'Alpha',elo:9999})
 assert.deepEqual(JSON.parse(await storage.get('prefs:7')),{theme:'neon',favorites:['SecretFavorite']})
})

test('reply to friend resolves trusted Telegram ID, not arbitrary source text; missing friend and spoofed source do not look up',async()=>{
 await storage.set('player:7','Alpha');await storage.set('player:8','Bravo')
 await storage.set('team:-10',JSON.stringify({'8':'Bravo'}))
 const lookups=[]
 const dep={...ctx(),source:{...ctx().source,load:async n=>{lookups.push(n);return {...p,nick:n}}}}
 const source={chat:group,from:{id:8},message_id:5,text:'Это обычное сообщение, а не ник'}
 for(const text of ['Показать профиль','/profile@FaceitOriginalBot','Сравнить','/compare']){
  calls.length=0;lookups.length=0
  const msg=groupMessage(text,6);msg.message.reply_to_message=source
  await runOriginal(msg,dep)
  assert.deepEqual(lookups,/сравнить|compare/i.test(text)?['Alpha','Bravo']:['Bravo'])
  const shot=calls.find(x=>x.method==='sendMessage');assert.ok(shot);await upgrade()
  assert.deepEqual(shot.reply_parameters,{message_id:5,allow_sending_without_reply:false})
  assert.deepEqual(calls.filter(x=>x.method==='deleteMessage').map(x=>x.message_id),[6])
 }
 for(const changed of [{...source,from:{id:99}},{...source,forward_origin:{type:'user'}},{...source,sender_chat:{id:-999}},{...source,from:{id:99,is_bot:true}},{...source,chat:{id:-99,type:'supergroup'}}]){
  calls.length=0;lookups.length=0
  const msg=groupMessage('Показать профиль',7);msg.message.reply_to_message=changed
  await runOriginal(msg,dep);assert.equal(lookups.length,0);assert.ok(!calls.some(x=>x.method==='deleteMessage'||x.method==='sendPhoto'))
 }
 for(const text of ['как сохранить мой профиль?','просто сообщение','/myprofile@OtherBot','/constructor']){
  calls.length=0;lookups.length=0;await runOriginal(groupMessage(text),dep);assert.equal(lookups.length,0);assert.equal(calls.length,0)
 }
 // An explicit legacy nickname reply still works when no author is available.
 calls.length=0;lookups.length=0
 const msg=groupMessage('/profile',8);msg.message.reply_to_message={chat:group,message_id:7,text:'Bravo'}
 await runOriginal(msg,dep);assert.deepEqual(lookups,['Bravo']);assert.ok(calls.some(x=>x.method==='sendPhoto'))
})

test('comparison chooser is scoped to caller, lists only current group roster and cleans original command only after comparison',async()=>{
 await storage.set('player:7','Alpha');await storage.set('player:8','Bravo')
 await storage.set('team:-10',JSON.stringify({'7':'Alpha','8':'Bravo','9':'Charlie'}))
 await storage.set('team:-20',JSON.stringify({'12':'Foreign'}))
 calls.length=0
 await runOriginal(groupMessage('Сравнение',100),ctx())
 const chooser=calls.find(x=>x.method==='sendMessage')
 assert.ok(chooser)
 assert.deepEqual(chooser.reply_markup.inline_keyboard.flat().filter(b=>b.callback_data).map(b=>b.text),['Bravo','Charlie'])
 assert.ok(!calls.some(x=>x.method==='deleteMessage'))
 const key=[...values.keys()].find(k=>k.startsWith('original:state:draft:group:-10:7:'))
 const mid=Number(key.split(':').at(-1))
 calls.length=0
 await runOriginal(tap(group,mid,'g:7:vs:8',8),ctx());assert.equal(calls.length,1);assert.equal(calls[0].show_alert,true)
 calls.length=0
 await runOriginal(tap(group,mid,'g:7:vs:12',7),ctx());assert.equal(calls.length,1);assert.equal(calls[0].show_alert,true)
 calls.length=0
 await runOriginal(tap(group,mid,'g:7:vs:8',7),ctx())
 await upgrade()
 const photo=calls.findIndex(x=>x.method==='editMessageMedia'),del=calls.findIndex(x=>x.method==='deleteMessage')
 assert.ok(photo>=0&&del>photo);assert.equal(calls[del].message_id,100)
 assert.match(calls[photo].media.caption,/Alpha VS Bravo/)
 assert.deepEqual(JSON.parse(await storage.get('team:-10')),{'7':'Alpha','8':'Bravo','9':'Charlie'})
 assert.equal(await storage.get('draft:group:-10:7:'+mid),undefined)
})

test('group card failures retain invoking command and no duplicate on Telegram timeout; no deletion scope escalation',async()=>{
 await storage.set('player:7','Alpha')
 const msg=groupMessage('/myprofile',66)
 calls.length=0
 await runOriginal(msg,{...ctx(),source:{...ctx().source,load:async()=>({error:'Лимит FACEIT API. Попробуйте позже.'})}})
 assert.ok(calls.some(x=>/Лимит FACEIT API/.test(x.text)));assert.ok(!calls.some(x=>x.method==='deleteMessage'))
 assert.equal(queued.shift().input.watch,true)
 calls.length=0
 // No confirmed Telegram message means no upload, cleanup, or second send.
 for(const result of [undefined,true,{message_id:7},{chat:{id:-20},message_id:8},{chat:group,message_id:66}]){
  await assert.rejects(runOriginal(msg,{...ctx(),api:async(method,body)=>{calls.push({method,...body});return result}}))
  assert.deepEqual(calls.map(x=>x.method),['sendMessage'])
  assert.equal(queued.length,0)
  calls.length=0
 }
 await runOriginal(msg,ctx())
 api.editMessageMedia=async body=>{calls.push({method:'editMessageMedia',...body});throw Error('timeout')}
 await upgrade()
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','editMessageMedia','editMessageText'])
 calls.length=0
 api.editMessageMedia=async body=>{calls.push({method:'editMessageMedia',...body});return {chat:group,message_id:body.message_id,photo:[{file_id:'fixture'}]}}
 api.deleteMessage=async body=>{calls.push({method:'deleteMessage',...body});throw {code:403}}
 await runOriginal(msg,ctx())
 await upgrade()
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','editMessageMedia','deleteMessage'])
 assert.equal(calls.at(-1).message_id,66)
})

test('actual Telegram handlers render group cards from warm cache, without HTTP',async()=>{
 const {default:message}=await import('../../tgcloud/handlers/message.js')
 const {default:callback}=await import('../../tgcloud/handlers/callback_query.js')
 const {default:worker}=await import('../../tgcloud/tasks/originalGroupCard.js')
 await kv.set('original:mode',true)
 await storage.set('player:7','Alpha')
 await kv.set('original:profile:alpha',{...p,asOf:Date.now(),playerId:'fixture-alpha'})
 await cache.set('lab:form2:100:fixture-alpha',Array.from({length:100},()=>games[0]))
 api.http=()=>assert.fail('real HTTP is prohibited')
 await message(groupMessage('/menu').message)
 const shared=JSON.parse(await storage.get('shared:-10'))
 calls.length=0
 await callback(tap(group,shared.msg,'d:0:gform').callback_query)
 await worker(queued.shift().input)
 assert.ok(calls.some(x=>x.method==='sendMessage'));await upgrade()
 let mid=Number([...values.keys()].find(k=>k.startsWith('original:state:draft:group:-10:7:')).split(':').at(-1))
 calls.length=0
 await callback({...tap(group,mid,'g:7:formc').callback_query,id:'q2'})
 await worker(queued.shift().input)
 await upgrade()
 const shot=calls.find(x=>x.method==='editMessageMedia');assert.equal(shot.message_id,mid)
 assert.deepEqual(shot.reply_markup.inline_keyboard[0].map(b=>b.text),['20','✓ 50','100'])
 calls.length=0
 await message(groupMessage('/myprofile',79).message)
 await worker(queued.shift().input)
 assert.ok(calls.some(x=>x.method==='sendMessage'));await upgrade();assert.deepEqual(calls.filter(x=>x.method==='deleteMessage').map(x=>x.message_id),[79])
})

test('group history rate limit surfaces safe localized notice, preserves input and never repeats request',async()=>{
 await storage.set('player:7','Alpha')
 let trips=0
 const msg=groupMessage('Моя форма',99)
 msg.message.is_topic_message=true;msg.message.message_thread_id=12
 await runOriginal(msg,{...ctx(),source:{...ctx().source,games:async()=>{trips++;throw Error('limit')}}})
 assert.equal(trips,1);assert.equal(calls[0].message_thread_id,12);assert.ok(calls.some(x=>x.method==='editMessageText'&&/Лимит FACEIT API/.test(x.text)))
 assert.ok(!calls.some(x=>x.method==='deleteMessage'))
})

test('explicit legacy nickname-text reply works even for a human author with a different saved nickname',async()=>{
 await storage.set('player:8','Author')
 const names=[]
 const msg=groupMessage('/compare_nicks',99)
 msg.message.reply_to_message={chat:group,from:{id:8},message_id:4,text:'Alpha Bravo'}
 await runOriginal(msg,{...ctx(),source:{...ctx().source,load:async n=>{names.push(n);return {...p,nick:n}}}})
 assert.deepEqual(names,['Alpha','Bravo']);assert.ok(calls.some(x=>x.method==='sendPhoto'))
 assert.deepEqual(calls.filter(x=>x.method==='deleteMessage').map(x=>x.message_id),[99])
})

test('actual release task and Telegram callback use verified group once, menu is preserved and only group admin opts out',async()=>{
 const {default:task}=await import('../../tgcloud/tasks/originalReleasePage.js')
 const {default:callback}=await import('../../tgcloud/handlers/callback_query.js')
 await kv.set('original:mode',true)
 api.getMe=async()=>({username:'FaceitOriginalBot',id:123})
 api.getChat=async({chat_id})=>({id:chat_id,type:'supergroup'})
 api.getChatMember=async()=>({user:{id:123},status:'member'})
 api.getChatAdministrators=async()=>[{user:{id:7},status:'creator'}]
 await runOriginal(groupMessage('/menu'),ctx())
 const shared=JSON.parse(await storage.get('shared:-10'))
 calls.length=0
 const preview=await task({version:'1.3.0',mode:'preview'})
 assert.equal(preview.eligible,1);assert.equal(calls.length,0)
 const posted=await task({version:'1.3.0',mode:'send'})
 assert.equal(posted.sent,1);assert.equal(calls.filter(x=>x.method==='sendMessage').length,1)
 const record=await kv.get('original:release-announcement:1.3.0:-10')
 assert.equal(record.status,'sent')
 await task({version:'1.3.0',mode:'send'});assert.equal(calls.filter(x=>x.method==='sendMessage').length,1)
 calls.length=0
 await callback(tap(group,record.message,'a:1.3.0:menu',8).callback_query)
 assert.ok(calls.some(x=>x.method==='editMessageText'&&x.message_id===shared.msg))
 assert.ok(!calls.some(x=>x.method==='deleteMessage'))
 calls.length=0
 await callback(tap(group,record.message,'a:1.3.0:off',8).callback_query)
 assert.equal(await storage.get('announce:-10'),undefined)
 assert.equal(calls.find(x=>x.method==='answerCallbackQuery').show_alert,true)
 await callback(tap(group,record.message,'a:1.3.0:off',7).callback_query)
 assert.equal(await storage.get('announce:-10'),'off')
 await callback(tap(group,shared.msg,'d:0:announceon',7).callback_query)
 assert.equal(await storage.get('announce:-10'),'on')
})

test('private saved nickname is never disclosed by friend reply without matching opt-in in this exact group',async()=>{
 await storage.set('player:7','Alpha')
 await storage.set('player:8','PrivateBravo')
 await storage.set('team:-20',JSON.stringify({'8':'PrivateBravo'}))
 const msg=groupMessage('Показать профиль',88)
 msg.message.reply_to_message={chat:group,from:{id:8},message_id:4,text:'обычное сообщение'}
 const dep={...ctx(),source:{...ctx().source,load:()=>assert.fail('Private profile must not be queried')}}
 for(const roster of [{},{'8':'OldBravo'},{'8':'invalid nick'},{'9':'PrivateBravo'}]){
  await storage.set('team:-10',JSON.stringify(roster))
  for(const text of ['Показать профиль','/profile','Сравнить','/compare']){
   calls.length=0;msg.message.text=text;await runOriginal(msg,dep)
   assert.equal(calls.length,1);assert.equal(calls[0].method,'sendMessage')
   assert.match(calls[0].text,/вступить в рейтинг этого чата/)
   assert.doesNotMatch(calls[0].text,/PrivateBravo|OldBravo/)
   assert.ok(!calls.some(x=>x.method==='deleteMessage'))
  }
 }
 await storage.set('team:-10',JSON.stringify({'8':'privatebravo'}))
 msg.message.text='Показать профиль';calls.length=0
 await runOriginal(msg,ctx());assert.ok(calls.some(x=>x.method==='sendMessage'))
 await upgrade()
 assert.deepEqual(calls.filter(x=>x.method==='deleteMessage').map(x=>x.message_id),[88])
 // The caller can still intentionally show their own profile without joining.
 calls.length=0;await runOriginal(groupMessage('Мой профиль',89),ctx())
 assert.ok(calls.some(x=>x.method==='sendMessage'))
})

test('ordinary group chatter never takes a lease',async()=>{
 await storage.set('player:7','Alpha');await storage.set('player:8','Bravo')
 let getMe=0;api.getMe=async()=>{getMe++;return {username:'FaceitOriginalBot'}}
 let lockAttempts=0;const cas=kv.compareAndSwap
 kv.compareAndSwap=async(k,...args)=>{if(k.startsWith('original:lock:'))lockAttempts++;return cas(k,...args)}
 await runOriginal(groupMessage('обычный разговор, не команда'),ctx())
 assert.equal(getMe,0);assert.equal(lockAttempts,0)
})

test('other members can render own cards concurrently in one group',async()=>{
 await storage.set('player:7','Alpha');await storage.set('player:8','Bravo')
 await runOriginal(groupMessage('/menu'),ctx())
 const shared=JSON.parse(await storage.get('shared:-10'))
 let unblock,entered
 const gate=new Promise(r=>unblock=r),ready=new Promise(r=>entered=r)
 const slow={...ctx(),source:{...ctx().source,load:async n=>{entered();await gate;return {...p,nick:n}}}}
 calls.length=0
 const first=runOriginal(tap(group,shared.msg,'d:0:gmine',7),slow)
 await ready
 try{
  await runOriginal(tap(group,shared.msg,'d:0:gmine',8),ctx())
  assert.ok(calls.some(x=>x.method==='sendMessage'&&x.chat_id===-10))
  assert.ok(!calls.some(x=>x.method==='answerCallbackQuery'&&/Повтори через секунду/.test(x.text)))
 }finally{unblock();await first}
 assert.equal(calls.filter(x=>x.method==='sendMessage').length,2)
})

test('shared menu mutation remains serialized against another shared update',async()=>{
 let unblock,entered
 const gate=new Promise(r=>unblock=r),ready=new Promise(r=>entered=r)
 const send=api.sendMessage
 api.sendMessage=async body=>{if(body.chat_id===-10){entered();await gate}return send(body)}
 const first=runOriginal(groupMessage('/menu',31),ctx());await ready
 try{
  const result=await runOriginal({...groupMessage('/menu',32),message:{...groupMessage('/menu',32).message,from:{id:8,language_code:'ru'}}},ctx())
  assert.equal(result,false)
 }finally{unblock();await first}
 assert.equal(calls.filter(x=>x.method==='sendMessage'&&x.chat_id===-10).length,1)
})

test('released lease can be reclaimed atomically without deleting another active lease; old release marker remains fenced',async()=>{
 const lock='original:lock:user:7',deleted=[]
 const before=kv.delete;kv.delete=async k=>{deleted.push(k);return before(k)}
 assert.equal(await locked(-10,7,async()=>assert.ok(!values.has('original:lock:chat:-10')),{userOnly:true}),true)
 assert.match(values.get(lock),/^released:/)
 assert.equal(await locked(-10,7,async()=>{}, {userOnly:true}),true)
 assert.deepEqual(deleted,[])
 // An old worker may still delete its own legacy release marker; do not
 // acquire that marker before it expires or the old worker finishes.
 values.set(lock,'release:old-token')
 assert.equal(await locked(-10,7,async()=>assert.fail('legacy marker not yet free'),{userOnly:true}),false)
 values.delete(lock)
 // Simulate lease expiry followed by another worker acquiring it while the
 // previous worker is ending. Compare-and-swap must not clear the new owner.
 assert.equal(await locked(-10,7,async()=>{values.set(lock,'new-owner')},{userOnly:true}),true)
 assert.equal(values.get(lock),'new-owner')
 assert.deepEqual(deleted,[])
 assert.equal(await locked(-10,7,async()=>assert.fail('new owner lease must be respected'),{userOnly:true}),false)
})

 test('group interactive entry point queues only explicit requests and worker delivers once',async()=>{
 const {default:message}=await import('../../tgcloud/handlers/message.js')
 const {groupJob,executeGroup}=await import('../../tgcloud/lib/original/group-queue.js')
 await kv.set('original:mode',true);await storage.set('player:7','Alpha')
 await message(groupMessage('обычный разговор').message)
 assert.equal(queued.length,0)
 const own=groupMessage('/myprofile@FaceitOriginalBot',5).message
 own.reply_to_message={chat:group,from:{id:8,first_name:'PRIVATE_NAME'},message_id:4,text:'PRIVATE_TEXT'}
 await message(own)
 assert.equal(queued.length,1);assert.equal(calls.length,0)
 const job=queued[0].input
 assert.doesNotMatch(JSON.stringify(job),/PRIVATE_NAME|PRIVATE_TEXT/)
 assert.equal(await executeGroup(job,u=>runOriginal(u,ctx())),true)
 assert.equal(calls.filter(x=>x.method==='sendMessage').length,1)
 assert.equal(calls.at(-1).method,'sendMessage');queued.shift();await upgrade()
 assert.equal(calls.at(-1).method,'deleteMessage');assert.equal(calls.at(-1).message_id,5)
 assert.equal(await executeGroup(job,u=>runOriginal(u,ctx())),false)
 assert.equal(calls.filter(x=>x.method==='sendMessage').length,1)
 assert.equal(await executeGroup({...job,at:Date.now()-121000},()=>{throw Error('expired')}),false)
 assert.equal(groupJob(privateMessage('/myprofile')),null)
 const reply=groupMessage('/profile@FaceitOriginalBot',6).message
 reply.reply_to_message={chat:group,from:{id:8},message_id:4,text:'private conversation',forward_origin:{type:'user'}}
 const friend=groupJob({message:reply})
 assert.ok(friend);assert.doesNotMatch(JSON.stringify(friend),/private conversation/)
 const {groupInteractiveRequest}=await import('../../tgcloud/lib/original/group-interactive.js')
 assert.deepEqual(groupInteractiveRequest(friend.update.message),{op:'badsource'})
})

const {default:incoming}=await import('../../tgcloud/handlers/message.js')
const {default:buttonPress}=await import('../../tgcloud/handlers/callback_query.js')
const {default:groupWorker}=await import('../../tgcloud/tasks/originalGroupCard.js')
async function warmCommand(mid=71,locale='ru'){
 await kv.set('original:mode',true)
 await storage.set('player:7','Alpha')
 await kv.set('original:profile:alpha',{...p,asOf:Date.now(),playerId:'fixture-alpha'})
 await cache.set('lab:form2:100:fixture-alpha',games)
 api.http=()=>assert.fail('offline only')
 const msg=groupMessage('/myprofile@FaceitOriginalBot',mid).message
 msg.from.language_code=locale
 await incoming(msg)
 const job=queued.shift()
 assert.equal(job.name,'originalGroupCard')
 await groupWorker(job.input)
 return job.input
}
test('real entry: loader before data, one confirmed upload and no command deletion until the edit resolves',async()=>{
 const get=cache.get
 let loaded=false
 cache.get=async k=>{
  if(k==='original:profile:alpha'){
   assert.equal(calls[0].text,'⏳ Preparing your card…')
   assert.equal(queued[0].options.delay,12)
   loaded=true
  }
  return get(k)
 }
 const job=await warmCommand(72,'en')
 assert.equal(loaded,true)
 assert.deepEqual(calls.map(c=>c.method),['sendMessage'])
 assert.deepEqual(Object.keys(calls[0]).sort(),['chat_id','disable_notification','method','text'])
 assert.doesNotMatch(JSON.stringify(queued),/Alpha|message_id|chat_id|nickname/)
 assert.match(values.get('original:lock:user:7'),/^released:/)
 assert.equal(values.has('original:lock:chat:-10'),false)
 const [watch,upload]=queued
 await groupWorker(job)
 assert.equal(queued.length,2)
 const shot=await upgrade()
 assert.deepEqual(Object.keys(shot).sort(),['chat_id','media','message_id','method','reply_markup'])
 assert.equal(shot.message_id,101)
 assert.equal(shot.media.type,'photo')
 assert.equal(shot.media.media.options.type,'image/png')
 assert.equal(Buffer.from(shot.media.media.bytes).subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 assert.deepEqual(calls.map(c=>c.method),['sendMessage','editMessageMedia','deleteMessage'])
 assert.equal(calls.at(-1).message_id,72)
 await photoWorker(upload.input)
 await photoWorker(watch.input)
 assert.equal(calls.length,3)
})
test('real entry: hung media leaves no user lease, watchdog edits same loader and retry is owner-only',async()=>{
 await warmCommand()
 const [watch,upload]=queued.splice(0)
 const edit=api.editMessageMedia
 let resolve,entered
 const start=new Promise(r=>entered=r)
 api.editMessageMedia=body=>{entered();return new Promise(r=>resolve=r)}
 const pending=photoWorker(upload.input)
 await start
 try{
  assert.equal(await locked(-10,7,async()=>{}, {userOnly:true}),true)
  await photoWorker(watch.input)
  await photoWorker(watch.input)
  assert.deepEqual(calls.map(c=>c.method),['sendMessage','editMessageText'])
  const error=calls.at(-1)
  assert.equal(error.message_id,101)
  assert.match(error.text,/Не удалось/)
  const [retry,open]=error.reply_markup.inline_keyboard[0]
  assert.equal(retry.text,'Повторить')
  assert.match(open.url,/^https:\/\/t\.me\/FaceitOriginalBot/)
  for(const uid of [8,7]){
   await buttonPress({...tap(group,101,retry.callback_data,uid).callback_query,id:'retry'+uid})
   await groupWorker(queued.shift().input)
   if(uid===8){assert.equal(queued.length,0);assert.equal(calls.at(-1).show_alert,true)}
  }
  assert.equal(calls.at(-1).text,'⏳ Готовлю карточку…')
  assert.equal(calls.at(-1).message_id,101)
  assert.equal(calls.filter(c=>c.method==='sendMessage').length,1)
  api.editMessageMedia=edit
  await upgrade()
 }finally{
  resolve({chat:group,message_id:101,photo:[{file_id:'fixture'}]})
  await pending
 }
 assert.deepEqual(calls.filter(x=>x.method==='deleteMessage').map(x=>x.message_id),[71])
 assert.equal(calls.filter(x=>x.method==='editMessageMedia').length,1)
})
test('watchdog before a delayed photo task prevents any upload, including replays',async()=>{
 await warmCommand()
 const [watch,upload]=queued
 await photoWorker(watch.input)
 await photoWorker(upload.input)
 await photoWorker(watch.input)
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','editMessageText'])
 assert.equal(calls[1].message_id,101)
})
test('queue failure and invalid media acknowledgements never delete a command or post twice',async()=>{
 const enqueue=tasks.enqueue
 tasks.enqueue=async(name,input,options)=>{
  if(name==='originalGroupPhoto'&&!input.watch)throw Error('queue down')
  await enqueue(name,input,options)
 }
 await warmCommand()
 await photoWorker(queued.shift().input)
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','editMessageText'])
 tasks.enqueue=enqueue
 for(const result of [true,undefined,{message_id:102,chat:group,photo:[]},{chat:group,message_id:501,photo:[{file_id:'fixture'}]},{chat:group,message_id:106,photo:[{}]}]){
  calls.length=0
  api.editMessageMedia=async()=>result
  await warmCommand(++n)
  await upgrade()
  assert.deepEqual(calls.map(x=>x.method),['sendMessage','editMessageText'])
 }
})
test('malformed group tasks and payloads are ignored without delivery',async()=>{
 const {executeGroup,groupJob}=await import('../../tgcloud/lib/original/group-queue.js')
 const base=groupMessage('/myprofile').message
 for(const update of [null,{},[],{message:{...base,text:[]}}, {message:{...base,message_id:0}},
   {message:{...base,is_topic_message:true}}, {message:{...base,from:{id:7,is_bot:true}}},
   {callback_query:{id:'q',from:base.from,data:'d:0:gmine',message:{...base,reply_markup:{inline_keyboard:[null]}}}},
   {message:base,callback_query:{}}]){
  assert.equal(groupJob(update),null)
  assert.equal(await executeGroup({at:Date.now(),update,key:'msg:-10:1'},()=>assert.fail('unsafe')),false)
 }
 await kv.set('original:mode',true)
 for(const x of [null,{},[],{token:'invalid'},{token:12},{token:'zzzzzz-1234',watch:'no'}])await photoWorker(x)
 assert.deepEqual(calls,[])
})
test('only an unstarted busy command gets one bounded requeue, never a repeated upload',async()=>{
 await kv.set('original:mode',true)
 await kv.set('original:lock:user:7','active')
 await incoming(groupMessage('/myprofile',82).message)
 const job=queued.shift().input
 await groupWorker(job)
 await groupWorker(job)
 assert.equal(queued.length,1)
 const retry=queued.shift()
 assert.equal(retry.options.delay,2)
 await groupWorker(retry.input)
 await groupWorker(retry.input)
 assert.equal(queued.length,0)
 assert.equal(calls.length,0)
})
test('watchdog works while FACEIT load is pending, late data cannot revive a failed loader',async()=>{
 await kv.set('original:mode',true)
 await storage.set('player:7','Alpha')
 let resume,started
 const loading=new Promise(r=>started=r)
 const job=runOriginal(groupMessage('/myprofile@FaceitOriginalBot'),{...ctx(),source:{load:()=>{
  started()
  return new Promise(r=>resume=r)
 }}})
 await loading
 try{
  assert.deepEqual(calls.map(c=>c.method),['sendMessage'])
  assert.equal(queued.length,1)
  await photoWorker(queued.shift().input)
 }finally{resume(p);await job}
 assert.equal(queued.length,0)
 assert.deepEqual(calls.map(c=>c.method),['sendMessage','editMessageText'])
 assert.equal([...values.keys()].some(k=>k.startsWith('original:metric:')),false)
})
test('malformed public updates do not bypass the queue into synchronous delivery',async()=>{
 await kv.set('original:mode',true)
 const base=groupMessage('/myprofile').message
 for(const value of [null,{},[],{...base,text:{}},{...base,message_id:0},{...base,is_topic_message:true}])await incoming(value)
 const cb=tap(group,11,'d:0:gmine').callback_query
 for(const value of [null,{},[],{...cb,data:{}},{...cb,id:''},{...cb,message:{...cb.message,reply_markup:{inline_keyboard:[null]}}}])await buttonPress(value)
 assert.equal(queued.length,0)
 assert.equal(calls.length,0)
})
test('delayed upload never starts after deadline, watcher refusal makes a single error edit',async t=>{
 let clock=Date.now()
 t.mock.method(Date,'now',()=>clock)
 await warmCommand()
 const [watch,upload]=queued.splice(0)
 clock+=12001
 await photoWorker(upload.input)
 await photoWorker(watch.input)
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','editMessageText'])
 calls.length=0
 const enqueue=tasks.enqueue
 tasks.enqueue=async(name,input,options)=>{
  if(input.watch)throw Error('task refused')
  await enqueue(name,input,options)
 }
 await warmCommand(78)
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','editMessageText'])
 assert.ok(calls[1].reply_markup.inline_keyboard[0][0].url)
 assert.equal(queued.length,0)
})
test('unconfirmed loader send is never repeated on task replay',async()=>{
 let sends=0
 api.sendMessage=async()=>{sends++;throw Error('outcome unknown')}
 await assert.rejects(warmCommand())
 await incoming(groupMessage('/myprofile@FaceitOriginalBot',71).message)
 await groupWorker(queued.shift().input)
 assert.equal(sends,1)
 assert.equal(queued.length,0)
 assert.match(values.get('original:lock:user:7'),/^released:/)
})
