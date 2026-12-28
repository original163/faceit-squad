import {version} from './version.js'
import {locale} from './language.js'

const releaseNotes={
 '1.3.0':{
  ru:'📣 FACEIT Squad обновился до v1.3.0!\n\n'+
   'Теперь статистика доступна прямо в вашем чате: Мой профиль, Моя форма (20/50/100 матчей), Мои карты, Мои достижения, Сравнение и Рейтинг чата.\n\n'+
   'Чтобы увидеть карточку друга из рейтинга этого чата, ответьте на его сообщение «Показать профиль» (/profile). Чтобы сравнить себя с ним — «Сравнить» (/compare).\n\n'+
   'Сохраните свой ник один раз в личке с ботом и откройте /menu. После успешной отправки карточки бот удалит вызвавшую команду, если у него есть соответствующие права.\n\n'+
   '@FaceitOriginalBot',
  en:'📣 FACEIT Squad has been updated to v1.3.0!\n\n'+
   'Stats are now available directly in your group: My profile, My form (20/50/100 matches), My maps, My achievements, Compare and Leaderboard.\n\n'+
   'Reply to a friend on this group leaderboard with /profile to see their stats, or /compare to compare with them.\n\n'+
   'Save your nickname once in private, then open /menu in the group. The bot removes an invoking command only after its card is delivered and if it has permission.\n\n'+
   '@FaceitOriginalBot'
 }
}
const read=async(store,key)=>{try{return JSON.parse(await store.get(key)||'null')}catch{return null}}
const configKey=chat=>'announce:'+chat
const markerKey=(v,chat)=>'original:release-announcement:'+v+':'+chat
const scopeNames=['shared','team','weekly']
const groupType=t=>['group','supergroup'].includes(t)
const validChat=n=>Number.isSafeInteger(n)&&n<0
const isAdmin=async(api,chat,id)=>{
 try{const users=await api('getChatAdministrators',{chat_id:chat});return Array.isArray(users)&&users.some(a=>a.user?.id===id&&['creator','administrator'].includes(a.status))}catch{return false}
}
const enabled=async(store,chat)=>(await store.get(configKey(chat)))!=='off'

export async function announcementSettings({op,store,api,chat,id,lang,btn,home,send,denied}){
 const tr=(ru,en)=>lang==='ru'?ru:en
 if(!await isAdmin(api,chat,id))return denied(tr('Анонсами управляет администратор группы.','Only group admins can manage announcements.'))
 if(op==='announceoff'||op==='announceon')await store.set(configKey(chat),op==='announceoff'?'off':'on')
 const on=await enabled(store,chat)
 return send(tr('🔔 <b>Анонсы обновлений</b>','🔔 <b>Release announcements</b>')+'\n\n'+(on?tr('🟢 Включены','🟢 Enabled'):tr('⚪ Отключены','⚪ Disabled'))+
  '\n\n'+tr('Не более одного короткого сообщения на версию.','At most one short message per version.'),
  [[on?btn(tr('Отключить','Disable'),'announceoff','danger'):btn(tr('Включить','Enable'),'announceon','success')],[home()]])
}

// Only a real posted announcement for this exact chat and message accepts a
// callback. No callback can publish an announcement or bypass admin opt-out.
export async function releaseCallback({m,cb,store,api,kv,openMenu}){
 if(!groupType(m?.chat?.type)||!cb?.data?.startsWith('a:'))return false
 const chat=m.chat.id,id=cb.from?.id,lang=locale(cb.from),tr=(ru,en)=>lang==='ru'?ru:en
 const answer=(text,show_alert=false)=>api('answerCallbackQuery',{callback_query_id:cb.id,text,show_alert}).catch(()=>{})
 const action=cb.data.match(/^a:(\d{1,5}\.\d{1,5}\.\d{1,5}):(menu|off)$/)
 if(!action||!validChat(chat)||!Number.isSafeInteger(id)||id<=0||cb.from.is_bot){await answer(tr('Кнопка недоступна.','This button is unavailable.'),true);return true}
 const marker=await kv.get(markerKey(action[1],chat),{consistent:true})
 if(marker?.status!=='sent'||marker.message!==m.message_id){await answer(tr('Откройте /menu.','Open /menu.'),true);return true}
 if(action[2]==='off'){
  if(!await isAdmin(api,chat,id)){await answer(tr('Только администратор группы может отключить анонсы.','Only a group admin can disable announcements.'),true);return true}
  await store.set(configKey(chat),'off')
  await answer(tr('Анонсы отключены для этой группы.','Announcements disabled for this group.'),true)
 }else{
  await answer(tr('Открываю меню…','Opening menu…'))
  await openMenu()
 }
 return true
}

function markup(v,lang){
 const ru=lang==='ru'
 return {inline_keyboard:[
  [{text:ru?'🎮 Открыть меню':'🎮 Open menu',callback_data:'a:'+v+':menu'},
   {text:ru?'👤 Ввести ник':'👤 Enter nickname',url:'https://t.me/FaceitOriginalBot?start=go_profile'}],
  [{text:ru?'🔕 Отключить анонсы':'🔕 Disable announcements',callback_data:'a:'+v+':off'}]
 ]}
}
function nextPage(scope,cursor){if(cursor)return {scope,cursor};const next=scopeNames[scopeNames.indexOf(scope)+1];return next?{scope:next}:null}

// Explicit rollout only. No schedule and no startup broadcast. Three known
// state prefixes are browsed in bounded, caller-controlled pages. Overlapping
// prefixes are safe because the durable claim is version + verified group.
export async function releasePage(input={},deps){
 const {kv,store,api,lock,prefix}=deps
 const {version:requested,mode='preview',scope='shared',cursor}=input
 if(requested!==version||!Object.hasOwn(releaseNotes,version)||!['send','preview'].includes(mode)||!scopeNames.includes(scope))throw Error('Explicit current release version and valid mode required')
 const bot=await api('getMe',{})
 if(bot?.username?.toLowerCase()!=='faceitoriginalbot'||!Number.isSafeInteger(bot.id)||bot.id<=0||(await kv.get('original:mode',{consistent:true}))!==true)throw Error('Original production required')
 const start=prefix+scope+':'
 const page=await kv.list({prefix:start,cursor:cursor??undefined,limit:8})
 const result={version,mode,scope,scanned:0,eligible:0,sent:0,skipped:0,already:0,optOut:0,busy:0,unverified:0,uncertain:0,rejected:0,rateLimited:false,next:nextPage(scope,page.cursor)}
 for(const key of page.keys){
  result.scanned++
  if(typeof key!=='string'||!key.startsWith(start)){result.skipped++;continue}
  const suffix=key.slice(start.length),chat=Number(suffix)
  if(!validChat(chat)||String(chat)!==suffix){result.skipped++;continue}
  // Do not infer group identity solely from a negative ID or imported state.
  // Verify membership of this exact bot and chat before any send.
  const marker=markerKey(version,chat)
  if(await kv.get(marker,{consistent:true})){result.already++;continue}
  if(!await enabled(store,chat)){result.optOut++;continue}
  let meta,member
  try{meta=await api('getChat',{chat_id:chat});if(meta?.id!==chat||!groupType(meta.type)){result.unverified++;continue}
   member=await api('getChatMember',{chat_id:chat,user_id:bot.id})
  }catch{result.unverified++;continue}
  if(member?.user?.id!==bot.id||!['creator','administrator','member'].includes(member.status)&&!(member.status==='restricted'&&member.is_member&&member.can_send_messages)){
   result.unverified++;continue
  }
  result.eligible++
  if(mode==='preview')continue
  const completed=await lock(chat,chat,async()=>{
   if(!await enabled(store,chat)){result.optOut++;return}
   // Claim before the API call. Never repeat an ambiguous dispatch, including
   // transport timeouts or a crash after Telegram accepted the message.
   const claim={status:'claimed',at:Date.now()}
   if(!(await kv.compareAndSwap(marker,null,claim)).ok){result.already++;return}
   const shared=await read(store,'shared:'+chat),weekly=await read(store,'weekly:'+chat)
   const lang=(shared?.lang??weekly?.lang)==='en'?'en':'ru'
   const topic=meta.is_forum&&Number.isSafeInteger(shared?.topic)&&shared.topic>0?shared.topic:undefined
   const body={chat_id:chat,text:releaseNotes[version][lang],disable_notification:true,reply_markup:markup(version,lang),...(topic?{message_thread_id:topic}:{})}
   let response
   try{response=await api('sendMessage',body)}
   catch(e){
    // Telegram explicit rejection is known not to have delivered; a transport
    // timeout is not. Both are retained durably for operator review, not retried.
    const rejected=[400,403,429].includes(e?.code)
    if(rejected)result.rejected++;else result.uncertain++
    if(e?.code===429){result.rateLimited=true;result.retryAfter=Number.isFinite(e.retry)?Math.max(1,e.retry):60}
    try{await kv.set(marker,{...claim,status:rejected?'rejected':'uncertain',code:rejected?e.code:undefined})}catch{}
    return
   }
   if(!Number.isSafeInteger(response?.message_id)||response.message_id<=0){result.uncertain++;return}
   try{await kv.set(marker,{...claim,status:'sent',message:response.message_id});result.sent++}catch{result.uncertain++}
  })
  if(!completed)result.busy++
  if(result.rateLimited||result.uncertain){result.next={scope,...(cursor?{cursor}:{})};break}
 }
 return result
}
