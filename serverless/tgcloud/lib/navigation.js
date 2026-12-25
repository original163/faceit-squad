import {zones,staleNote,retry} from './locale.js'
import {banner} from './card.js'
import {summary} from './records.js'
import {careerBoard,publish} from './boards.js'
import {activeScreen,say,reopen,confirmVisible,deliver} from './screen.js'
import {api,kv} from 'sdk'
import {progress} from './rank.js'
import {statistics,isStats} from './screens.js'
import {prompt,clear,draft} from './keyboard.js'
import {teammates} from './roster.js'
import {duel} from './duel.js'
import {lookup,valid} from './profile.js'
const key=id=>'lab:prefs:'+id
const put=(id,v)=>kv.set(key(id),v)
export const prefs=async id=>(await kv.get(key(id),{consistent:true}))??{}
const same=(p,n)=>p.nick?.toLowerCase()===n.toLowerCase()
const btn=(text,callback_data)=>({text,callback_data})
const lang=i=>i?'en':'ru'
export function menu(p,i,group){
  const n=p.nick
  if(group)return undefined
  return {inline_keyboard:[
    [btn(i?'My form':'Моя форма','form:'+n),btn(i?'Maps':'Карты','maps:'+n)],
    [btn(i?'Compare':'Сравнить','compare:'+n),btn(i?'Career':'Карьера','career:'+n)],
    [btn(i?'Refresh matches and bans':'Обновить матчи и баны','refresh:'+n)],
    [btn(i?'Settings':'Настройки','settings:'+n),btn(i?'Home':'Главная','home:'+n)]]}
}
export async function start(tr,id,i,entry){
  const display=(tr,id,text,markup)=>{
    const bytes=banner(mine,i)
    return entry?reopen(tr,id,text,markup,entry,bytes):deliver(tr,id,null,null,bytes,'home.png',text,markup)
  }
  await clear(id)
  const settings=await prefs(id)
  const mine=settings.nick
  const t=(ru,en)=>i?en:ru
  if(!mine)return display(tr,id,t('Узнай свой Elo, форму и лучшие карты в CS2. Укажи ник FACEIT один раз. Пароль не нужен.','See your CS2 Elo, form and best maps. Save your FACEIT nickname once. No password needed.'),{inline_keyboard:[[{...btn(t('Привязать FACEIT','Link FACEIT'),'link'),style:'primary'}]]},entry)
  return display(tr,id,'',{inline_keyboard:[
    [btn(t('Мой профиль','My profile'),'mine:'+mine),btn(t('Сравнить','Compare'),'compare:'+mine)],
    [btn(t('Карты','Maps'),'maps:'+mine),btn(t('Моя форма','My form'),'form:'+mine)],
    [btn(t('История матчей','Match history'),'log:'+mine),btn(t('Друзья FACEIT','FACEIT friends'),'mates:'+mine)],
    [btn(t('Настройки','Settings'),'settings:'+mine),btn(t('Карьера','Career'),'career:'+mine)],
    ...(!settings.zone?[[btn(t('Настроить время · UTC','Set time zone · UTC'),'zones:'+mine)]]:[])]},entry)
}
export async function linkInput(tr,m,i,state){
  const id=m.chat.id,n=m.text.trim()
  const t=(ru,en)=>i?en:ru
  const choices={inline_keyboard:[[btn(t('Попробовать снова','Try again'),'link'),btn(t('Главная','Home'),'home')]]}
  if(!valid(n)||m.forward_origin||m.via_bot)return say(tr,id,t('Введи один ник FACEIT без пробелов.','Enter one FACEIT nickname without spaces.'),choices)
  let p
  try{p=await lookup(n,tr)}catch(e){
    tr.error('stats unavailable',e)
    return say(tr,id,e.message==='limit'?retry(e,i):e.message==='missing'?t('Игрок CS2 не найден. Проверь ник.','CS2 player not found. Check the nickname.'):t('Не удалось получить профиль. Попробуй чуть позже.','Could not load the profile. Try again later.'),choices)
  }
  const nonce=Date.now().toString(36)+Math.random().toString(36).slice(2,9)
  const input=m.from?.id===id&&Number.isSafeInteger(m.message_id)&&m.message_id>0?m.message_id:null
  if(!(await kv.compareAndSwap(draft(id),state,{op:'confirmLink',nick:p.nick,input,nonce},{ttl:600})).ok)return
  await say(tr,id,p.nick+' · '+(p.elo??'—')+' Elo\n'+t('Это твой профиль?','Is this your profile?'),{inline_keyboard:[
    [btn(t('Да, сохранить','Yes, save'),'accept:'+nonce),btn(t('Другой ник','Change nickname'),'link')],
    [btn(t('Главная','Home'),'home')]]})
}
export async function custom(tr,id,i,value,show){
  const settings=await prefs(id)
  if(!valid(settings.nick)||!/^\d{3,5}$/.test(value)||+value<100||+value>10000){
    const text=i?'Save your profile in Settings, then send /goal 2000 (100–10000).':'Сохрани профиль в настройках и отправь /goal 2000 (100–10000).'
    await say(tr,id,text)
    return false
  }
  await put(id,{...settings,goal:+value})
  return show(tr,id,i,settings.nick)
}
export async function navigate(tr,q,i,show){
  const id=q.message.chat.id,mid=q.message.message_id
  if(q.from.id!==id)return
  if(q.id&&mid)await confirmVisible(tr,id,mid)
  const [op,n,arg,extra]=String(q.data).split(':')
  if(['home','cancel','demo'].includes(op))return start(tr,id,i)
  if(op==='link')return prompt(tr,id,i,'link')
  if(op==='keys')return start(tr,id,i)
  if(op==='accept'){
    const state=await kv.get(draft(id),{consistent:true})
    if(state?.op!=='confirmLink'||state.nonce!==n)return start(tr,id,i)
    if(!(await kv.compareAndSwap(draft(id),state,{op:'claimed',nonce:n},{ttl:60})).ok)return
    const ok=await show(tr,id,i,state.nick,null,null,true)
    if(ok&&state.input)try{await tr.send('deleteMessage',()=>api.deleteMessage({chat_id:id,message_id:state.input}))}catch{}
    return
  }
  if(op==='reset'){
    const {nick,goal,...rest}=await prefs(id)
    await put(id,rest)
    return start(tr,id,i)
  }
  if(!valid(n)||extra!==undefined)return start(tr,id,i)
  await clear(id)
  const t=(ru,en)=>i?en:ru
  const options=await prefs(id)
  const mine=same(options,n)
  if(op==='refresh')return show(tr,id,i,n,null,null,false,true)
  if(op==='mine')return mine?show(tr,id,i,n):start(tr,id,i)
  if(op==='compare')return prompt(tr,id,i,'compare',n,mine)
  if(op==='custom'&&mine)return prompt(tr,id,i,'goal',n)
  const photoId=await activeScreen(id)??(q.message.photo?.length?mid:undefined)
  if(['mates','pick','versus'].includes(op))return mine?teammates(tr,id,i,n,op,arg,options,photoId,show):start(tr,id,i)
  if(isStats(op))return statistics(tr,id,i,n,op,options,photoId)
  const back=[btn(t('‹ Профиль','‹ Profile'),'back:'+n),btn(t('Главная','Home'),'home')]
  const edit=(caption,rows=[back])=>say(tr,id,caption,{inline_keyboard:rows},photoId)
  const refresh=()=>show(tr,id,i,n,null,photoId)
  if(op==='zones'||op==='zone'||op==='offset'){
    if(op==='zone'){
      const value=zones[Number(arg)]?.[0]??(/^u-?\d{1,2}$/.test(arg)&&+arg.slice(1)>=-12&&+arg.slice(1)<=14?'UTC'+(+arg.slice(1)>=0?'+':'')+arg.slice(1):null)
      if(value){await put(id,{...options,zone:value});return start(tr,id,i)}
    }
    const choices=op==='offset'?Array.from({length:27},(_,j)=>btn('UTC'+(j>=12?'+':'')+(j-12),'zone:'+n+':u'+(j-12))):zones.map((v,j)=>btn(v[i+1],'zone:'+n+':'+j))
    const rows=[],width=op==='offset'?3:2
    for(let j=0;j<choices.length;j+=width)rows.push(choices.slice(j,j+width))
    rows.push([btn(op==='offset'?t('Города','Cities'):t('Смещение UTC','UTC offset'),(op==='offset'?'zones:':'offset:')+n)],back)
    return edit(t('Часовой пояс для всех карточек','Time zone for all cards')+' · '+(options.zone??'UTC'),rows)
  }
  if(op==='back')return refresh()
  const favorites=options.favorites??[]
  if(op==='rival'&&options.nick&&favorites.includes(n))return duel(tr,id,i,[options.nick,n])
  if(op==='favorites'||op==='removefav'){
    if(op==='removefav'){
      options.favorites=favorites.filter(x=>x!==n)
      await put(id,options)
    }
    const list=options.favorites??[]
    const rows=list.map(name=>[btn(name,'back:'+name),...(options.nick?[btn('VS','rival:'+name)]:[]),btn('✕','removefav:'+name)])
    rows.push([btn(t('Главная','Home'),'home')])
    return edit(t('Избранное','Favorites')+' · '+list.length+'/10\n'+t('Добавляй игроков через настройки профиля.','Add players in profile settings.'),rows)
  }
  if(op==='confirm'&&mine)return edit(t('Забыть профиль, избранное и настройки?','Forget profile, favorites and settings?'),[[btn(t('Забыть','Forget'),'forget:'+n),btn(t('Отмена','Cancel'),'settings:'+n)]])
  if(op==='period'&&Number(arg)===(options.limit??20))return
  if(op==='period'&&['10','20','50','100'].includes(arg)){
    options.limit=Number(arg)
    await put(id,options)
  }
  if(op==='forget'&&mine){await kv.delete(key(id));return refresh()}
  if(op==='avatar'){
    await put(id,{...options,hide:!options.hide})
    return refresh()
  }
  if(op==='goal'&&mine&&['0','1500','2000','2500','3000'].includes(arg)){
    await put(id,{...options,goal:+arg})
    return refresh()
  }
  if(!['period','career','settings','save','addfav','badges','details'].includes(op))return start(tr,id,i)
  let p
  try{
    p=['settings','period'].includes(op)?{nick:n}:await lookup(n,tr,true)
  }catch(e){
    tr.error('stats unavailable',e)
    await edit(e.message==='limit'?retry(e,i):t('Нет данных','Data unavailable'))
    return false
  }
  if(op==='addfav'&&!mine&&favorites.length<10&&!favorites.some(x=>x.toLowerCase()===n.toLowerCase())){
    options.favorites=[...favorites,p.nick]
    await put(id,options)
    return edit(t('Добавлено в избранное','Added to favorites'),[[btn(t('Избранное','Favorites'),'favorites:'+n)],back])
  }
  if(['career','badges','details'].includes(op)){
    p={...p,i,zone:options.zone}
    const info=await summary(p,tr,false)
    await publish(tr,id,photoId,null,()=>careerBoard(p,info.view,info.games),staleNote(p),[[btn(t('Моя форма','My form'),'form:'+n)],back])

    return
  }
  if(op==='save'){
    await put(id,{...options,favorites:favorites.filter(x=>x.toLowerCase()!==n.toLowerCase()),nick:p.nick,hide:!!options.hide,goal:mine?options.goal??0:0})
    return refresh()
  }
  const rows=mine?[[1500,2000,2500,3000].map(v=>btn(String(v),'goal:'+n+':'+v))]:
    [[btn(t('Сохранить как мой профиль','Save as my profile'),'save:'+n)]]
  if(mine)rows.push([btn(t('Своя цель','Custom goal'),'custom:'+n)])
  rows.push([10,20,50,100].map(v=>btn((v===(options.limit??20)?'✓ ':'')+v,'period:'+n+':'+v)))
  if(mine&&options.goal)rows.push([btn(t('Сбросить цель','Clear goal'),'goal:'+n+':0')])
  rows.push([btn(t('Часовой пояс','Time zone')+' · '+(options.zone??'UTC'),'zones:'+n)])
  rows.push([btn(options.hide?t('Показать аватар','Show avatar'):t('Скрыть аватар','Hide avatar'),'avatar:'+n)])
  rows.push([btn(t('Избранное','Favorites')+' · '+favorites.length,'favorites:'+n),
    ...(!mine&&favorites.length<10&&!favorites.some(x=>x.toLowerCase()===n.toLowerCase())?[btn(t('Добавить','Add'),'addfav:'+n)]:[])])
  if(mine)rows.push([btn(t('Забыть профиль и настройки','Forget profile and settings'),'confirm:'+n)])
  const goal=mine&&options.goal?{text:t('Цель','Goal')+' · '+options.goal+' Elo'}:null
  return edit([t('Настройки','Settings'),goal?.text,t('Период для формы и карт','Form and maps period')+' · '+(options.limit??20),!mine&&t('Сохранение заменит текущий профиль и его цель.','Saving replaces your current profile and goal.')].filter(Boolean).join('\n'),[...rows,back])
}
