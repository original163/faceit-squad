import {say} from './screen.js'
import {kv} from 'sdk'
const actions=['mine','maps','compare','form','home','settings']
const labels=[['👤 Профиль','🗺 Карты','⚔️ Сравнить','📈 Форма','🎮 Меню','⚙️ Настройки'],
  ['👤 Profile','🗺 Maps','⚔️ Compare','📈 Form','🎮 Menu','⚙️ Settings']]
export function keyboard(i){
  const buttons=labels[i].map(text=>({text}))
  return {keyboard:[buttons.slice(0,2),buttons.slice(2,4),buttons.slice(4)],
    resize_keyboard:true,is_persistent:true,input_field_placeholder:i?'FACEIT nickname':'Ник FACEIT'}
}
export function pressed(text){
  for(const list of labels){
    const idx=list.findIndex(v=>v.replaceAll('\uFE0F','')===text.replaceAll('\uFE0F',''))
    if(idx!==-1)return actions[idx]
  }
}
export const draft=id=>'lab:dialog:'+id
export const clear=id=>kv.delete(draft(id))
export async function prompt(tr,id,i,op,nick,team=!!nick){
  const t=(ru,en)=>i?en:ru
  const texts={
    link:t('Пришли свой ник FACEIT. Я покажу профиль перед сохранением.','Send your FACEIT nickname. You can check the profile before saving.'),
    mine:t('Пришли свой ник FACEIT. Сохрани его в настройках профиля.','Send your FACEIT nickname. Save it in profile settings.'),
    form:t('Пришли ник для просмотра формы.','Send a nickname to view form.'),
    maps:t('Пришли ник для просмотра карт.','Send a nickname to view maps.'),
    settings:t('Пришли ник, затем выбери «Настройки» под профилем.','Send a nickname, then select Settings under the profile.'),
    compare:team?t('Выбери друзей или пришли один или два ника через пробел для сравнения с собой.','Choose friends or send one or two nicknames to compare with yourself.'):nick?t('Пришли ник соперника или два ника через пробел.','Send an opponent or two nicknames separated by a space.'):t('Пришли два разных ника через пробел.','Send two different nicknames separated by a space.'),
    goal:t('Введи цель от 100 до 10 000 Elo.','Enter an Elo target from 100 to 10,000.')
  }
  await kv.set(draft(id),{op,nick:nick??null,...(op==='link'?{attempt:Date.now()}: {})},{ttl:600})
  const reply_markup={inline_keyboard:[[{text:t('Отмена','Cancel'),callback_data:'cancel'}]]}
  if(op==='compare'&&team)reply_markup.inline_keyboard.unshift([{text:t('Выбрать друзей','Choose friends'),callback_data:'pick:'+nick}])
  await say(tr,id,texts[op],reply_markup)
}
