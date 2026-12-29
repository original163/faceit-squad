import {armPhoto,failPhoto,cardStatus} from './group-photo.js'
import {showForm} from './form.js'
import {showMaps} from './maps.js'
import {achievements} from './achievements.js'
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
 if(!isGroup(m)||!safe(m)||!human(m.from)||typeof m.text!=='string')return null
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

export async function groupInteractive({m,cb,store,load,games,api,upgrade}){
 if(!isGroup(m))return false
 const user=cb?.from??m.from
 if(!human(user)||(!cb&&!safe(m)))return false
 const id=user.id,chat=m.chat.id,lang=locale(user),t=translator(lang),tr=(ru,en)=>lang==='ru'?ru:en
 const topic=m.is_topic_message?m.message_thread_id:undefined
 const answer=(text,show_alert=false)=>cb?api('answerCallbackQuery',{callback_query_id:cb.id,text,show_alert}).catch(()=>{}):undefined
 const url={text:tr('👤 Ввести свой ник','👤 Enter nickname'),url:'https://t.me/FaceitOriginalBot?start=go_profile'}
 let acknowledged=false,loader
 const fail=async(text,link=false)=>{
  if(loader){await failPhoto(loader,text);return true}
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
   const status=await cardStatus(chat,m.message_id,state.token)
   if(status==='busy')return fail(tr('Обновляю карточку…','Updating the card…'))
   if(status==='error'){
    if(own[2]!=='retry'||own[3]||!ownActions.test(state.retry))return fail(tr('Кнопка устарела.','This button expired.'))
    request={op:state.retry,retry:true}
   }else if(own[2]==='vs'&&own[3]&&state.chooser)request={op:'vs',rival:own[3]}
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
 const base={chat_id:chat,...(topic?{message_thread_id:topic}:{}),disable_notification:true,
  ...(request.source?{reply_parameters:{message_id:request.source,allow_sending_without_reply:false}}:{})}
 const remember=async(result,chooser=false)=>{
  if(!Number.isSafeInteger(result?.message_id)||result.message_id<=0)return
  await store.set(cardKey(chat,id,result.message_id),JSON.stringify({nick:mine,topic:topic??null,until:Date.now()+600000,photo:!!result.photo?.length,chooser}))
 }
 const ack=async()=>{if(cb&&!acknowledged){acknowledged=true;await answer(tr('Загружаю статистику…','Loading stats…'))}}
 const begin=async()=>{
  await ack()
  const text=tr('⏳ Готовлю карточку…','⏳ Preparing your card…')
  const editing=active&&!state.chooser
  const photo=editing&&!!m.photo?.length
  let sent
  if(editing){
   const edit={chat_id:chat,message_id:m.message_id,reply_markup:{inline_keyboard:[]}}
   try{sent=await api(photo?'editMessageCaption':'editMessageText',photo?{...edit,caption:text}:{...edit,text})}
   catch(e){if(e.unchanged||e.missingMessage)return false;throw e}
  }else{
   const body={...base,text}
   sent=await api('sendMessage',body)
  }
  if(sent?.chat?.id!==chat||!Number.isSafeInteger(sent.message_id)||sent.message_id<=0||
     (editing?sent.message_id!==m.message_id:sent.message_id===m.message_id||sent.message_id===request.source))
   throw Error('unconfirmed group response')
  const command=!cb?m.message_id:state?.chooser||request.retry?state.command:undefined
  const retry=ownActions.test(op)?btn('','retry').callback_data:undefined
  loader=await armPhoto({chat,mid:sent.message_id,lang,photo,retry,
   ...(Number.isSafeInteger(command)&&command>0&&command!==request.source?{command}:{})})
  if(!loader)return false
  if(op!=='friend'){
   await store.set(cardKey(chat,id,sent.message_id),JSON.stringify({nick:mine,topic:topic??null,
    until:Date.now()+600000,token:loader.token,retry:op,command:loader.command,chooser:false}))
  }
  if(active&&state.chooser){
   try{await api('editMessageReplyMarkup',{chat_id:chat,message_id:m.message_id,reply_markup:{inline_keyboard:[]}})}catch{}
   await store.set(cardKey(chat,id,m.message_id),'')
  }
  return true
 }
 const send=async(text,rows,_extra,visual)=>{
  if(!visual?.players?.length){await fail(text);return null}
  await upgrade(loader,visual,{inline_keyboard:rows})
  return true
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
 try{
  if(op==='duel'||op==='vs'){
   const rival=op==='duel'?request.rivalNick:(await roster()).find(([uid])=>uid===request.rival)?.[1]
   if(!valid(rival)||rival.toLowerCase()===mine.toLowerCase())return fail(tr('Выберите другого игрока.','Choose another player.'))
   if(!await begin())return true
   const ps=(await Promise.all([load(mine,true,20),load(rival,true,20)])).map(publicPlayer)
   if(ps.some(p=>p.error||!valid(p.nick)))return fail(t(ps.find(p=>p.error)?.error??'Не удалось получить данные FACEIT. Повтори позже.'))
   const sent=await send(null,[[btn(tr('⚔️ Ещё сравнение','⚔️ Compare again'),'compare'),home()]],null,
    {players:ps,caption:ps.map(p=>p.nick).join(' VS ')})
   return sent?'compare':true
  }
  if(!await begin())return true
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
   const stats=p.awards??achievements(await games(target,100).catch(()=>[]),p.career)
   const result=await send(null,[[btn(tr('👤 Мой профиль','👤 My profile'),'mine'),home()]],null,
    {players:[{...p,screen:'badges',awards:stats}],caption:''})
   return result?'other':true
  }
  const result=await send(null,op==='friend'?[[home()]]:rowsForProfile(),null,{players:[p],caption:''})
  return result?'profile':true
 }catch(e){
  if(!loader)throw e
  await failPhoto(loader,e?.message==='limit'?tr('Лимит FACEIT API. Попробуйте позже.','FACEIT API rate limit. Please try again later.'):undefined)
  return true
 }
}
