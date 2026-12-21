import {randomBytes} from 'node:crypto';
import {locale} from './tgcloud/lib/language.js';
import {setNick} from './tgcloud/lib/settings.js';
import {isReportOwner} from './owner-report.js';

const DAY=86400000;
const stamp=t=>new Date(t+10800000).toISOString().slice(0,16).replace('T',' ')+' МСК';
const token=()=>randomBytes(6).toString('hex');
const active=(r,t)=>r&&t>=r.opened&&t<r.end;
export function campaigns(db,hash,day){
 db.exec(`CREATE TABLE IF NOT EXISTS draws(
 id TEXT PRIMARY KEY,label TEXT,opened INTEGER,end INTEGER,story INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS entrants(
 campaign TEXT,u TEXT,started INTEGER,fresh INTEGER,issued INTEGER,code TEXT UNIQUE,PRIMARY KEY(campaign,u));
 CREATE TABLE IF NOT EXISTS draw_flags(id TEXT PRIMARY KEY,trial INTEGER DEFAULT 0,awarded INTEGER);
 CREATE TRIGGER IF NOT EXISTS remove_draw AFTER DELETE ON draws BEGIN
  DELETE FROM entrants WHERE campaign=OLD.id;
  DELETE FROM draw_flags WHERE id=OLD.id;
 END;
 CREATE INDEX IF NOT EXISTS entrant_user ON entrants(u);`);
 const read='SELECT draws.*,coalesce(trial,0) AS trial,awarded FROM draws LEFT JOIN draw_flags USING(id)';
 const get=id=>db.prepare(read+' WHERE id=?').get(id);
 const entry=(id,user)=>db.prepare('SELECT * FROM entrants WHERE campaign=? AND u=?').get(id,hash(user));
 const proof=(id,u,code)=>'P-'+hash('proof:'+id+':'+u+':'+code).slice(0,12).toUpperCase();
 function ticket(id,user){
  const row=entry(id,user);
  if(row?.code)return {code:row.code,proof:proof(id,row.u,row.code)};
 }
 return {
  get,ticket,
  list:()=>db.prepare(read+' ORDER BY opened DESC').all(),
  open(id,label,end,t,story=false,trial=false){
   if(end<=t||end>t+30*DAY)return;
   db.exec('BEGIN');
   try{
    db.prepare('INSERT INTO draws(id,label,opened,end,story) VALUES (?,?,?,?,?)').run(id,label,t,end,Number(story));
    if(trial)db.prepare('INSERT INTO draw_flags(id,trial) VALUES (?,1)').run(id);
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e}
   return get(id);
  },
  stop(id,t){db.prepare('UPDATE draws SET end=min(end,?) WHERE id=?').run(t,id)},
  remove(id,t){return db.prepare('DELETE FROM draws WHERE id=? AND end<=?').run(id,t).changes===1},
  award(id,code,t){
   const r=get(id);
   if(!r||active(r,t)||r.awarded||!db.prepare('SELECT 1 FROM entrants WHERE campaign=? AND code=?').get(id,code))return false;
   db.prepare('INSERT INTO draw_flags(id,awarded) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET awarded=excluded.awarded').run(id,t);
   return true;
  },
  visit(id,user,t){
   if(!active(get(id),t))return;
   const u=hash(user);
   db.prepare(`INSERT OR IGNORE INTO entrants(campaign,u,started,fresh)
    SELECT ?,?,?,NOT EXISTS(SELECT 1 FROM first_contact WHERE fingerprint=?)`).run(id,u,t,hash('first:'+u));
  },
  issue(id,user,t){
   if(!active(get(id),t))return;
   db.prepare('UPDATE entrants SET code=?,issued=? WHERE campaign=? AND u=? AND code IS NULL')
    .run('SQ-'+token().toUpperCase(),t,id,hash(user));
   return ticket(id,user);
  },
  check(id,code,identity){
   const row=db.prepare('SELECT * FROM entrants WHERE campaign=? AND code=?').get(id,code);
   if(!row||!identity)return 'invalid';
   if(identity.startsWith('P-'))return proof(id,row.u,code)===identity?'proof':'invalid';
   return /^[1-9]\d{0,15}$/.test(identity)&&hash(identity)===row.u?'id':'invalid';
  },
  report(id,t){
   const totals=db.prepare('SELECT count(*) visits,sum(fresh) fresh,count(code) issued,sum(CASE WHEN code IS NOT NULL THEN fresh ELSE 0 END) newIssued FROM entrants WHERE campaign=?').get(id);
   const retention=get(id)?.trial?[]:[1,7].map(n=>{
    const cohort=db.prepare('SELECT u,issued FROM entrants WHERE campaign=? AND issued IS NOT NULL').all(id);
    const returned=db.prepare("SELECT 1 FROM stats WHERE d=? AND u=? AND event!='inline' LIMIT 1");
    let done=0,hits=0;
    for(const row of cohort){
     const target=day(new Date(row.issued+n*DAY));
     if(target>=day(new Date(t)))continue;
     done++;if(returned.get(target,row.u))hits++;
    }
    return 'D'+n+' · '+(done?hits+' / '+done:'—');
   });
   return {...totals,retention};
  },
  erase:u=>db.prepare('DELETE FROM entrants WHERE u=?').run(u),
  prune(t){
   db.prepare('DELETE FROM draws WHERE end<=?').run(t-30*DAY);
  }
 };
}

export function drawInbox(clock=Date.now){
 const pending=new Map(),confirmations=new Map();
 return async function handle(update,{store,api,metrics,load,profile}){
  const cb=update.callback_query,m=cb?.message||update.message,user=cb?.from||m?.from;
  if(!user||user.is_bot||m?.chat?.type!=='private'||m.chat.id!==user.id||m.sender_chat)return false;
  const uid=user.id,now=clock(),text=m.text?.trim()||'',draw=metrics.draw;
  const tr=(ru,en)=>locale(user)==='ru'?ru:en;
  const start=!cb&&text.match(/^\/start(?:@FaceitOriginalBot)? draw_([a-f0-9]{12})$/);
  const action=cb?.data?.match(/^give:([a-z]+)(?::([a-f0-9]{12}))?$/);
  const draft=pending.get(uid);
  pending.delete(uid);
  if(!start&&!action&&(cb||!draft||text.startsWith('/')))return false;
  const op=start?'start':action?.[1]||draft.op,id=start?.[1]||action?.[2]||draft?.id;
  const btn=(text,op,id)=>({text,callback_data:'give:'+op+(id?':'+id:'')});
  const home={text:tr('🏠 Меню','🏠 Menu'),callback_data:'d:0:home'};
  const list=btn(tr('🎁 Розыгрыши','🎁 Giveaways'),'list');
  const reply=async(text,rows=[],protect=true)=>{
   await api('sendMessage',{chat_id:uid,text,protect_content:protect,link_preview_options:{is_disabled:true},
    reply_markup:{inline_keyboard:[...rows,[home]]}});
   return true;
  };
  if(cb)await api('answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{});
  if(!['start','join','nick','proof'].includes(op)&&!isReportOwner(update,store))return true;
  if(!cb&&!start&&(draft.until<=now||/^(отмена|cancel)$/i.test(text)))return reply(tr('Ввод завершён.','Input closed.'));
  store.set('draft:'+uid+':0:'+uid,'');
  const wait=(op,data={})=>{
   for(const [k,v] of pending)if(v.until<=now)pending.delete(k);
   if(pending.size>=2000)pending.delete(pending.keys().next().value);
   pending.set(uid,{op,id,until:now+600000,...data});
  };
  const r=draw.get(id||'');
  const back=[[list]];
  const trialLabel=tr('🧪 Тест · ','🧪 Test · ');
  // Short-lived, one-use buttons. An old forwarded or cancelled prompt cannot mutate a campaign.
  const prior=confirmations.get(uid);
  confirmations.delete(uid);
  const confirm=(label,next,key,code)=>{
   const nonce=token();
   confirmations.set(uid,{next,key,nonce,code,until:now+120000});
   return btn(label,next,nonce);
  };
  if(['again','remove','award'].includes(op)){
   if(!prior||prior.next!==op||prior.nonce!==id||prior.until<=now)
    return reply(tr('Подтверждение устарело.','Confirmation expired.'),back);
   const x=draw.get(prior.key);
   if(!x||active(x,now))return reply(tr('Сначала закрой розыгрыш.','Close the giveaway first.'),back);
   const cancel=btn(tr('Отмена','Cancel'),'show',x.id);
   if(op==='again')return reply(x.label+' · '+stamp(x.end)+'\n'+tr('Удалить все коды и статистику этой кампании навсегда?','Permanently delete all codes and this campaign report?'),
    [[confirm(tr('Да, удалить навсегда','Permanently delete'),'remove',x.id)],[cancel]]);
   if(op==='remove')return reply(draw.remove(x.id,now)?tr('Кампания и коды удалены.','Giveaway and codes deleted.'):tr('Удаление отменено.','Deletion cancelled.'),back);
   const ok=draw.award(x.id,prior.code,now);
   return reply(ok?tr('✅ Приз отмечен как выданный.','✅ Prize marked as delivered.'):tr('Проверь статус кампании.','Check campaign status.'),[[btn(tr('Открыть','Open'),'show',x.id)]]);
  }
  const detail=btn(tr('Обновить','Refresh'),'show',id);
  if(op==='list'){
   const rows=draw.list().map(x=>[btn((x.trial?trialLabel:'')+(x.awarded?'✅ ':active(x,now)?'🟢 ':'⚪ ')+x.label+' · '+stamp(x.end),'show',x.id)]);
   return reply(tr('🎁 Розыгрыши · время Москвы','🎁 Giveaways · Moscow time'),[[btn(tr('Создать','Create'),'new'),btn(tr('🧪 Тест','🧪 Test'),'test')],...rows.slice(0,90)]);
  }
  if(op==='test'){
   const key=token();
   wait('confirm',{id:key,end:now+3600000,label:'TEST '+key.slice(0,4),trial:true});
   return reply(tr('🧪 Тест на час. Отдельные счётчики, без сохранения нового ника и без отправки в Concu.','🧪 One-hour test. Separate counters. No nickname saved or Concu submission.'),
    [[btn(tr('Со сторис','With story'),'stories',key),btn(tr('Только код','Code only'),'open',key)],...back]);
  }
  if(op==='new'){
   wait('setup',{id:token()});
   return reply(tr('Введи дату и время окончания по Москве и название в одной строке. До 30 суток. Пример','Enter the Moscow deadline and title on one line. Up to 30 days. Example')+'\n'+stamp(now+3*DAY).slice(0,16)+' CS2',back);
  }
  if(op==='setup'&&!cb){
   const parts=text.match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d) ([^\n]{1,36})$/);
   const end=parts&&Date.parse(parts[1]+'T'+parts[2]+':00+03:00');
   if(!end||end<=now||end>now+30*DAY||stamp(end).slice(0,16)!==text.slice(0,16)){
    wait('setup');return reply(tr('Проверь дату и формат. Повтори ввод.','Check date and format. Try again.'),back);
   }
   wait('confirm',{end,label:parts[3]});
   return reply(parts[3]+' · '+stamp(end),[[btn(tr('Открыть · сторис обязательна','Open · story required'),'stories',id)],[btn(tr('Открыть · только код','Open · code only'),'open',id)],...back]);
  }
  if(op==='open'||op==='stories'){
   if(draft?.op!=='confirm'||draft.id!==id||draft.until<=now||!draw.open(id,draft.label,draft.end,now,op==='stories',draft.trial))
    return reply(tr('Создай кампанию заново.','Start again.'),back);
  }
  const campaign=r||draw.get(id||'');
  if(!campaign)return reply(tr('Розыгрыш недоступен.','Giveaway unavailable.'));
  if(op==='delete'&&!active(campaign,now)){
   return reply(campaign.label+' · '+stamp(campaign.end)+'\n'+tr('Удалить розыгрыш? Ссылка перестанет работать.','Delete giveaway? The link will stop working.'),
    [[confirm(tr('Продолжить удаление','Continue deletion'),'again',id)],[btn(tr('Отмена','Cancel'),'show',id)]]);
  }
  if(op==='close')return reply(campaign.label+'\n'+tr('Закрыть досрочно? Возобновить нельзя.','Close early? This cannot be undone.'),[[btn(tr('Да, закрыть','Confirm close'),'stop',id)],[detail]]);
  if(op==='stop')draw.stop(id,now);
  if(['show','open','stories','stop'].includes(op)){
   const x=draw.get(id),a=draw.report(id,now),on=active(x,now);
   const url='https://t.me/FaceitOriginalBot?start=draw_'+id;
   return reply([(x.trial?trialLabel:'')+x.label,...(x.awarded?[tr('✅ Приз выдан · ','✅ Prize delivered · ')+stamp(x.awarded)]:[]),x.story?tr('Сторис обязательна · ручная проверка','Story required · manual review'):tr('Только код','Code only'),(on?tr('До ','Until '):tr('Закрыт · ','Closed · '))+stamp(x.end),url,'',
    tr('Запустили · ','Unique starts · ')+a.visits,tr('Из них новые · ','New users · ')+(a.fresh||0),
    tr('Получили код · ','Codes issued · ')+a.issued+' ('+(a.visits?Math.round(a.issued/a.visits*100)+'%':'—')+')',
    tr('Новые с кодом · ','New with code · ')+(a.newIssued||0),
    x.trial?tr('В общую аналитику не входит','Excluded from general analytics'):tr('Возврат после выдачи · Самара','Return after issue · Samara'),...a.retention].join('\n'),
    [[{text:tr('Скопировать ссылку','Copy link'),copy_text:{text:url}}],[detail,btn(tr('Проверить','Verify'),'verify',id)],...(on?[[btn(tr('Закрыть','Close'),'close',id)]]:[[btn(tr('Удалить','Delete'),'delete',id)]]),...back],false);
  }
  if(op==='verify'){
   wait('check');return reply(tr('Введи код из Concu и числовой Telegram ID победителя через пробел. Если ID нет, вместо него введи подтверждение P-…','Enter the Concu code and numeric Telegram ID separated by a space. If unavailable, use P-… instead of ID.')+'\nSQ-XXXXXXXXXXXX 123456789',[[detail]]);
  }
  if(op==='check'&&!cb){
   const [code,value,extra]=text.toUpperCase().split(/\s+/);
   const status=extra?'invalid':draw.check(id,code,value);
   const award=status!=='invalid'&&!active(campaign,now)&&!campaign.awarded?
    [[confirm(tr('Подтверждаю · приз выдан','Confirm prize delivered'),'award',id,code)]]:[];
   return reply(status==='id'?tr('✅ Код и Telegram ID совпадают.','✅ Code and Telegram ID match.'):
    status==='proof'?tr('🟡 Пара кодов верна. Личность не подтверждена.','🟡 Codes match. Identity not verified.'):
    tr('❌ Совпадения нет. Проверь ввод и кампанию.','❌ No match. Check input and campaign.'),[...award,[btn(tr('Ещё проверка','Check again'),'verify',id)],[detail]]);
  }
  if(!['start','join','nick','proof'].includes(op))return true;
  if(start&&active(r,now)){
   draw.visit(id,uid,now);
   if(!r.trial)metrics.record(update,'start','giveaway',new Date(now));
  }
  const heading=(r.trial?trialLabel:'🎁 ')+r.label+' · '+stamp(r.end);
  const rules=r.story?tr('Опубликуй профиль через «В историю». Нажми «Участвую» и пришли в Concu скриншот опубликованной истории с кодом в подписи. Сам код в сторис не показывай.','Post your profile to your story. Tap the participation button. Send a screenshot of the published story to Concu with the code in its caption. Keep the code out of the story.'):tr('Нажми «Участвую» в посте и отправь код в Concu до дедлайна.','Tap the participation button in the post and send your code to Concu before the deadline.');
  const show=t=>reply(heading+'\n\n'+t.code+'\n\n'+(r.trial?tr('Тест. Не публикуй историю и не отправляй код в Concu.','Test only. Do not publish or submit to Concu.'):rules),
   [[{text:tr('Скопировать код','Copy code'),copy_text:{text:t.code}}],...(r.trial?[]:[[{text:tr('Мой профиль','My profile'),callback_data:'d:'+uid+':mine'}]]),
   [btn(tr('Подтверждение победителя','Winner confirmation'),'proof',id)]],false);
  const issued=draw.ticket(id,uid);
  if(op==='proof'&&issued&& !active(r,now))return reply(tr('Только для победителя. Передай лично организатору после итогов.','Winners only. Send privately to the organizer after the draw.')+'\n'+issued.proof,[[{text:tr('Копировать','Copy'),copy_text:{text:issued.proof}}]],false);
  if(issued&&op==='proof'&&active(r,now))return reply(tr('Подтверждение доступно после закрытия регистрации.','Confirmation is available after registration closes.'));
  if(issued)return active(r,now)?show(issued):reply(tr('Регистрация закрыта. Твой код','Registration closed. Your code')+'\n'+issued.code,[[btn(tr('Подтверждение победителя','Winner confirmation'),'proof',id)]]);
  const closed=()=>reply(tr('Регистрация закрыта.','Registration closed.'));
  if(!active(r,now))return closed();
  const mine=store.get('player:'+uid);
  if(op==='nick'&&cb)return true;
  const nick=op==='nick'?text:mine;
  const retry=()=>{
   if(!mine)wait('nick');
   return reply(tr('Не удалось проверить профиль CS2. ','Could not verify CS2 profile. ')+(mine?tr('Проверь ник в настройках или повтори.','Check settings or retry.'):tr('Введи ник ещё раз.','Enter your nickname again.')),
    mine?[[btn(tr('Повторить','Retry'),'join',id)],[{text:tr('Настройки','Settings'),callback_data:'d:'+uid+':settings'}]]:[]);
  };
  if(!nick){
   wait('nick');
   return reply(heading+'\n\n'+tr('Введи свой ник FACEIT.','Enter your FACEIT nickname.')+'\n'+(r.trial?tr('Ник не сохранится.','Nickname will not be saved.'):
    tr('Сохраним ник и выдадим один код на аккаунт. Данные розыгрыша храним до 30 дней после закрытия.','We save your nickname and issue one code per account. Entries expire 30 days after closing.'))+
    (r.story?tr('\nДля участия нужна сторис профиля.','\nA profile story is required.'):''));
  }
  if(!/^[-_a-zA-Z0-9]{1,32}$/.test(nick))return retry();
  let player;
  try{player=await load(nick)}catch{return retry()}
  if(player?.error||!player?.nick)return retry();
  const t=draw.issue(id,uid,clock());
  if(!t)return closed();
  if(!mine&&!r.trial)await setNick(store,uid,player.nick);
  await show(t);
  // Keep the entry code out of shareable photos, captions and inline caches.
  if(profile)await profile(player,r.trial?[]:[[{text:tr('🗺 Карты','🗺 Maps'),callback_data:'d:'+uid+':maps:'+player.nick},
   {text:tr('📊 Форма','📊 Form'),callback_data:'d:'+uid+':form:'+player.nick}]],!!r.trial).catch(()=>{});
  return true;
 };
}
