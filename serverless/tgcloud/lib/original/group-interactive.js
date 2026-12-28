import {card,versus} from './inline.js'
import {showForm} from './form.js'
import {showMaps} from './maps.js'
import {achievements,awardText} from './achievements.js'
import {locale,translator} from './language.js'
import {chatMenu} from './chat-menu.js'

const valid=n=>typeof n==='string'&&/^[-_a-z0-9]{1,32}$/i.test(n)
const human=u=>Number.isSafeInteger(u?.id)&&u.id>0&&!u.is_bot
const esc=v=>String(v??'—').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
const isGroup=m=>['group','supergroup'].includes(m?.chat?.type)
const safe=m=>!m?.forward_origin&&!m?.forward_from&&!m?.forward_from_chat&&!m?.forward_sender_name&&!m?.via_bot&&!m?.sender_chat&&!m?.is_automatic_forward
const read=async(store,key)=>{try{return JSON.parse(await store.get(key)||'null')}catch{return null}}
const bindings=id=>'player:'+id
const publicPlayer=({goal,theme,zone,favorites,options,...p})=>p
const cardKey=(chat,id,mid)=>'draft:group:'+chat+':'+id+':'+mid
const ownActions=/^(?:mine|badges|compare|(?:form|trend|log)[b-d]?\d{0,2}|(?:allmaps|maps[a-e]?)\d{0,2}|arena[a-e][a-z]{7})$/
const groupActions={gmine:'mine',gform:'form',gmaps:'maps',gbadges:'badges',gcompare:'compare',gtop:'top',top:'top'}
const textActions=new Map([
 ['мой профиль','mine'],['моя форма','form'],['мои карты','maps'],['мои достижения','badges'],
 ['сравнение','compare'],['сравнить','compare'],['рейтинг чата','top'],
 ['показать профиль','friend'],['показать его профиль','friend']
])
const slashActions={myprofile:'mine',form:'form',maps:'maps',achievements:'badges',compare:'compare',rating:'top',profile:'friend'}

// Only explicit command text is interpreted. In particular we never search chat
// history, infer FACEIT handles from prose or use forwarded sender identities.
export function groupInteractiveRequest(m){
 if(!isGroup(m)||!safe(m)||!human(m.from))return null
 const text=m.text?.trim()||''
 let op
 const slash=text.match(/^\/([a-z]+)(?:@FaceitOriginalBot)?(?:\s+(20|50|100))?$/i)
 if(slash){
  op=Object.hasOwn(slashActions,slash[1].toLowerCase())?slashActions[slash[1].toLowerCase()]:undefined
  if(slash[2]){if(op!=='form')return null;op='form'+({20:'b',50:'c',100:'d'})[slash[2]]}
 }else{
  const normalized=text.replace(/^[/\\]/,'').replace(/\s+/g,' ').toLowerCase()
  op=textActions.get(normalized)
  const form=normalized.match(/^моя форма (20|50|100)$/)
  if(form)op='form'+({20:'b',50:'c',100:'d'})[form[1]]
 }
 if(!op)return null
 const source=m.reply_to_message
 if(source&&['friend','compare'].includes(op)){
  if(source.chat?.id!==m.chat.id||!Number.isSafeInteger(source.message_id)||source.message_id<=0)return {op:'badsource'}
  if(safe(source)&&human(source.from))return {op:op==='friend'?'friend':'duel',friend:source.from.id,source:source.message_id}
  // Keep the existing explicit nickname-reply path for channel posts and
  // messages without a human identity. Never interpret a forwarded identity.
  if(slash&&safe(source)&&!source.from)return null
  return {op:'badsource'}
 }
 return {op}
}

export async function groupInteractive({m,cb,store,load,games,api}){
 if(!isGroup(m))return false
 const user=cb?.from??m.from
 if(!human(user)||(!cb&&!safe(m)))return false
 const id=user.id,chat=m.chat.id,lang=locale(user),t=translator(lang),tr=(ru,en)=>lang==='ru'?ru:en
 const topic=m.is_topic_message?m.message_thread_id:undefined
 const answer=(text,show_alert=false)=>cb?api('answerCallbackQuery',{callback_query_id:cb.id,text,show_alert}).catch(()=>{}):undefined
 const url={text:tr('👤 Ввести свой ник','👤 Enter nickname'),url:'https://t.me/FaceitOriginalBot?start=go_profile'}
 let acknowledged=false
 const fail=async(text,link=false)=>{
  if(cb&&!acknowledged){await answer(text,true);return true}
  await api('sendMessage',{chat_id:chat,message_thread_id:topic,text,disable_notification:true,
   ...(link?{reply_markup:{inline_keyboard:[[url]]}}:{})})
  return true
 }
 const noNick=tr('Сначала введите свой ник. Откройте @FaceitOriginalBot в личке.','Enter your nickname first. Open @FaceitOriginalBot in private.')
 let request,state,active=false
 if(cb){
  if(cb.data==='d:0:member'){
   const roster=await read(store,'team:'+chat)||{}
   const saved=await store.get(bindings(id))
   if(!valid(saved)&&!Object.hasOwn(roster,String(id)))return fail(noNick,true)
   return false
  }
  const menu=cb.data?.match(/^d:0:(gmine|gform|gmaps|gbadges|gcompare|gtop|top)$/)
  const own=cb.data?.match(/^g:(\d+):([a-z]+[0-9]{0,2})(?::(\d+))?$/)
  if(!menu&&!own)return false
  if(menu){
   const shared=await read(store,'shared:'+chat)
   const buttons=m.reply_markup?.inline_keyboard?.flat()||[]
   const recap=menu[1]==='top'&&buttons.length===1&&buttons[0].callback_data==='d:0:top'
   if(!recap&&(!shared||shared.msg!==m.message_id))return fail(tr('Откройте последнее меню чата.','Open the latest group menu.'))
   request={op:groupActions[menu[1]]}
  }else{
   if(own[1]!==String(id))return fail(tr('Эта карточка другого участника. Откройте свой раздел в меню.','This is another participant’s card. Open your own section in the menu.'))
   state=await read(store,cardKey(chat,id,m.message_id))
   if(!state||state.until<Date.now()||state.topic!==(topic??null))return fail(tr('Кнопка устарела. Откройте раздел ещё раз.','This button expired. Open the section again.'))
   if(own[2]==='vs'&&own[3]&&state.chooser)request={op:'vs',rival:own[3]}
   else if(own[2]==='pick'&&own[3]&&state.chooser)request={op:'compare',page:Number(own[3])}
   else if(!own[3]&&ownActions.test(own[2])&&!state.chooser)request={op:own[2]}
   else return fail(tr('Кнопка недоступна.','This button is unavailable.'))
   active=true
  }
 }else request=groupInteractiveRequest(m)
 if(!request)return false
 let {op}=request
 if(op==='badsource')return fail(tr('Ответьте на обычное сообщение участника чата.','Reply to a regular message from a group participant.'))
 if(op==='friend'&&!request.friend)return fail(tr('Ответьте на сообщение игрока.','Reply to a player’s message.'))
 const mine=await store.get(bindings(id))
 let target=mine
 if(request.friend){
  const saved=await store.get(bindings(request.friend))
  const roster=await read(store,'team:'+chat)||{}
  const publicNick=Object.hasOwn(roster,String(request.friend))?roster[request.friend]:undefined
  // Saving a nickname in private is not consent to reveal its Telegram link.
  // Only an explicit, current membership in this exact group permits lookup.
  if(!valid(saved)||!valid(publicNick)||saved.toLowerCase()!==publicNick.toLowerCase())return fail(tr('Этот участник должен сохранить ник и вступить в рейтинг этого чата. Если ник изменился, выйдите из рейтинга и вступите снова.','This member must save their nickname and join this group leaderboard. If their nickname has changed, leave and join again.'))
  if(op==='friend')target=publicNick
  else request.rivalNick=publicNick
 }
 if(op!=='friend'&&!valid(mine))return fail(noNick,true)
 if(state&&state.nick!==mine)return fail(tr('Ваш ник изменился. Откройте раздел заново.','Your nickname changed. Open the section again.'))
 if(op==='top'){
  const callback=cb?{...cb,data:'d:0:top'}:undefined
  await chatMenu({m,cb:callback,requested:!cb,requestedOp:'top',lang,id,api,store,load})
  return true
 }
 const btn=(text,action,style)=>({text,callback_data:'g:'+id+':'+(action.split(':')[0]==='view'?'mine':action.split(':')[0]),...(style?{style}:{})})
 const privateLink={text:tr('🎮 Открыть FACEIT Squad','🎮 Open FACEIT Squad'),url:'https://t.me/FaceitOriginalBot?start=card'}
 const home=()=>privateLink
 const rowsForProfile=()=>[[btn(tr('📈 Моя форма','📈 My form'),'form'),btn(tr('🗺 Мои карты','🗺 My maps'),'maps')],
  [btn(tr('🏅 Достижения','🏅 Achievements'),'badges'),btn(tr('⚔️ Сравнить','⚔️ Compare'),'compare')],[home()]]
 const base={chat_id:chat,message_thread_id:topic,disable_notification:true,
  ...(request.source?{reply_parameters:{message_id:request.source,allow_sending_without_reply:false}}:{})}
 const clean=async result=>{
  // A text fallback is not confirmation of a rendered card. Never remove the
  // input if rendering, Telegram delivery, permissions or source reply failed.
  if(!cb&&result?.photo?.length&&Number.isSafeInteger(result.message_id)&&result.message_id>0&&
   Number.isSafeInteger(m.message_id)&&m.message_id>0&&m.message_id!==request.source)
   await api('deleteMessage',{chat_id:chat,message_id:m.message_id}).catch(()=>{})
 }
 const remember=async(result,chooser=false)=>{
  if(!Number.isSafeInteger(result?.message_id)||result.message_id<=0)return
  await store.set(cardKey(chat,id,result.message_id),JSON.stringify({nick:mine,topic:topic??null,until:Date.now()+600000,photo:!!result.photo?.length,chooser}))
 }
 const ack=async()=>{if(cb&&!acknowledged){acknowledged=true;await answer(tr('Загружаю статистику…','Loading stats…'))}}
 const send=async(text,rows,extra={},visual)=>{
  if(!visual?.players?.length){await fail(text);return null}
  const data={...base,text,parse_mode:'HTML',reply_markup:{inline_keyboard:rows},...extra}
  // Only cards bound to the current caller can be updated; do not edit the
  // shared/pinned menu, another member's card, or an arbitrary reply target.
  let sent
  if(active&&state.photo&&!state.chooser){
   const {message_thread_id,disable_notification,reply_parameters,...edit}=data
   try{sent=await api('editMessageText',{...edit,message_id:m.message_id},visual)}catch(e){
    if(e.unchanged)return {message_id:m.message_id,photo:[{}]}
    if(!e.missingMessage&&!e.uneditable)throw e
   }
  }
  if(!sent)sent=await api('sendMessage',data,visual)
  await clean(sent)
  if(op!=='friend')await remember(sent)
  if(active&&state.chooser&&sent?.photo?.length){
   // Remove only this bot-owned chooser's keyboard, not another message.
   try{await api('editMessageReplyMarkup',{chat_id:chat,message_id:m.message_id,reply_markup:{inline_keyboard:[]}})}catch{}
   await store.set(cardKey(chat,id,m.message_id),'')
  }
  return sent
 }

 const roster=async()=>Object.entries(await read(store,'team:'+chat)||{}).filter(([uid,n])=>/^\d+$/.test(uid)&&uid!==String(id)&&valid(n)&&n.toLowerCase()!==mine?.toLowerCase())
 if(op==='compare'){
  const available=await roster()
  if(!available.length)return fail(tr('В рейтинге чата нет других игроков. Для сравнения ответьте «Сравнить» на сообщение друга.','There are no other players on this leaderboard. Reply Compare to a friend’s message.'))
  await ack()
  const pages=Math.ceil(available.length/12),page=Math.max(0,Math.min(pages-1,request.page||0))
  const rows=available.slice(page*12,(page+1)*12).map(([uid,n])=>[{text:n,callback_data:'g:'+id+':vs:'+uid}])
  const navigation=[]
  if(page>0)navigation.push({text:tr('‹ Назад','‹ Previous'),callback_data:'g:'+id+':pick:'+(page-1)})
  if(page+1<pages)navigation.push({text:tr('Далее ›','Next ›'),callback_data:'g:'+id+':pick:'+(page+1)})
  if(navigation.length)rows.push(navigation)
  rows.push([home()])
  const body={...base,text:tr('⚔️ Выберите игрока для сравнения','⚔️ Choose a player to compare')+' · '+(page+1)+'/'+pages,reply_markup:{inline_keyboard:rows}}
  if(active&&state.chooser){
   const {message_thread_id,disable_notification,...edit}=body
   try{await api('editMessageText',{...edit,message_id:m.message_id})}catch(e){if(!e.unchanged)throw e}
   return true
  }
  const result=await api('sendMessage',body)
  await remember(result,true)
  // Comparison starts with a chooser, not a card; keep a command until the
  // final card, and only if the originating command is stored and confirmed.
  if(!cb&&Number.isSafeInteger(result?.message_id)&&result.message_id>0){
   const key=cardKey(chat,id,result.message_id),saved=await read(store,key)
   if(saved&&Number.isSafeInteger(m.message_id)&&m.message_id>0)await store.set(key,JSON.stringify({...saved,command:m.message_id}))
  }
  return true
 }
 if(op==='duel'||op==='vs'){
  const rival=op==='duel'?request.rivalNick:(await roster()).find(([uid])=>uid===request.rival)?.[1]
  if(!valid(rival)||rival.toLowerCase()===mine.toLowerCase())return fail(tr('Выберите другого игрока.','Choose another player.'))
  await ack()
  const ps=(await Promise.all([load(mine,true,20),load(rival,true,20)])).map(publicPlayer)
  if(ps.some(p=>p.error||!valid(p.nick)))return fail(t(ps.find(p=>p.error)?.error??'Не удалось получить данные FACEIT. Повтори позже.'))
  const v=versus(...ps,lang).input_message_content
  const sent=await send(v.message_text,[[btn(tr('⚔️ Ещё сравнение','⚔️ Compare again'),'compare'),home()]],{parse_mode:undefined,entities:v.entities},{players:ps,caption:ps.map(p=>p.nick).join(' VS ')})
  if(active&&state.chooser&&sent?.photo?.length&&Number.isSafeInteger(state.command)&&state.command>0)
   await api('deleteMessage',{chat_id:chat,message_id:state.command}).catch(()=>{})
  return sent?'compare':true
 }
 await ack()
 // Group/public cards deliberately ignore the user's private goal, visual
 // preferences, favourites and timezone. Only public FACEIT data is used.
 const options={limit:20,theme:'classic'}
 if(/^(form|trend|log)/.test(op)){
  const result=await showForm({rawOp:op,target,options,games,load,lang,send,btn,home,t,esc})
  return result?'form':true
 }
 if(/^(maps|allmaps|arena)/.test(op)){
  const result=await showMaps({rawOp:op,target,options,games,load,lang,send,btn,home,t,esc})
  return result?'maps':true
 }
 const p=publicPlayer(await load(target,true,20))
 if(p.error||!valid(p.nick))return fail(t(p.error??'Не удалось получить данные FACEIT. Повтори позже.'))
 if(op==='badges'){
  const stats=p.awards??achievements(await games(target,100).catch(()=>[]),p.career),awards=awardText(stats,lang)
  const text='🏅 '+esc(p.nick)+'\n'+awards.cards.map(b=>b.title+' · '+b.display+' · '+b.status).join('\n')+'\n'+awards.clutches.map(c=>c.id+' '+c.display+' ('+c.detail+')').join('\n')
  const result=await send(text,[[btn(tr('👤 Мой профиль','👤 My profile'),'mine'),home()]],{},{players:[{...p,screen:'badges',awards:stats}],caption:''})
  return result?'other':true
 }
 const item=card(p,lang).input_message_content
 const result=await send(item.message_text,op==='friend'?[[home()]]:rowsForProfile(),{parse_mode:undefined,entities:item.entities},{players:[p],caption:''})
 return result?'profile':true
}
