import {replyRequest,publishReply,groupCommands} from './reply-cards.js';
import {privateScreen,protectedReplies} from './private-screen.js';
import {telegramReason} from './journal.js';
import {retiredPartnerAction} from './partner.js';
import {drawInbox} from './giveaway.js';
import {feedbackInbox} from './feedback.js';
import {gate,asUser,stats,startJournal,succeeded,failed,trackTelegram,faceitFetch,limiter,monitor} from './runtime.js';
import {eraseUser} from './privacy.js';
import {randomBytes} from 'node:crypto';
import {ownerReport,isReportOwner} from './owner-report.js';
import {serveStories} from './stories.js';
import {coverStory,sharePhoto,sharedCard,exportCard} from './photos.js';
import {analytics,classify} from './analytics.js';
import {publishWeekly} from './tgcloud/lib/weekly.js';
import {prefs,styled} from './tgcloud/lib/settings.js';
import {menu,groupMenuRequest} from './tgcloud/lib/menu.js';

import {readdirSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
mkdirSync('.bot-data',{recursive:true,mode:0o700});
const confirmations=new Map();
const store={
 keys:()=>readdirSync('.bot-data'),
 confirm(id,token){
  if(token===null)return confirmations.delete(id);
  if(!token){
   const code=randomBytes(8).toString('hex');
   if(confirmations.size>=1000)confirmations.delete(confirmations.keys().next().value);
   confirmations.set(id,{code,until:Date.now()+120000});
   return code;
  }
  const state=confirmations.get(id)||{};
  if(state.code!==token||state.until<Date.now())return false;
  eraseUser(id,store,metrics);
  confirmations.delete(id);
  refresh();
  return true;
 },
 get(key){
  try{return readFileSync('.bot-data/'+key,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
 },
 set(key,value){
  const path='.bot-data/'+key;
  if(!value)return rmSync(path,{force:true});
  writeFileSync(path+'.tmp',value,{mode:0o600});
  renameSync(path+'.tmp',path);
 }
};
const feedback=feedbackInbox(),giveaway=drawInbox();
startJournal(store);
const metrics=analytics(undefined,undefined,()=>store.keys().filter(k=>/^player:\d+$/.test(k)).length);
function refresh(){try{metrics.render();succeeded('report')}catch(e){failed('other',e,'report');console.warn('Report unavailable')}}
refresh();
setInterval(refresh,60000).unref();
function count(update,...args){
 try{metrics.record(update,...args);succeeded('metrics')}catch(e){failed('other',e,'metrics');console.warn('Metrics unavailable')}
}
const queues=new Map(),notices=limiter();
function reject(update,user){
 stats.limited++;
 const cb=update.callback_query;
 if(cb&&notices(user.id,1,2000))void api('answerCallbackQuery',{callback_query_id:cb.id,
  text:!user.language_code||user.language_code.startsWith('ru')?'Слишком часто. Попробуй чуть позже.':'Slow down and try again shortly.'}).catch(()=>{});
}
function finish(start){
 gate.leave();stats.requests++;stats.elapsed+=performance.now()-start;
}
function enqueue(update){
 const m=update.message||update.channel_post||update.callback_query?.message;
 if(!m)return;
 const id=m.chat.id;
 const cb=update.callback_query,requested=!cb&&groupMenuRequest(m);
 const reply=!cb&&replyRequest(m);
 if(update.channel_post&&!reply)return;
 const user=cb?.from||m.from||(reply?m.sender_chat||m.chat:requested?m.sender_chat:null);
 if(!user||(!cb&&!m.new_chat_members&&!m.text))return;
 if(!cb&&!requested&&id<0&&!m.new_chat_members&&!m.text?.startsWith('/')&&m.reply_to_message?.from?.username!=='FaceitOriginalBot')return;
 if(!gate.enter(user.id,id,cb?.data))return reject(update,user);
 const start=performance.now(),actor='user:'+user.id;
 const job=Promise.all([queues.get(id),queues.get(actor)]).then(()=>asUser(user.id,async()=>{
  if(reply){
   const event=await publishReply(m,reply,{api,load});
   if(event)count(update,event,'reply_command');
   return;
  }
  const screen=privateScreen(update,store,api),protectedApi=protectedReplies(update,store,api);
  if(await feedback(update,{store,api:protectedApi}))return;
  if(await giveaway(update,{store,api:protectedApi,metrics,load,profile:async(player,rows,trial)=>{
   await screen('sendMessage',{chat_id:id,text:player.nick,reply_markup:{inline_keyboard:rows}},{players:[player],trial});
   if(!trial)count(update,'profile');
  }}))return;
  if(await retiredPartnerAction(update,api))return;
  if(await ownerReport(update,{store,metrics,api}))return;
  if(await exportCard(update,api,()=>count(update,'storyExport')))return;
  const tracked=async(method,data,visual,target)=>{
   const result=await screen(method,data,visual,target);
   if((cb||!m.sender_chat)&&!cb?.data?.includes(':purge:')&&(method==='sendMessage'||method==='editMessageText'||method==='editMessageCaption'))count(update,...classify(update,data));
   return result;
  };
  const homeExtras=()=>({
   story:coverStory(m.chat.type==='private',update.callback_query?.from||m.from),
   report:isReportOwner(update,store)
  });
  await menu(update,{api:tracked,store,load,homeExtras,games:(n,limit)=>recent(n,FACEIT_API_KEY,(url,opts)=>faceitFetch(url,{...opts,signal:AbortSignal.timeout(6000)}),cache,undefined,limit)});
 })).then(()=>succeeded('menu')).catch(e=>{failed('other',e,'menu');console.warn('Menu failed',e.code??'network')})
 .finally(()=>{
  finish(start);
  for(const k of [id,actor])if(queues.get(k)===job)queues.delete(k);
 });
 queues.set(id,job);queues.set(actor,job);
}
import {lookup,recent} from './tgcloud/lib/player.js';
import {answer} from './tgcloud/lib/inline.js';
import {setTimeout as wait} from 'node:timers/promises';
const {BOT_TOKEN,FACEIT_API_KEY}=process.env;
if(!BOT_TOKEN||!FACEIT_API_KEY)throw Error('Missing keys in .env');
const api=trackTelegram(telegram);
async function telegram(method,body){
 const response=await fetch('https://api.telegram.org/bot'+BOT_TOKEN+'/'+method,{
 method:'POST',...(body instanceof FormData?{body}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),
 signal:AbortSignal.timeout(method==='getUpdates'?36000:body instanceof FormData?15000:6500)});
 let data;
 try{data=await response.json()}
 catch(e){if(!response.ok&&e instanceof SyntaxError)e.code=response.status;throw e}
 if(!data.ok)throw Object.assign(new Error(method),{missingMessage:/message to edit not found/i.test(data.description),uneditable:/message can.t be edited|message is too old to edit/i.test(data.description),unchanged:data.description?.includes("message is not modified"),reason:telegramReason(data.description),code:data.error_code??response.status,retry:data.parameters?.retry_after});
 return data.result;
}
const entries=new Map(),pending=new Map();
const cache={
 get(k){const item=entries.get(k);if(item?.until>Date.now()){stats.hits++;return item.data}stats.misses++;return null},
 set(k,data,{ttl}){if(entries.size>=500)entries.delete(entries.keys().next().value);entries.set(k,{data,until:Date.now()+1000*ttl})}
};
function load(n,profile=false,limit=20){
 const id=(profile?'profile:'+limit+':':'')+n.toLowerCase();
 if(!pending.has(id)){
  const signal=AbortSignal.timeout(4900);
  pending.set(id,lookup(n,FACEIT_API_KEY,(url,opts)=>faceitFetch(url,{...opts,signal:
    profile&&url.includes('/games/cs2/stats')?AbortSignal.any([signal,AbortSignal.timeout(2400)]):signal}),cache,profile,limit).finally(()=>pending.delete(id)));
 }
 return pending.get(id);
}
let publishing=false;
async function weeklyTick(){
 if(publishing)return;
 publishing=true;
 try{
  for(const file of readdirSync('.bot-data').filter(f=>/^weekly:-[0-9]+$/.test(f))){
   try{await publishWeekly(Number(file.slice(7)),{store,load,api});succeeded('weekly')}
   catch(e){failed('other',e,'weekly');console.warn('Weekly recap unavailable')}
  }
 }finally{publishing=false}
}
async function run(){
 const bot=await api('getMe');
 if(bot.username!=='FaceitOriginalBot'||!bot.supports_inline_queries)throw Error('Check bot identity and inline mode');
 if((await api('getWebhookInfo')).url)throw Error('Webhook active, polling cancelled');
 for(const language_code of ['','ru']){
  const commands=groupCommands(language_code==='ru');
  await api('setMyCommands',{language_code,commands:commands.slice(0,1)}).catch(()=>console.warn('Command descriptions unchanged'));
  await api('setMyCommands',{language_code,scope:{type:'all_group_chats'},commands}).catch(()=>console.warn('Group commands unchanged'));
 }
 serveStories(process.env.STORY_ORIGIN,4185,process.env.STORY_BRIDGE);
 console.log('Ready @'+bot.username);
 let offset,first=true;
 while(true){
  try{
   const updates=await api('getUpdates',{offset,timeout:first?0:25,allowed_updates:['inline_query','message','channel_post','callback_query','chosen_inline_result']});
   stats.poll=Date.now();
   if(first){
    succeeded('startup');console.log('Polling connected');first=false;
    const check=monitor(store,api);
    const health=()=>check().catch(()=>console.warn('Health check unavailable'));
    setInterval(health,60000).unref();health();
    const tick=()=>weeklyTick().catch(()=>console.warn('Weekly schedule unavailable'));
    setInterval(tick,60000).unref();tick();
   }
   const latest=new Map();
   for(const u of updates){
    offset=u.update_id+1;
    if(u.chosen_inline_result){
     const result=u.chosen_inline_result;
     if(/^(profile|versus|[a-f0-9]{24})$/.test(result.result_id)){
      try{metrics.shared(result.from.id);succeeded('shares')}catch(e){failed('other',e,'shares')}
     }
    }
    if(u.message||u.channel_post||u.callback_query)enqueue(u);
    if(u.inline_query)latest.set(u.inline_query.from.id,u.inline_query);
   }
   for(const q of latest.values()){
    if(!gate.enter(q.from.id,0)){stats.limited++;continue}
    const start=performance.now();
    const shared=sharedCard(q);
    (shared?Promise.resolve(shared):prefs(store,q.from.id).then(options=>answer(q,async(n,profile)=>{
     const p=await load(n,profile);
     return p.error?p:styled(p,options);
    },sharePhoto))).then(async body=>{
     await api('answerInlineQuery',body);
     if(body.results[0]?.type==='photo'||['profile','versus'].includes(body.results[0]?.id))count({inline_query:q},'inline');
    }).then(()=>succeeded('inline')).catch(e=>{failed('other',e,'inline');console.warn('Inline response failed',e.code??'network')}).finally(()=>finish(start));
   }
  }catch(e){
   failed('other',e);
   if([401,404,409].includes(e.code))throw e;
   await wait((e.retry||3)*1000);
  }
 }
}
run().catch(e=>{failed('other',e,'startup');console.error('Polling stopped',e.code||e.cause?.code||'check token, webhook and inline mode');process.exitCode=1});
