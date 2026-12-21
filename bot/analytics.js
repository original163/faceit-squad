import {privateSection} from './tgcloud/lib/chat-menu.js';
import {campaigns} from './giveaway.js';
import {dashboardHTML} from './report-visual.js';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHmac} from 'node:crypto';
import {writeFileSync,renameSync} from 'node:fs';
const zone='Europe/Samara';
const day=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(d);
const labels={start:'Запуск по ссылке или Start',menu:'Меню и навигация',profile:'Профиль',compare:'Сравнение',form:'Последние игры',maps:'Карты',top:'Рейтинг чата',inline:'Выдана подсказка в чате',prompt:'Ввод ника',storyExport:'Подготовили историю',other:'Другие ответы'};
const sources={friends:'Друзья',cs2:'Чаты CS2',clips:'Короткие видео',stream:'Стримы',invite:'Приглашения',card:'Карточки',reply:'REPLY',squad:'Добавление в группу',menu:'Ссылка на меню',story:'Истории',direct:'Без метки',giveaway:'Розыгрыши'};
for(let i=1;i<=10;i++)sources['ad'+i]='Паблик '+i;
export function classify(update,data){
 const start=update.message?.text?.trim().match(/^\/start(?:@FaceitOriginalBot)?(?:\s+([-_A-Za-z0-9]+))?$/i);
 if(start&&privateSection(start[0]))return ['start','cs2'];
 if(start)return ['start',Object.hasOwn(sources,start[1])?start[1]:'direct'];
 if(data.reply_markup?.force_reply)return ['prompt'];
 const text=data.text||data.caption||'';
 if(data.entities?.some(x=>x.type==='pre'))return ['compare'];
 if(text.startsWith('🎯')||text.startsWith('FACEIT  /'))return ['profile'];
 if(text.startsWith('📈'))return ['form'];
 if(text.startsWith('📊'))return [/Свежие игры|Newest first/.test(text)?'form':'maps'];
 if(text.startsWith('🏆'))return ['top'];
 return [text.startsWith('🎮')?'menu':'other'];
}
export function analytics(path='.bot-data/metrics.sqlite',out=process.env.REPORT_FILE||'usage.html',linked=()=>null){
 const db=new DatabaseSync(path);
 db.exec(`CREATE TABLE IF NOT EXISTS salt (k TEXT);
 CREATE TABLE IF NOT EXISTS stats (d TEXT,u TEXT,g TEXT,event TEXT,src TEXT,n INTEGER,PRIMARY KEY(d,u,g,event,src));
 CREATE TABLE IF NOT EXISTS reply_anonymous(d TEXT,event TEXT,n INTEGER,PRIMARY KEY(d,event));
 CREATE TABLE IF NOT EXISTS shares(d TEXT,u TEXT,PRIMARY KEY(d,u));
 CREATE TABLE IF NOT EXISTS hourly(d TEXT NOT NULL,h INTEGER NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(d,h));
 CREATE TABLE IF NOT EXISTS hourly_start(singleton INTEGER PRIMARY KEY CHECK(singleton=1),d TEXT NOT NULL,hm TEXT NOT NULL);`);
 if(!db.prepare('SELECT k FROM salt').get())db.prepare('INSERT INTO salt VALUES (?)').run(randomBytes(32).toString('hex'));
 const key=db.prepare('SELECT k FROM salt').get().k;
 const hash=id=>createHmac('sha256',key).update(String(id)).digest('hex').slice(0,24);
 // The first-contact index survives the 90-day event window. Keep no chat or event data here.
 db.exec('CREATE TABLE IF NOT EXISTS first_contact (fingerprint TEXT PRIMARY KEY, d TEXT NOT NULL)');
 // Retain deletion and expiry for historical pilot data without creating new records.
 const historicalPilot=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='partner_events'").get();
 const draw=campaigns(db,hash,day);
 const remember=db.prepare('INSERT INTO first_contact VALUES(?,?) ON CONFLICT(fingerprint) DO UPDATE SET d=excluded.d WHERE excluded.d<first_contact.d');
 const firstContact=(u,d)=>remember.run(hash('first:'+u),d);
 db.exec('BEGIN');
 try{
  for(const row of db.prepare("SELECT u,min(d) AS d FROM stats WHERE event!='inline' AND d>='2026-12-14' GROUP BY u").all())firstContact(row.u,row.d);
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
 const add=db.prepare('INSERT INTO stats VALUES(?,?,?,?,?,1) ON CONFLICT(d,u,g,event,src) DO UPDATE SET n=n+1');
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const start=new Date();
 db.prepare('INSERT OR IGNORE INTO hourly_start VALUES(1,?,?)').run(day(start),clock.format(start));
 const since=db.prepare('SELECT d,hm FROM hourly_start').get();
 const bump=db.prepare('INSERT INTO hourly VALUES(?,?,1) ON CONFLICT(d,h) DO UPDATE SET n=n+1');
 const date=(n,now)=>day(new Date(+now-n*86400000));
 const known=db.prepare('SELECT 1 FROM first_contact WHERE fingerprint=?');
 const anonymous=db.prepare('INSERT INTO reply_anonymous VALUES(?,?,1) ON CONFLICT(d,event) DO UPDATE SET n=n+1');
 function record(update,event,source='',now=new Date()){
  const command=source==='reply_command'&&['profile','compare'].includes(event);
  if(command&&(update.channel_post||update.message?.sender_chat)){
   anonymous.run(day(now),event);
   return;
  }
  const m=update.callback_query?.message||update.message;
  const from=update.callback_query?.from||update.inline_query?.from||m?.from;
  if(!from||from.is_bot||m?.new_chat_members||!Object.hasOwn(labels,event))return;
  const group=m&&m.chat.type!=='private'?hash('group'+m.chat.id):'';
  const d=day(now);
  const privateStart=event==='start'&&m?.chat?.type==='private'&&m.chat.id===from.id;
  if(source==='reply'&&!privateStart)source='';
  db.exec('BEGIN');
  try{
   const u=hash(from.id);
   const fresh=source==='reply'&&!known.get(hash('first:'+u));
   if(event!=='inline'&&d>='2026-12-14')firstContact(u,d);
   add.run(d,u,group,event,fresh?'reply_new':command||Object.hasOwn(sources,source)?source:'');
   if(event!=='inline')bump.run(d,Number(clock.format(now).slice(0,2)));
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}

 }
 function replyStats(days=1,now=new Date()){
  if(![1,7,30].includes(days))throw RangeError('Invalid period');
  const range=[date(days-1,now),day(now)];
  const starts=db.prepare(`SELECT coalesce(sum(n),0) AS starts,count(DISTINCT u) AS users,
   count(DISTINCT CASE WHEN src='reply_new' THEN u END) AS fresh
   FROM stats WHERE d BETWEEN ? AND ? AND event='start' AND g='' AND src IN ('reply','reply_new')`).get(...range);
  const counts={profile:0,compare:0};
  for(const row of db.prepare(`SELECT event,sum(n) AS total FROM stats WHERE d BETWEEN ? AND ? AND src='reply_command' GROUP BY event
    UNION ALL SELECT event,sum(n) FROM reply_anonymous WHERE d BETWEEN ? AND ? GROUP BY event`).all(...range,...range)){
   if(Object.hasOwn(counts,row.event))counts[row.event]+=row.total;
  }
  return {...starts,...counts};
 }
 const sourceName=row=>row.src==='reply_new'?'reply':row.src;
 function summary(now=new Date()){
  db.prepare('DELETE FROM stats WHERE d<?').run(date(89,now));
  const rows=db.prepare('SELECT * FROM stats WHERE d>=? ORDER BY d').all(date(29,now));
  const users=r=>new Set(r.map(x=>x.u)).size;
  const active=rows.filter(x=>x.event!=='inline');
  const week=active.filter(x=>x.d>=date(6,now));
  const days=Array.from({length:7},(_,i)=>date(6-i,now));
  const visits=days.map(d=>users(week.filter(x=>x.d===d)));
  const repeated=[...new Set(week.map(x=>x.u))].filter(u=>new Set(week.filter(x=>x.u===u).map(x=>x.d)).size>1).length;
  const counts=Object.entries(labels).map(([k,v])=>[v,rows.filter(x=>x.event===k&&x.d>=days[0]).reduce((a,x)=>a+x.n,0)]);
  const sourcesList=Object.entries(sources).map(([k,v])=>[v,users(week.filter(x=>x.event==='start'&&sourceName(x)===k))]);
  return {visits,days,counts,sourcesList,repeated,month:users(active),weekly:users(week),groups:new Set(week.map(x=>x.g).filter(Boolean)).size,engaged:users(week.filter(x=>['profile','compare','top','form','maps'].includes(x.event)))};
 }
 function shared(id,now=new Date()){
  db.prepare('INSERT OR IGNORE INTO shares VALUES(?,?)').run(day(now),hash(id));
 }
 function activeNames(store,days=1,now=new Date()){
  if(![1,7,30].includes(days))throw RangeError('Invalid period');
  const active=new Set(db.prepare("SELECT DISTINCT u FROM stats WHERE d BETWEEN ? AND ? AND event!='inline'").all(date(days-1,now),day(now)).map(r=>r.u));
  const names=new Map();
  for(const key of store.keys()){
   if(!/^player:\d+$/.test(key)||!active.has(hash(key.slice(7))))continue;
   const nick=store.get(key);
   if(typeof nick==='string'&&/^[-_a-z0-9]{1,32}$/i.test(nick))names.set(nick.toLowerCase(),nick);
  }
  return [...names.values()].sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'}));
 }
 function retention(now){
  const today=day(now),week=date(6,now),month=date(29,now),start=date(89,now);
  const contacts=new Map(db.prepare('SELECT fingerprint,d FROM first_contact WHERE d BETWEEN ? AND ?').all(start,today).map(r=>[r.fingerprint,r.d]));
  const visits=new Map(),groups=new Map();
  const track=(map,k,d)=>{
   if(!map.has(k))map.set(k,new Set());
   map.get(k).add(d);
  };
  for(const {u,g,d} of db.prepare("SELECT DISTINCT u,g,d FROM stats WHERE d BETWEEN ? AND ? AND event!='inline'").iterate(start,today)){
   track(visits,u,d);
   if(g&&d>=week)track(groups,g,d);
  }
  const days=[1,7,30].map(n=>({n,returned:0,eligible:0,today:0,live:0}));
  let dau=0,wau=0,mau=0;
  for(const [u,dates] of visits){
   if(dates.has(today))dau++;
   if([...dates].some(d=>d>=week))wau++;
   if([...dates].some(d=>d>=month))mau++;
   const first=contacts.get(hash('first:'+u));
   if(!first)continue;
   for(const row of days){
    const target=new Date(Date.parse(first)+row.n*86400000).toISOString().slice(0,10);
    if(target>today)continue;
    if(target===today){row.today++;if(dates.has(target))row.live++}
    else{row.eligible++;if(dates.has(target))row.returned++}
   }
  }
  const shares=db.prepare('SELECT count(DISTINCT u) AS n FROM shares WHERE d BETWEEN ? AND ?').get(month,today).n;
  return {dau,wau,mau,days,linked:linked(),shares:shares||null,regular:[...groups.values()].filter(ds=>ds.size>=2).length};
 }
 function today(now=new Date()){
  const d=day(now),time=clock.format(now);
  const rows=db.prepare('SELECT * FROM stats WHERE d=? AND event<>?').all(d,'inline');
  const unique=list=>new Set(list.map(r=>r.u)).size;
  const sum=list=>list.reduce((n,r)=>n+r.n,0);
  const sections={profile:'Профиль',form:'Форма',compare:'Сравнение',top:'Рейтинг',maps:'Карты'};
  function bars(dict,field,list){
   return Object.entries(dict).map(([id,name])=>{
    const matched=list.filter(r=>r[field]===id);
    return {name,count:sum(matched),users:unique(matched)};
   }).sort((a,b)=>b.count-a.count);
  }
  const views=rows.filter(r=>Object.hasOwn(sections,r.event));
  const starts=rows.filter(r=>r.event==='start').map(r=>({...r,src:sourceName(r)}));
  const hours=db.prepare('SELECT h,n FROM hourly WHERE d=? ORDER BY h').all(d);
  const first=d===since.d?since.hm:'00:00';
  const from=Number(first.slice(0,2)),to=Number(time.slice(0,2));
  const hourly=Array.from({length:Math.max(0,to-from+1)},(_,i)=>({h:i+from,n:hours.find(r=>r.h===i+from)?.n||0}));
  const cohorts=db.prepare('SELECT d,count(*) AS n FROM first_contact WHERE d<=? GROUP BY d ORDER BY d').all(d);
  const daily=new Map(cohorts.map(r=>[r.d,r.n]));
  const total=cohorts.reduce((s,r)=>s+r.n,0),fresh=daily.get(d)||0;
  const recent=Array.from({length:7},(_,i)=>date(6-i,now)).filter(k=>k>='2026-12-14').map(k=>({d:k,n:daily.get(k)||0}));
  const growth={total,fresh,returning:unique(rows)-fresh,recent,cohorts};
  return {retention:retention(now),growth,date:d,time,first,hourly,users:unique(rows),engaged:unique(views),events:sum(rows),views:sum(views),
   groups:new Set(rows.map(r=>r.g).filter(Boolean)).size,groupEvents:sum(rows.filter(r=>r.g)),
   sections:bars(sections,'event',rows),starts:sum(starts),started:unique(starts),
   sources:bars({...sources,squad:'В группу',direct:'Без метки',giveaway:'Розыгрыши'},'src',starts).filter(r=>r.count)};
 }
 function render(){
  draw.prune(Date.now());
  if(historicalPilot)db.prepare('DELETE FROM partner_events WHERE bucket<?').run(Math.floor(Date.now()/86400000)-89);
  const cutoff=date(89,new Date());
  db.prepare('DELETE FROM stats WHERE d<?').run(cutoff);
  db.prepare('DELETE FROM shares WHERE d<?').run(cutoff);
  db.prepare('DELETE FROM hourly WHERE d<?').run(cutoff);
  db.prepare('DELETE FROM reply_anonymous WHERE d<?').run(cutoff);
  const html=dashboardHTML(today(),sources);
  writeFileSync(out+'.tmp',html,{mode:0o600});renameSync(out+'.tmp',out);
 }
 function erase(id){
  const u=hash(id);
  db.exec('BEGIN');
  try{
   draw.erase(u);
   if(historicalPilot)db.prepare('DELETE FROM partner_events WHERE u=?').run(u);
   db.prepare('DELETE FROM shares WHERE u=?').run(u);
   db.prepare('DELETE FROM stats WHERE u=?').run(u);
   db.prepare('DELETE FROM first_contact WHERE fingerprint=?').run(hash('first:'+u));
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 return {draw,replyStats,activeNames,record,shared,summary,today,render,erase,close:()=>db.close()};
}
