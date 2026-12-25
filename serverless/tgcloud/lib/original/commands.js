import {setNick} from './settings.js';
import {locale,translator} from './language.js';
import {card,versus} from './inline.js';
export const commands=[
 ['me','Моя статистика или сохранение ника · /me ник'],
 ['stats','Статистика игрока · /stats ник'],
 ['vs','Сравнение · /vs ник или /vs ник1 ник2'],
 ['help','Примеры команд'],
 ['reset','Забыть мой ник'],
 ['start','Как начать']
].map(([command,description])=>({command,description}));
export async function respond(m,load,store,onPlayers){
 const lang=locale(m.from),t=translator(lang);
 const group=['group','supergroup'].includes(m.chat.type);
 if(!group&&m.chat.type!=='private'||!m.from||m.from.is_bot||m.sender_chat||!m.text?.startsWith('/'))return;
 const [token,...args]=m.text.trim().split(/\s+/);
 const parsed=token.match(/^\/(\w+)(?:@FaceitOriginalBot)?$/i);
 if(!parsed)return;
 const cmd=parsed[1].toLowerCase();
 if(!commands.some(x=>x.command===cmd))return;
 const base={chat_id:m.chat.id};
 if(group){
   base.reply_parameters={message_id:m.message_id};
   if(m.is_topic_message)base.message_thread_id=m.message_thread_id;
 }
 const say=text=>({...base,text});
 const key='player:'+m.from.id;
 const help=['FACEIT · CS2',t('/me original163 — запомнить свой ник'),t('/me — моя статистика'),t('/stats donk — любой игрок'),t('/vs donk — я против donk'),t('/vs original163 donk — сравнить двоих'),t('/reset — забыть ник'),'',t('Ник сохраняется для твоего Telegram-аккаунта. В группе ответы видны всем.')];
 if(group)help.push(t('Если в чате несколько ботов, пиши /vs@FaceitOriginalBot original163 donk'));
 if(cmd==='start'||cmd==='help')return say(help.join('\n'));
 if(cmd==='reset'){
   await setNick(store,m.from.id,'');
   return say(t('Сохранённый ник удалён.'));
 }
 if(cmd==='vs'&&args.length===3&&/^vs$/i.test(args[1]))args.splice(1,1);
 if(args.some(n=>!/^[-_a-z0-9]{1,32}$/i.test(n)))return say(t('Введи ник FACEIT без ссылки. Примеры в /help'));
 if(cmd==='vs'&&(!args.length||args.length>2))return say(t('С собой — /vs donk\nДва игрока — /vs original163 donk'));
 if(cmd!=='vs'&&args.length>1)return say(t('Пример /')+cmd+' original163');
 if(cmd==='stats'&&!args.length)return say(t('Укажи ник, например /stats donk'));
 const save=cmd==='me'&&args.length===1;
 if((cmd==='me'&&!args.length)||(cmd==='vs'&&args.length===1)){
   const mine=await store.get(key);
   if(!mine)return say(t('Сначала сохрани свой ник командой /me ник\nБез сохранения — /vs original163 donk'));
   args.unshift(mine);
 }
 if(args.length===2&&args[0].toLowerCase()===args[1].toLowerCase())return say(t('Укажи двух разных игроков.'));
 const players=await Promise.all(args.map(n=>load(n,args.length===1)));
 const bad=players.findIndex(p=>p.error);
 if(bad>=0)return say(args[bad]+' · '+t(players[bad].error));
 if(save)await setNick(store,m.from.id,players[0].nick);
 onPlayers?.(players);
 const item=players.length===1?card(players[0],lang):versus(...players,lang);
 const {message_text,entities}=item.input_message_content;
 return {...base,text:message_text+(save?t('\n\nНик сохранён. Теперь попробуй /vs donk'):''),entities,reply_markup:item.reply_markup};
}
