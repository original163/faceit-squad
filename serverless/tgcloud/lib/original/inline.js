import {lastMatch} from './last-match.js';
import {locale,translator} from './language.js';
import {avgKillLabel,avgKillText,compareAVG} from './player.js';
const example='original163 или original163 vs donk';
const val=(x,suffix='')=>x==null?'—':x+suffix;
const kd=p=>p.kd==null?'—':p.kd.toFixed(2);
const link=p=>({text:p.nick+' ↗',url:'https://www.faceit.com/en/players/'+encodeURIComponent(p.nick)});
const form=p=>p.recent.map(x=>+x?'🟩':'🟥').join('')||'—';
function article(id,title,description,message,players=[],lang='ru'){
 const t=translator(lang);
 const result={type:'article',id,title,description,input_message_content:{message_text:message}};
 if(players.length)result.reply_markup={inline_keyboard:[players.map(link),[{text:t('🎮  Открыть FACEIT Squad'),url:'https://t.me/FaceitOriginalBot?start=card'}]]};
 return result;
}
function hint(title,lang){
 const t=translator(lang);
 return article('help',title,t(example),t('Статистика CS2 в Telegram\n@FaceitOriginalBot original163\n@FaceitOriginalBot original163 vs donk'),[],lang);
}
export function card(p,lang='ru'){
 const t=translator(lang);
 const last=lastMatch(p.lastMatchAt,lang,Date.now(),p.zone);
 const title=p.nick+' · '+val(p.elo)+t(' Elo · ур. ')+val(p.level);
 const desc=avgKillLabel(p)+' '+avgKillText(p)+'   ·   K/D '+kd(p)+'   ·   ADR '+val(p.adr)+t('   ·   Победы ')+val(p.wr,'%');
 return article('profile',title,desc,[
   'FACEIT  /  CS2  ·  '+p.nick,
   val(p.elo)+t(' Elo   ·   Уровень ')+val(p.level),
   '',desc,t('Хедшоты ')+val(p.hs,'%')+t('   ·   Матчи ')+val(p.matches),
   t('Последние матчи  ')+form(p)+(last?'\n'+last.line:'')
 ].join('\n'),[p],lang);
}
export function versus(a,b,lang='ru'){
 const t=translator(lang);
 const title=a.nick+' VS '+b.nick;
 const diff=a.elo==null||b.elo==null?'':a.elo===b.elo?t('Рейтинг равный'):(a.elo>b.elo?a:b).nick+t(' опережает на ')+Math.abs(a.elo-b.elo)+' Elo';
 const desc=val(a.elo)+'  /  '+val(b.elo)+' Elo';
 const avg=compareAVG(a,b);
 const stats=[['Elo',p=>val(p.elo)],[t('Уровень'),p=>val(p.level)],[avg.label,p=>p===a?avg.left:avg.right],['K/D',kd],['ADR',p=>val(p.adr)],[t('Винрейт'),p=>val(p.wr,'%')],[t('Хедшоты'),p=>val(p.hs,'%')],[t('Матчи'),p=>val(p.matches)]];
 const rows=stats.map(([label,f])=>[String(f(a)),label,String(f(b))]);
 const widths=[0,2].map(i=>Math.max(6,...rows.map(row=>row[i].length)));
 const compact=Math.max(widths[0],a.nick.length)+Math.max(widths[1],b.nick.length)>19;
 const left=compact?'A':a.nick, right=compact?'B':b.nick;
 const w1=Math.max(widths[0],left.length),w2=Math.max(widths[1],right.length);
 function row(x,label,y){
   const center=label.padStart(Math.floor((9+label.length)/2)).padEnd(9);
   return (x.padStart(w1)+center+y).trimEnd();
 }
 const heading='FACEIT · CS2'+(compact?'\nA · '+a.nick+'\nB · '+b.nick:'');
 const table=[row(left,'VS',right),'─'.repeat(w1+9+w2),...rows.map(r=>row(...r))].join('\n');
 const message=heading+'\n'+table+(diff?'\n'+diff:'');
 const item=article('versus',title,desc,message,[a,b],lang);
 item.input_message_content.entities=[
   {type:'bold',offset:0,length:heading.length},
   {type:'pre',offset:heading.length+1,length:table.length}
 ];
 if(diff)item.input_message_content.entities.push({type:'bold',offset:message.length-diff.length,length:diff.length});
 return item;
}
export async function answer(q,load,decorate=item=>item){
 const lang=locale(q.from),t=translator(lang);
 const reply=(result,ttl=2)=>({inline_query_id:q.id,results:result?[result]:[],cache_time:ttl,is_personal:true,next_offset:''});
 if(q.offset)return reply(null);
 const names=q.query.trim().split(/\s+vs\s+/i);
 if(names.length>2||names.some(n=>!/^[-_a-z0-9]{1,32}$/i.test(n)))return reply(hint(t('Введи ник FACEIT или два ника через vs'),lang));
 if(names[0].toLowerCase()===names[1]?.toLowerCase())return reply(hint(t('Укажи двух разных игроков'),lang));
 const players=await Promise.all(names.map(n=>load(n,true,20)));
 const bad=players.findIndex(p=>p.error);
 if(bad>=0)return reply(hint(names[bad]+' · '+t(players[bad].error),lang));
 return reply(decorate(players.length===1?card(players[0],lang):versus(...players,lang),players,lang),30);
}
