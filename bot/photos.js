import {bindUser,failed} from './runtime.js';
import {lastMatch} from './tgcloud/lib/last-match.js';
import {locale,translator} from './tgcloud/lib/language.js';
import {storyLink,referral} from './stories.js';
import {createHash} from 'node:crypto';
const credit='<a href="'+referral+'">@FaceitOriginalBot</a>';
const fileIds=new Map();
const shares=new Map();
const shareId=id=>key(id).slice(0,24);
const creditText='@FaceitOriginalBot';
export function sharedCard(q){
 const match=q.query.trim().match(/^card ([a-f0-9]{24})$/);
 if(!match)return null;
 const t=translator(locale(q.from));
 const reply={inline_query_id:q.id,is_personal:true,cache_time:0,results:[],next_offset:''};
 if(q.offset)return reply;
 const photo_file_id=shares.get(match[1]);
 if(!photo_file_id){
  reply.button={text:t('Обнови карточку'),start_parameter:'menu'};
  return reply;
 }
 const open={text:t('🎮  Открыть FACEIT Squad'),url:'https://t.me/FaceitOriginalBot?start=card'};
 reply.results.push({type:'photo',id:match[1],photo_file_id,caption:creditText,
  reply_markup:{inline_keyboard:[[open]]}});
 return reply;
}
const snapshots=new Map();
const lastExport=new Map();
function storyButton(players,token,lang,premium){
 const t=translator(lang);
 const url=storyLink(bindUser(async()=> (await import('./cards.js')).draw(players,true,lang,premium)));
 return url?{text:t('📲 В историю'),web_app:{url}}:{text:t('📲 В историю'),callback_data:'story_'+token};
}
function snapshot(players){
 const token=key(players).slice(0,24);
 if(snapshots.size>=300&&!snapshots.has(token))snapshots.delete(snapshots.keys().next().value);
 snapshots.set(token,players);
 return token;
}
const shareLink=(text,format,token)=>({text,url:'https://t.me/FaceitOriginalBot?start='+format+'_'+token});
function storyAction(players,token,personal,lang,premium){
 return personal?storyButton(players,token,lang,premium):shareLink(translator(lang)('📲 В историю'),'story',token);
}
export function coverStory(personal,user){
 return storyAction([],snapshot([]),personal,locale(user),user?.is_premium);
}
function buttons(players,markup,personal,lang,premium,id){
 const token=snapshot(players);
 const row=[storyAction(players,token,personal,lang,premium)];
 if(players.length){
  // Never reuse a private goal photo for an inline result.
  const query=id&&!players[0].goal?'card '+shareId(id):players.map(p=>p.nick).join(' vs ');
  row.unshift({text:translator(lang)('↗  Поделиться'),switch_inline_query:query});
 }
 return {inline_keyboard:[...(markup?.inline_keyboard??[]),row]};
}
export async function exportCard(update,api,onStory=()=>{}){
 const cb=update.callback_query;
 const m=cb?.message||update.message;
 const user=cb?.from||m?.from,lang=locale(user),t=translator(lang);
 if(m?.chat?.type!=='private')return false;
 const match=(cb?.data||m.text?.match(/^\/start(?:@FaceitOriginalBot)? (\S+)$/i)?.[1]||'').match(/^(png|story|preview)_([a-f0-9]{24})$/);
 if(!match)return false;
 const chat_id=m.chat.id,players=snapshots.get(match[2]);
 const limited=(lastExport.get(chat_id+match[1])||0)>Date.now()-2500;
 if(cb)await api('answerCallbackQuery',{callback_query_id:cb.id,text:limited?t('Подожди пару секунд'):players?t('Готовлю PNG…'):t('Обнови карточку')}).catch(()=>{});
 if(limited&&cb)return true;
 const info=text=>api('sendMessage',{chat_id,text,reply_markup:{inline_keyboard:[[{text:t('🏠 Меню'),callback_data:'d:0:home'}]]}});
 if(!players){await info(t('Срок ссылки истёк. Открой профиль или VS заново и скачай новую карточку.'));return true}
 if(lastExport.size>500)lastExport.delete(lastExport.keys().next().value);
 lastExport.set(chat_id+match[1],Date.now());
 try{
  const {draw}=await import('./cards.js');
  const story=match[1]!=='png';
  const png=await draw(players,story,lang);
  const form=new FormData();
  form.set('chat_id',String(chat_id));
  form.set('document',new Blob([png],{type:'image/png'}),(players.map(p=>p.nick.replace(/[^a-z0-9_-]/gi,'')).join('-vs-')||'faceit-squad')+(story?'-story':'')+'.png');
  const editor=match[1]==='story'?storyLink(user?.is_premium?bindUser(()=>draw(players,true,lang,true)):png):null;
  const rows=[];
  if(editor)rows.push([{text:t('📲 Открыть Stories'),web_app:{url:editor}}]);
  if(!story)rows.push([storyButton(players,match[2],lang,user?.is_premium)]);
  rows.push([{text:t('🏠 Меню'),callback_data:'d:0:home'}]);
  form.set('parse_mode','HTML');
  form.set('caption',(story?(editor?t('Открой редактор в течение 10 минут или сохрани PNG для истории.'):t('Сохрани PNG и выбери его в редакторе историй. Чтобы ссылка работала, добавь в подпись упоминание бота.')):t('Карточка FACEIT Squad · PNG'))+'\n'+credit);
  form.set('reply_markup',JSON.stringify({inline_keyboard:rows}));
  await api('sendDocument',form);
  if(match[1]==='story')onStory();
 }catch{await info(t('Не удалось отправить PNG. Попробуй ещё раз позже.'))}
 return true;
}
const key=players=>createHash('sha256').update(JSON.stringify(players)).digest('hex');
const photoKey=(players,lang)=>lang+key(players)+(players.length===1?lastMatch(players[0].lastMatchAt,lang,Date.now(),players[0].zone)?.value??'':'');
export function sharePhoto(result,players,lang='ru'){
 const id=photoKey(players,lang),photo_file_id=fileIds.get(id);
 if(!photo_file_id)return {...result,reply_markup:buttons(players,result.reply_markup,false,lang)};
 return {type:'photo',id:result.id,photo_file_id,title:result.title,description:result.description,
  caption:players.length===1?creditText:result.title+'\n'+creditText,reply_markup:buttons(players,result.reply_markup,false,lang,undefined,id)};
}
export async function illustrated(api,method,data,m,visual,user=m.from){
 const lang=locale(user);
 const editing=method==='editMessageText';
 if(!visual&&!(editing&&m.photo))return api(method,data);
 const players=visual?.players||[];
 const id=photoKey(players,lang);
 const caption=players.length?[visual?.caption,creditText].filter(Boolean).join('\n'):data.text;
 let sending=false;
 const media={type:'photo',media:fileIds.get(id)||'attach://file',caption,
  ...(!visual?.caption&&data.parse_mode?{parse_mode:data.parse_mode}:{})};
 try{
  const preview=visual?.trial?{inline_keyboard:[[{text:lang==='ru'?'📲 Превью сторис':'📲 Story preview',callback_data:'preview_'+snapshot(players)}]]}:null;
  const args={chat_id:data.chat_id,reply_markup:preview??(!visual||visual.home?data.reply_markup:buttons(players,data.reply_markup,m.chat?.type==='private',lang,user?.is_premium,id))};
  if(editing)Object.assign(args,{message_id:data.message_id,media});
  else Object.assign(args,{message_thread_id:data.message_thread_id,reply_parameters:data.reply_parameters,photo:media.media,caption,parse_mode:media.parse_mode});
  let body=args;
  if(!fileIds.has(id)){
   const {draw}=await import('./cards.js');
   const png=await draw(players,false,lang);
   body=new FormData();
   for(const [k,v] of Object.entries(args))if(v!=null)body.set(k,typeof v==='object'?JSON.stringify(v):String(v));
   if(!editing)body.delete('photo');
   body.set(editing?'file':'photo',new Blob([png],{type:'image/png'}),'squad.png');
  }
  sending=true;
  const result=await api(editing?'editMessageMedia':'sendPhoto',body);
  const fid=result?.photo?.at(-1)?.file_id;
  if(fid){
   if(fileIds.size>=150)fileIds.delete(fileIds.keys().next().value);
   fileIds.set(id,fid);
   if(!visual?.trial&&players.length&&!players[0].goal){
    const token=shareId(id);
    shares.delete(token);
    if(shares.size>=1000)shares.delete(shares.keys().next().value);
    shares.set(token,fid);
   }
  }
  return result;
 }catch(e){
  // The server might already have accepted the reply if the upload response was lost.
  if(sending&&visual?.publicReply&&e.code!==400)throw e;
  if(e.unchanged||e.code===429||e.missingMessage||e.uneditable||e.code===403)throw e;
  failed('render',e);
  fileIds.delete(id);
  console.warn('Using text fallback',e.code||'render or upload');
  if(editing&&m.photo){
   if(m.chat.type==='private'){
    // Never leave an unrelated player's image attached to the new caption.
    if(!data.message_id)throw e;
    const cover=fileIds.get(photoKey([],lang));
    if(cover)return api('editMessageMedia',{chat_id:data.chat_id,message_id:data.message_id,
     media:{type:'photo',media:cover,caption:data.text,parse_mode:data.parse_mode},reply_markup:data.reply_markup});
    throw e;
   }
   const {message_id,...rest}=data;
   return api('sendMessage',{...rest,reply_parameters:m.reply_parameters,message_thread_id:m.is_topic_message?m.message_thread_id:undefined});
  }
  return api(method,data);
 }
}
