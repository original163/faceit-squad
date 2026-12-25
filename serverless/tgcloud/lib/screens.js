import {staleNote,retry} from './locale.js'
import {kv} from 'sdk'
import {detail} from './records.js'
import {showForm} from './form.js'
import {showMaps} from './maps.js'
import {recent,lookup} from './profile.js'
import {board,publish,matchBoard} from './boards.js'
import {say} from './screen.js'
const english={
 '👤  Профиль':'Profile','📊  Форма':'Form','🗺  Карты':'Maps','‹  Назад':'‹ Back','Далее  ›':'Next ›',
 'Последние матчи':'Last matches','За всё время · 5v5':'Lifetime · 5v5',' из ':' of ',
 '</b>   ·   Карты CS2\n':'</b>   ·   CS2 Maps\n','   ·   Игр: ':'   ·   Games: ',
 'Не удалось получить историю матчей.':'No recent matches available.',
 'FACEIT не вернул статистику карт 5v5 за всё время.':'No lifetime 5v5 map stats.',
 'Повторить':'Retry'
}
export const isStats=op=>/^(?:game[a-z0-9]{8,20}|(?:form|log|trend)[a-d]?\d{0,2}|(?:allmaps|maps)[a-e]?\d{0,2}|arena[a-e][a-z]{7})$/.test(op)
export async function statistics(tr,id,i,n,op,options,mid){
  if(!isStats(op))return
  const lang=i?'en':'ru', t=s=>i?english[s]??s:s
  const btn=(text,data)=>({text:data.startsWith('view:')?(i?'‹ Profile':'‹ Профиль'):text,callback_data:data.replace(/^view:/,'back:')})
  const home=()=>btn(i?'Home':'Главная','home:'+n)
  const back=btn(i?'Profile':'Профиль','back:'+n)
  const fallback=(text,rows)=>say(tr,id,text,{inline_keyboard:rows},mid)
  try{
    if(op.startsWith('game')){
      const data=await kv.get('lab:game:'+id+':'+op,{consistent:true})
      if(!data||data.p.nick!==n)throw Error('expired')
      const {p,g,backOp}=data
      const d=await detail(p,g,tr)
      const rows=[[{text:i?'Match room':'Комната матча',url:'https://www.faceit.com/en/cs2/room/'+g.id}],
        [btn(i?'‹ Back':'‹ Назад',backOp+':'+n),home()]]
      await publish(tr,id,mid,null,()=>matchBoard({...p,i,zone:options.zone},g,d),'',rows)
      return true
    }
    const p={...await lookup(n,tr,!/^(maps|allmaps|form|log|trend)([a-e])?$/.test(op)),i,zone:options.zone}
    let list
    let rendered=false
    const send=async(text,rows,_,data)=>{
      const caption=text.replace(/<\/?b>/g,'').slice(0,1000)
      const view=data?.players?.[0]
      if(!view)return fallback(caption,rows)
      if(view.form?.screen==='log'){
        const code=op.match(/^log([a-d]?)([0-9]*)$/)
        await Promise.all(rows.flat().filter(b=>b.callback_data?.startsWith('game')).map(async b=>{
          const match=b.callback_data.split(':')[0].split('_')[1]
          const g=list.find(v=>v.id===match)
          if(!g)throw Error('expired')
          const token='game'+Math.random().toString(36).slice(2,12)+String(b.text)
          await kv.set('lab:game:'+id+':'+token,{p:{nick:n,playerId:p.playerId},g,backOp:code?op:'log'},{ttl:3600})
          b.callback_data=token+':'+n
        }))
      }
      rendered=true
      return publish(tr,id,mid,null,()=>board(p,view),[staleNote(p),p.warning?.message==='limit'?retry(p.warning,i):null].filter(Boolean).join('\n'),rows)
    }
    const show=/^(maps|allmaps|arena)/.test(op)?showMaps:showForm
    await show({rawOp:op,target:n,options:{limit:options.limit??20},lang,load:async()=>p,
      games:async(_,limit)=>(list=await recent(p,tr,limit,/^game|^arena|^log|^maps[a-e]\d/.test(op)?'prefer':undefined)),send,btn,home,t,esc:v=>String(v)})
    return rendered
  }catch(e){
    if(e?.message==='delivery')throw e
    tr.error('stats unavailable',e)
    const text=e?.message==='limit'?retry(e,i):(i?'No stats available.':'Статистика недоступна.')
    await fallback(text,[[back,home()]])
    return false
  }
}
