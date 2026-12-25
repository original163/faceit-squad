import {language,staleNote,retry} from './locale.js'
import {summary} from './records.js'
import {deliver,say} from './screen.js'
import {groupMenu} from './group.js'
import {avatar} from './avatar.js'
import {prefs,menu,start,custom,navigate,linkInput} from './navigation.js'
import {pressed,draft,clear,prompt} from './keyboard.js'
import {statistics} from './screens.js'
import {duel} from './duel.js'
import {progress} from './rank.js'
import {trace} from './trace.js'
import {api, InputFile, kv, fetch} from 'sdk'
import {card} from './card.js'
import {demo, valid, lookup} from './profile.js'

export const bot='faceitoriginalbot'
export async function assertLab(){
  if ((await api.getMe()).username?.toLowerCase()!==bot) throw Error('Original only')
}
const words={
  demo:['Демо-карточка','Demo card'],
  usage:['Пришлите /profile ник','Send /profile nickname'],
  key:['Поиск пока не настроен.','Lookup is not configured yet.'],
  auth:['FACEIT отклонил ключ.','FACEIT rejected the API key.'],
  missing:['Профиль CS2 не найден.','CS2 profile not found.'],
  limit:['Лимит FACEIT. Попробуйте позже.','FACEIT rate limit. Try again later.'],
  failed:['Не удалось получить статистику. Попробуйте позже.','Could not load stats. Try again later.']
}
export const lang=language

export const button=(text,callback_data)=>({inline_keyboard:[[{text,callback_data}]]})
export async function profile(tr,chat_id,i,nick,reply,mid,save=false,refresh=false){
  if (nick!==null && !valid(nick)) {await say(tr,chat_id,words.usage[i]); return false}
  let p
  try { p=nick===null?demo:await lookup(nick,tr,!!mid&&!refresh) }
  catch(e){
    const reason=['key','missing','auth','limit'].includes(e?.message)?e.message:'failed'
    tr.error(reason,e)
    await say(tr,chat_id,reason==='limit'?retry(e,i):words[reason][i],reply?undefined:{inline_keyboard:[[
      {text:i?'Retry':'Повторить',callback_data:'back:'+nick},{text:i?'Home':'Главная',callback_data:'home'}]]}); return false
  }
  const options=reply||!nick?{}:await prefs(chat_id)
  if(options.nick?.toLowerCase()===p.nick.toLowerCase())p={...p,goal:options.goal}
  if(save && !reply && nick){
    await kv.set('lab:prefs:'+chat_id,{...options,nick:p.nick,goal:p.goal??0})
  }
  if(nick&&p.playerId)try{const info=await summary(p,tr,refresh);p={...p,...info,warning:info.warning??p.warning}}catch{tr.error('stats unavailable')}
  p={...p,i,zone:options.zone}
  const portrait=options.hide?null:await avatar(p,tr)
  tr.log('avatar.done',{status:portrait?'decoded':'fallback'})
  tr.stage('render')
  tr.log('render.start')
  const start=Date.now()
  const bytes=card({...p,goal:null},nick===null,portrait)
  tr.log('render.done',{size:bytes.length,durationMs:Date.now()-start})
  const caption=nick===null?words.demo[i]:[progress(p,i?'en':'ru')?.text,staleNote(p),p.warning?(p.warning.message==='limit'?retry(p.warning,i):i?'Update unavailable':'Не удалось обновить'):null].filter(Boolean).join('\n')
  const reply_markup=nick===null?undefined:menu(p,i,!!reply)
  await deliver(tr,chat_id,mid,reply,bytes,'profile.png',caption,reply_markup)

  return true
}
async function check(key,ttl){
    const n=await kv.incr(key,1,{ttl})
    let status='—'
    try {
      const response=await fetch('https://api.github.com/',{headers:{'User-Agent':'FaceitOriginalBot'}})
      status=response.status
    } catch { /* The KV check is independent of the external network. */ }
    return {n,status}
}
export async function message(m){
  const tr=trace('message')
  try {
    await assertLab()
    if(!m.labProbe || m.chat)await tr.begin()
    await handle(m,tr)
  }catch(e){
    if(e?.message==='Original only')throw Error('Original only')
    if(e?.message!=='delivery')tr.error('processing failed',e)
    throw Error(e?.message==='delivery'?'delivery':'processing failed')
  }finally{await tr.end()}
}
async function handle(m,tr){
  if(m.labProbe===true && !m.chat){
    const png=card(demo,true)
    new InputFile(png,'profile.png',{type:'image/png'})
    console.log('Lab PNG bytes',png.length)
    if(m.health===true){
      const key='lab:probe:'+Date.now()
      const {n,status}=await check(key,60)
      const next=await kv.incr(key)
      const read=await kv.get(key,{consistent:true})
      await kv.delete(key)
      if(n!==1 || next!==2 || read!==2) throw Error('KV failed')
      console.log('Lab KV verified HTTP',status)
    }
    return
  }
  tr.stage('parse')
  if(!m.chat || !m.text || m.from?.is_bot) return tr.log('update.ignored')
  const i=lang(m.from), id=m.chat.id
  const text=m.text.trim()
  const [head,...args]=text.split(/\s+/)
  const [raw,target,...extra]=head.split('@')
  const cmd=raw.toLowerCase()
  if(extra.length || (target!==undefined && target.toLowerCase()!==bot)) return
  const t=(ru,en)=>i?en:ru
  const key=pressed(text)
  const allowed=['/start','/menu','/check','/profile','/goal','/vs','/compare','/me','/stats','/reset','/help','/maps','/form','/settings']
  tr.log('command.parsed',{command:allowed.includes(cmd)?cmd:key??'other'})
  if(m.chat.type!=='private'){
    const reply=m.reply_to_message
    if(!['group','supergroup'].includes(m.chat.type)||m.is_automatic_forward||m.forward_origin||m.via_bot)return
    if(['/menu','/start','/help'].includes(cmd)&&!args.length)return groupMenu(tr,m,i)
    const op=text.match(/^\/(profile|compare|профиль(?:[ \t]+(?:фейсит|faceit))?|сравнить)(?:@FaceitOriginalBot)?$/i)?.[1]
    if(!op||!reply?.message_id||!m.message_id||(reply.chat&&reply.chat.id!==id))return
    const names=(reply.text??reply.caption??'').trim().split(/\s+/)
    const ok=/^(compare|сравнить)$/i.test(op)?
      await duel(tr,id,i,names,null,reply.message_id):await profile(tr,id,i,names.join(' '),reply.message_id)
    if(ok){
      try {await tr.send('deleteMessage',()=>api.deleteMessage({chat_id:id,message_id:m.message_id}))}
      catch { /* Missing moderation rights must not cause another send. */ }
    }
    return
  }
  const service=key||allowed.includes(cmd)||cmd==='/card'||cmd==='/demo'||/^(отмена|cancel)$/i.test(text)
  const result=await privateAction(m,tr,{key,cmd,args,id,i,text,t})
  if(result!==false&&(service||result==='compared')&&id>0&&m.from?.id===id&&!m.forward_origin&&!m.via_bot&&
     Number.isSafeInteger(m.message_id)&&m.message_id>0){
    try{await tr.send('deleteMessage',()=>api.deleteMessage({chat_id:id,message_id:m.message_id}))}
    catch{ /* A failed cleanup must never replay the response. */ }
  }
}
async function privateAction(m,tr,{key,cmd,args,id,i,text,t}){
  if(key||cmd.startsWith('/'))await clear(id)
  if(cmd==='/start' && /^go_(profile|compare|form|maps)$/.test(args[0])){
    const section=args[0].slice(3)
    const nick=(await prefs(id)).nick
    if(section==='compare')return prompt(tr,id,i,'compare',nick)
    if(!nick)return prompt(tr,id,i,section==='profile'?'mine':section)
    if(section==='profile')return profile(tr,id,i,nick)
    return statistics(tr,id,i,nick,section,await prefs(id))
  }
  if((cmd==='/start'||cmd==='/menu')&&Number.isSafeInteger(m.message_id)&&m.message_id>0){
    return start(tr,id,i,{id:m.message_id,defer:cmd==='/start'&&m.from?.id===id&&!m.forward_origin&&!m.via_bot})
  }
  if(key==='home'||cmd==='/start'||cmd==='/menu'||/^(отмена|cancel)$/i.test(text))return start(tr,id,i)
  if(cmd==='/help')return say(tr,id,t('Пришли ник для профиля или два ника для сравнения. Кнопки под карточкой открывают карты, форму и настройки.','Send a nickname for a profile or two to compare. Use the buttons below the card for maps, form and settings.'))
  if(cmd==='/reset')return say(tr,id,t('Забыть сохранённый ник и цель?','Forget saved nickname and goal?'),{inline_keyboard:[[{text:t('Забыть','Forget'),callback_data:'reset'},{text:t('Отмена','Cancel'),callback_data:'cancel'}]]})
  if(cmd==='/goal')return custom(tr,id,i,args.join(' '),profile)
  if(cmd==='/check'){
    const {n,status}=await check('lab:checks',86400)
    return say(tr,id,'Lab · KV '+n+' · GitHub HTTP '+status)
  }
  if(cmd==='/card'||cmd==='/demo')return profile(tr,id,i,null)
  const action=key??({'/maps':'maps','/form':'form','/settings':'settings','/me':'mine','/vs':'compare','/compare':'compare'})[cmd]
  if(action){
    const options=await prefs(id)
    const n=args.length&&!key?args.join(' '):options.nick
    if(action==='compare'){
      if(!key&&args.length)return duel(tr,id,i,args,options.nick)
      return prompt(tr,id,i,action,options.nick)
    }
    if(!n)return prompt(tr,id,i,action)
    if(!valid(n)){await say(tr,id,words.usage[i]);return false}
    if(action==='mine')return profile(tr,id,i,n,null,null,cmd==='/me'&&args.length===1)
    if(action==='settings')return navigate(tr,{message:m,from:{id},data:'settings:'+n},i,profile)
    return statistics(tr,id,i,n,action,options)
  }
  if(cmd==='/stats'||cmd==='/profile')return args.length?profile(tr,id,i,args.join(' ')):prompt(tr,id,i,'mine')
  if(cmd.startsWith('/'))return start(tr,id,i)
  const state=await kv.get(draft(id),{consistent:true})
  const names=text.split(/\s+/)
  if(state?.op==='link')return linkInput(tr,m,i,state)
  if(state?.op){
    await clear(id)
    if(state.op==='goal'&&(await prefs(id)).nick===state.nick)return custom(tr,id,i,text,profile)
    if(state.op==='compare'){
      const mine=(await prefs(id)).nick
      const self=mine&&mine.toLowerCase()===state.nick?.toLowerCase()
      const pair=names.length===3&&/^vs$/i.test(names[1])
      if(self&&names.length===2&&!names.some(v=>v.toLowerCase()===mine.toLowerCase()))names.unshift(mine)
      return await duel(tr,id,i,names,state.nick,null,!!self&&!pair)?'compared':false
    }
    if(valid(text)&&['form','maps'].includes(state.op))return statistics(tr,id,i,text,state.op,await prefs(id))
  }
  if(names.length===2||names.length===3&&/^vs$/i.test(names[1]))return duel(tr,id,i,names)
  return profile(tr,id,i,text)
}
