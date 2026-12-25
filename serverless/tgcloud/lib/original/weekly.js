import {fallbackZone,byCode,zoneName,picker,localTime} from './zones.js';

const key=chat=>'weekly:'+chat;
const read=async(store,chat)=>JSON.parse(await store.get(key(chat))||'null');
const data=async(store,chat)=>Object.values(JSON.parse(await store.get('team:'+chat)||'{}'))
 .filter(n=>/^[-_a-z0-9]{1,32}$/i.test(n));
export async function weeklySettings({op,nick,api,store,chat,id,topic,lang,btn,send,home,denied}){
 const tr=(ru,en)=>lang==='ru'?ru:en;
 let admins;
 try{admins=await api('getChatAdministrators',{chat_id:chat})}catch{}
 if(!Array.isArray(admins)||!admins.some(a=>a.user?.id===id&&['creator','administrator'].includes(a.status))){
  return denied(tr('Управлять сводкой может только администратор группы.','Only group admins can manage the recap.'));
 }
 const cfg=await read(store,chat)??{zone:fallbackZone,enabled:false};
 if(op==='weekzones'){
  const {heading,rows}=picker(cfg.zone,lang,nick,btn,true);
  return send(heading,rows);
 }
 if(op==='weekzone'&&byCode(nick))cfg.zone=byCode(nick);
 if(op==='weekon'&&!cfg.enabled)Object.assign(cfg,{enabled:true,lang,topic});
 if(op==='weekoff'){cfg.enabled=false;delete cfg.scores;delete cfg.baseline}
 if(op!=='weekly')await store.set(key(chat),JSON.stringify(cfg));
 const title=tr('📅  <b>Сводка недели</b>','📅  <b>Weekly recap</b>');
 const line=cfg.enabled?tr('🟢 Включена','🟢 On'):tr('⚪ Выключена','⚪ Off');
 return send(title+'\n\n'+line+'   ·   '+tr('Вс в 20:00','Sun at 20:00')+'   ·   '+zoneName(cfg.zone,lang)+'\n\n'+
  tr('Топ-10 участников рейтинга по Elo. Со второй сводки видны изменения. Если никто не участвует, бот ничего не отправит.',
     'Top 10 by Elo among leaderboard participants. Changes appear from the second recap. No participants means no post.'),
  [[btn(tr('🌍  Часовой пояс чата','🌍  Group time zone'),'weekzones')],
   [cfg.enabled?btn(tr('Выключить','Turn off'),'weekoff','danger'):btn(tr('Включить в этом чате','Enable here'),'weekon','success')],
   [btn(tr('🏆  Рейтинг чата','🏆  Leaderboard'),'top'),home()]]);
}

export async function publishWeekly(chat,{store,load,api},now=Date.now()){
 const cfg=await read(store,chat);
 if(!cfg?.enabled)return;
 const {date,time}=localTime(now,cfg.zone);
 if(new Date(date).getUTCDay()!==0||!time.startsWith('20:')||cfg.last===date||cfg.retry>now)return;
 const names=await data(store,chat);
 if(!names.length)return;
 const players=[];
 for(let i=0;i<names.length;i+=3)players.push(...await Promise.all(names.slice(i,i+3).map(n=>load(n))));
 const ranked=players.filter(p=>Number.isFinite(p.elo)&&!p.staleAt).sort((a,b)=>b.elo-a.elo);
 if(!ranked.length)return;
 const ru=cfg.lang==='ru';
 const rows=ranked.slice(0,10).map((p,i)=>{
  const prior=cfg.last===date-7*86400000?cfg.scores?.[p.nick.toLowerCase()]:undefined;
  const delta=Number.isFinite(prior)?p.elo-prior:null;
  return (['🥇','🥈','🥉'][i]||i+1+'.')+'  '+p.nick+'   ·   '+p.elo+(delta===null?'':delta===0?'  (=)':'  ('+(delta>0?'+':'')+delta+')');
 });
 const text=(ru?'🏆  Итоги недели  ·  Elo':'🏆  Weekly recap  ·  Elo')+'\n\n'+rows.join('\n')+
  (ranked.length<names.length?(ru?'\n\nЧасть данных недоступна.':'\n\nSome results unavailable.'):'');
 // Recheck opt-in and roster after network calls. Reserve the week before sending.
 if(JSON.stringify(cfg)!==await store.get(key(chat))||JSON.stringify(names)!==JSON.stringify(await data(store,chat)))return;
 const next={...cfg,last:date,scores:Object.fromEntries(ranked.map(p=>[p.nick.toLowerCase(),p.elo]))};
 await store.set(key(chat),JSON.stringify(next));
 try{
  await api('sendMessage',{chat_id:chat,message_thread_id:cfg.topic,text,disable_notification:true,
   reply_markup:{inline_keyboard:[[{text:ru?'🏆  Рейтинг чата':'🏆  Leaderboard',callback_data:'d:0:top'}]]}});
 }catch(e){
  if(await store.get(key(chat))!==JSON.stringify(next))return;
  if(e.code===429)await store.set(key(chat),JSON.stringify({...cfg,retry:now+1000*(e.retry||60)}));
  else if([400,403].includes(e.code))await store.set(key(chat),'');
  else throw e;
 }
}
