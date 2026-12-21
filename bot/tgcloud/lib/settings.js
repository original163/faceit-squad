import {fallbackZone,byCode,zoneName,picker,localTime} from './zones.js';
const valid=n=>typeof n==='string'&&/^[-_a-z0-9]{1,32}$/i.test(n);
const same=(a,b)=>a?.toLowerCase()===b?.toLowerCase();
const periods=[10,20,50,100];
const themes=['classic','minimal','neon'];
export const settingsActions=new Set(['privacy','erase','purge','settings','account','goal','target','custom','ungoal','favorites','addfav','removefav','appearance','theme','toggle','period','window','zones','zone']);
export async function prefs(store,id){
 const saved=JSON.parse(await store.get('prefs:'+id)||'{}');
 return {zone:fallbackZone,theme:'classic',limit:20,favorites:[],...saved};
}
export async function setNick(store,id,nick){
 const key='player:'+id;
 if(!nick||!same(await store.get(key),nick))await store.set('goal:'+id,'');
 await store.set(key,nick);
}
export async function getGoal(store,id,mine){
 if(!mine)return;
 const goal=JSON.parse(await store.get('goal:'+id)||'null');
 if(goal&&same(goal.nick,mine))return goal.elo;
}
export function progress(p,lang){
 if(!p.goal||!Number.isFinite(p.elo))return;
 const left=Math.max(0,p.goal-p.elo);
 const fraction=Math.min(1,Math.max(0,p.elo/p.goal));
 const percent=left?Math.min(99,Math.round(fraction*100)):100;
 const label=lang==='ru'?'Цель':'Goal';
 const status=left?(lang==='ru'?'Осталось '+left+' Elo':left+' Elo to go'):(lang==='ru'?'Цель достигнута!':'Goal reached!');
 return {left,fraction,percent,status,label,text:label+'  ·  '+p.elo+' / '+p.goal+' Elo   ·   '+percent+'%\n'+status};
}
export function styled(p,settings){
 const {theme,art,noFlag,zone}=settings;
 return {...p,...(theme!=='classic'?{theme}:{}),...(art?{avatar:''}:{}),...(noFlag?{country:''}:{}),...(zone!==fallbackZone?{zone}:{})};
}
export async function settings({op,nick,mine,id,lang,store,load,send,home,prompt,btn,input,t,options}){
 const tr=(ru,en)=>lang==='ru'?ru:en;
 const save=()=>store.set('prefs:'+id,JSON.stringify(options));
 const back=[btn(tr('‹  Настройки','‹  Settings'),'settings'),home()];
 const profile=()=>btn(t('👤  Мой профиль'),'mine','primary');
 const title=tr('⚙️  Настройки','⚙️  Settings');
 const fav=tr('⭐  Избранное','⭐  Favorites');
 const goalLabel=tr('🎯  Цель по Elo','🎯  Elo goal');
 const design=tr('🎨  Оформление','🎨  Appearance');
 const period=tr('📈  Статистика','📈  Statistics');
 const zoneLabel=tr('🌍  Часовой пояс','🌍  Time zone');
 const account=tr('👤  Профиль','👤  Profile');
 const privacy=tr("🔐 Мои данные","🔐 My data");
 const themeLabels=tr(['Классика','Минимализм','Неон'],['Classic','Minimal','Neon']);
 const goal=await getGoal(store,id,mine);
 if(op==='zones'){
  const {heading,rows}=picker(options.zone,lang,nick,btn);
  return send(heading,rows);
 }
 if(op==='zone'&&byCode(nick)){
  options.zone=byCode(nick);
  await save();
 }
 if(op==='settings'||op==='zone'){
  const summary=[
   '<b>'+title+'</b>','',
   (mine?'<b>'+mine+'</b>':tr('Ник не выбран','No nickname'))+'   ·   '+(goal?tr('Цель ','Goal ')+goal+' Elo':tr('Без цели','No goal')),
   zoneName(options.zone,lang)+'   ·   '+localTime(Date.now(),options.zone).time,
   themeLabels[themes.indexOf(options.theme)]+'   ·   '+tr('Форма за ','Form over ')+options.limit+tr(' игр',' games')
  ].join('\n');
  return send(summary,[[btn(account,'account'),btn(goalLabel,'goal')],[btn(fav,'favorites'),btn(period,'period')],
   [btn(design,'appearance'),btn(zoneLabel,'zones')],[btn(privacy,'privacy'),home()]]);
 }
 if(op==='privacy'){
  return send(privacy+'\n\n'+tr(
   'Храним привязку Telegram к нику, настройки, цель, избранное и участие в рейтингах. Ник отправляется в FACEIT для запроса публичной статистики. В группе ответы видят все. При экспорте Stories картинка временно передаётся редактору.\n\nДля аналитики используем код вместо Telegram ID. События хранятся 90 дней, дата первого обращения — до удаления. Записи розыгрыша удаляем через 30 дней после закрытия. Удаление данных аннулирует код. Зашифрованные копии ротируются ежедневно, срок хранения до 7 дней.',
   'We store your Telegram link to a nickname, preferences, goal, favorites and leaderboard entries. We send the nickname to FACEIT for public stats. Group replies are public to the group. Stories temporarily sends the image to the editor.\n\nAnalytics uses a code instead of your Telegram ID. Events expire after 90 days. We retain first contact until deletion. Giveaway entries expire 30 days after closing. Deleting your data voids your code. Encrypted backups rotate daily and expire after 7 days.'),
   [[btn(tr('Удалить мои данные','Delete my data'),'erase','danger')],back]);
 }
 if(op==='erase'||op==='purge'){
  if(!store.confirm)return send(tr('Недоступно','Unavailable'),[back]);
  if(op==='purge'){
   const ok=nick&&store.confirm(id,nick);
   return send(ok?tr('Данные удалены.','Data deleted.'):tr('Подтверждение истекло.','Confirmation expired.'),[[home()]]);
  }
  const token=store.confirm(id);
  return send(tr('Удалить профиль, настройки, цель, избранное, участие во всех рейтингах и личные записи аналитики? Сообщения Telegram и права владельца останутся. Копии хранятся до 7 дней. Отменить удаление нельзя.',
    'Delete your profile, preferences, goal, favorites, all leaderboard entries and individual analytics records? Telegram messages and owner permissions remain. Backups expire in 7 days. This is permanent.'),
    [[btn(tr('Удалить навсегда','Delete permanently'),'purge:'+token,'danger')],[btn(tr('Отмена','Cancel'),'account')]]);
 }
 if(op==='account'){
  const name=mine?'<b>'+mine+'</b>':tr('Ник ещё не сохранён.','No saved nickname yet.');
  return send(account+'\n\n'+name+'\n'+tr('Смена или удаление ника сбросит цель по Elo.','Changing or removing your nickname clears your Elo goal.'),
   [...(mine?[[profile()]]:[]),[btn(mine?t('✏️  Сменить ник'):t('👤  Сохранить свой ник'),'save'),...(mine?[btn(t('Забыть ник'),'reset','danger')]:[])],[btn(tr('Удалить мои данные','Delete my data'),'erase','danger')],back]);
 }
 if(['goal','target','custom','ungoal'].includes(op)){
  if(!mine)return send(tr('Сначала сохрани свой ник FACEIT.','Save your FACEIT nickname first.'),[[btn(t('👤  Сохранить свой ник'),'save')],back]);
  const ask=tr('Введи цель от 100 до 10 000 Elo, например 2000.','Enter an Elo goal from 100 to 10,000, e.g. 2000.');
  if(op==='custom'&&!input)return prompt('custom',ask);
  let value=goal;
  if(op==='custom'||op==='target'){
   const raw=op==='custom'?input:nick;
   if(!/^\d{3,5}$/.test(raw)||+raw<100||+raw>10000)return prompt('custom',ask);
   value=Number(raw);
  }
  if(op==='ungoal')value=undefined;
  if(op!=='goal')await store.set('goal:'+id,value?JSON.stringify({nick:mine,elo:value}):'');
  const p=await load(mine);
  const state=progress({...p,goal:value},lang);
  const bar=state?'\n<code>'+'█'.repeat(Math.floor(state.fraction*16))+'░'.repeat(16-Math.floor(state.fraction*16))+'</code>':'';
  const info=state?state.text+bar:(value?tr('Цель ','Goal ')+value+' Elo':tr('Выбери цель или введи свою.','Pick a goal or enter your own.'));
  const targets=[1500,2000,2500,3000];
  return send('<b>'+goalLabel+'</b>   ·   '+mine+'\n\n'+info+'\n\n'+
   tr('Прогресс виден в личке и на картинках из неё.','Progress appears in private chat and images exported from it.'),
   [targets.map(v=>btn(String(v),'target:'+v,v===value?'success':undefined)),
    [btn(tr('✏️  Своя цель','✏️  Custom goal'),'custom'),...(value?[btn(tr('Убрать цель','Clear goal'),'ungoal')]:[])],[profile()],back]);
 }
 if(['favorites','addfav','removefav'].includes(op)){
  const list=options.favorites;
  let note='';
  if(op==='removefav'&&valid(nick)){
   options.favorites=list.filter(n=>!same(n,nick));await save();
  }
  if(op==='addfav'){
   const name=nick||input;
   if(list.length>=10)note=tr('Можно добавить до 10 игроков.','You can add up to 10 players.');
   else if(!valid(name))return prompt('addfav',tr('Введи ник игрока FACEIT.','Enter a FACEIT nickname.'));
   else{
    const p=await load(name);
    if(p.error)note=t(p.error);
    else if(same(p.nick,mine))note=tr('Это твой профиль.','This is your profile.');
    else if(valid(p.nick)&&!list.some(n=>same(n,p.nick))){list.push(p.nick);await save()}
   }
  }
  const rows=options.favorites.map(n=>[btn(n,'view:'+n),...(mine&&!same(n,mine)?[btn('⚔️ VS','rival:'+n)]:[]),btn('✕','removefav:'+n)]);
  if(rows.length<10)rows.push([btn(tr('＋  Добавить игрока','＋  Add player'),'addfav','primary')]);
  return send('<b>'+fav+'</b>   ·   '+options.favorites.length+'/10\n\n'+(note||tr('Ник открывает профиль, ✕ удаляет из списка.','Tap a nickname to view the profile or ✕ to remove it.')),[...rows,back]);
 }
 if(['appearance','theme','toggle'].includes(op)){
  if(op==='theme'&&themes.includes(nick))options.theme=nick;
  if(op==='toggle'&&['art','noFlag'].includes(nick))options[nick]=!options[nick];
  if(op!=='appearance')await save();
  const picked=themes.indexOf(options.theme);
  return send('<b>'+design+'</b>\n\n'+tr('Выбери стиль профиля. Открой его, чтобы увидеть результат.','Pick a profile style. Open your profile to preview it.'),
   [themes.map((n,i)=>btn((picked===i?'✓ ':'')+themeLabels[i],'theme:'+n,picked===i?'primary':undefined)),
    [btn(options.art?tr('🖼  Игровой арт','🖼  Game art'):tr('👤  Аватар FACEIT','👤  FACEIT avatar'),'toggle:art'),
     btn(options.noFlag?tr('Флаг скрыт','Flag hidden'):tr('Флаг виден','Flag visible'),'toggle:noFlag')],[profile()],back]);
 }
 if(op==='period'||op==='window'){
  if(op==='window'){
   if(periods.includes(+nick))options.limit=+nick;
   if(nick==='profile')options.short=!options.short;
   await save();
  }
  return send('<b>'+period+'</b>\n\n'+tr('Период для формы и карт. Можно применить и к профилю. В VS всегда сравниваем за всё время.','Choose the range for form and maps. You can apply it to profiles too. VS always uses all-time stats.'),
   [periods.map(n=>btn((n===options.limit?'✓ ':'')+n,'window:'+n,n===options.limit?'primary':undefined)),
    [btn(account+'  ·  '+(options.short?tr('Последние ','Last ')+options.limit:t('За всё время'))+'  ⇄','window:profile')],
    [profile(),btn(t('📈  Моя форма'),'form')],back]);
 }
}
