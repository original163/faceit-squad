import {editExisting} from './screen.js'
import {api,kv} from 'sdk'
import {valid,lookup} from './profile.js'
const link=(text,action)=>({text,url:'https://t.me/FaceitOriginalBot?start=go_'+action})
const btn=(text,op)=>({text,callback_data:'team:'+op})
export async function groupMenu(tr,m,i,q){
  const chat_id=m.chat.id,topic=m.is_topic_message?m.message_thread_id:0
  const t=(ru,en)=>i?en:ru
  const op=q?.data?.split(':')[1]??'home'
  const state='lab:shared:'+chat_id+':'+topic,team='lab:team:'+chat_id
  const current=await kv.get(state,{consistent:true})
  const answer=text=>tr.send('answerCallbackQuery',()=>api.answerCallbackQuery({callback_query_id:q.id,...(text?{text,show_alert:true}:{})}))
  if(q&&(!q.data?.startsWith('team:')||current!==m.message_id))return answer(t('Открой последнее меню чата.','Open the latest group menu.'))
  const rows=[
    [link(t('Профиль','Profile'),'profile'),link(t('Сравнить','Compare'),'compare')],
    [link(t('Карты','Maps'),'maps'),link(t('Форма','Form'),'form')]]
  let text=t('Личная статистика откроется в боте. Ответь на ник командой /profile или на два ника командой /compare.','Open personal stats in the bot. Reply to a nickname with /profile or two with /compare.')
  if(q&&['join','leave','top'].includes(op)){
    const uid=String(q.from.id)
    const mine=op==='join'?(await kv.get('lab:prefs:'+uid,{consistent:true}))?.nick:null
    if(op==='join'&&!valid(mine))return answer(t('Сначала сохрани ник в личке.','Save your nickname in private first.'))
    let roster
    for(let n=0;n<4;n++){
      const before=await kv.get(team,{consistent:true})
      const next={...before}
      if(op==='top'){roster=next;break}
      if(op==='join'){
        if(Object.entries(next).some(([id,v])=>id!==uid&&v.toLowerCase()===mine.toLowerCase()))return answer(t('Ник уже участвует.','Nickname already listed.'))
        next[uid]=mine
      }else delete next[uid]
      if((await kv.compareAndSwap(team,before,next)).ok){roster=next;break}
    }
    if(!roster)return answer(t('Повтори позже.','Try again later.'))
    await answer()
    const names=Object.values(roster),players=[]
    for(const n of names){
      try{
        const p=await lookup(n,tr)
        if(Number.isFinite(p.elo))players.push(p)
      }catch(e){if(e.message==='limit')break}
    }
    text=[t('Рейтинг чата','Leaderboard')+' · '+names.length,
      ...players.sort((a,b)=>b.elo-a.elo).slice(0,10).map((p,j)=>(j+1)+'. '+p.nick+' · '+p.elo+' Elo'),
      players.length<names.length?t('Часть данных недоступна.','Partial results.'):'',
      t('Участники видят твой ник и Elo после вступления.','Joining makes your nickname and Elo visible to the group.')].filter(Boolean).join('\n')
    rows.unshift([btn(t('Участвовать','Join'),'join'),btn(t('Выйти','Leave'),'leave')],
      [btn(t('Обновить','Refresh'),'top'),btn(t('Меню','Menu'),'home')])
  }else{
    if(q)await answer()
    rows.push([btn(t('Рейтинг чата','Leaderboard'),'top')])
  }
  const base={chat_id,text,reply_markup:{inline_keyboard:rows}}
  const posted=current&&await editExisting(tr,'editMessageText',()=>api.editMessageText({...base,message_id:current}))
  if(!posted){
    let result
    await tr.send('sendMessage',async()=>{result=await api.sendMessage({...base,disable_notification:true,...(topic?{message_thread_id:topic}:{})})})
    if(result?.message_id)await kv.set(state,result.message_id)
  }
  if(!q&&m.message_id)try{await tr.send('deleteMessage',()=>api.deleteMessage({chat_id,message_id:m.message_id}))}catch{}
}
