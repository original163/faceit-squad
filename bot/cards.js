import {renderer,failed,succeeded} from './runtime.js';
import {mapCard} from './map-card.js';
import {backdrop} from './backdrop.js';
import {careerCard} from './career-card.js';
import {describe} from './tgcloud/lib/career.js';
import {formCard} from './form-card.js';
import {progress} from './tgcloud/lib/settings.js';
import {lastMatch} from './tgcloud/lib/last-match.js';
import {translator} from './tgcloud/lib/language.js';
import {avatar,flag,rank} from './identity.js';
import {readFileSync} from 'node:fs';
import {initWasm,Resvg} from '@resvg/resvg-wasm';
await initWasm(readFileSync(new URL('./node_modules/@resvg/resvg-wasm/index_bg.wasm',import.meta.url)));
const art=readFileSync(new URL('./assets/duel.png',import.meta.url)).toString('base64');
const linux=process.platform==='linux';
function linuxFont(name){
 const locations=[
  new URL('./fonts/'+name+'.ttf',import.meta.url),
  '/usr/share/fonts/truetype/liberation/'+name+'.ttf',
  '/usr/share/fonts/truetype/liberation2/'+name+'.ttf'
 ];
 for(const file of locations){
  try{return readFileSync(file)}
  catch(e){if(e.code!=='ENOENT')throw e}
 }
 throw new Error('Для карточек нужен Liberation Sans: установите пакет fonts-liberation.');
}
const font=linux?{fontBuffers:['LiberationSans-Bold','LiberationSans-BoldItalic'].map(linuxFont),defaultFontFamily:'Liberation Sans'}:{fontBuffers:['Arial Bold','Impact','Arial Bold Italic'].map(f=>readFileSync('/System/Library/Fonts/Supplemental/'+f+'.ttf')),defaultFontFamily:'Arial'};
const orange='#ff6726',blue='#43cbff',white='#f6f7fa',muted='#aab8ca',bg='#101013';
const esc=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const T=(v,x,y,s,c=white,align='start',face='Arial')=>`<text x="${x}" y="${y}" text-anchor="${align}" fill="${c}" font-family="${linux?'Liberation Sans':face}" font-weight="${linux||face==='Arial'?700:400}" font-size="${s}">${esc(v)}</text>`;
const R=(x,y,w,h,c,r=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
const hero=(x,y,w)=>`<image x="${x}" y="${y}" width="${w}" height="${w*.4}" xlink:href="data:image/png;base64,${art}"/>`;
const name=(n,x,y,size,limit,align='start')=>T(n,x,y,Math.min(size,limit/[...n].reduce((s,c)=>s+(/[WMwm]/.test(c)?.97:/[1a-z0-9_-]/.test(c)?.62:.78),0)),white,align);
const pct=x=>x==null?'—':x+'%';
const stats=[['K/D',p=>p.kd?.toFixed(2)],['ADR',p=>p.adr],['ВИНРЕЙТ',p=>pct(p.wr)],['ХЕДШОТЫ',p=>pct(p.hs)],['МАТЧИ',p=>p.matches],['ПОБЕДЫ',p=>p.wins]];
const grad='<defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#101013" stop-opacity="0"/><stop offset="1" stop-color="#101013"/></linearGradient><linearGradient id="side"><stop offset="0" stop-color="#101013" stop-opacity="0"/><stop offset="1" stop-color="#101013"/></linearGradient></defs>';
function portrait(image,x,y,r,color,id){
 if(!image)return '';
 const size=2*r/Math.min(image.width,image.height);
 const w=image.width*size,h=image.height*size;
 return `<defs><clipPath id="${id}"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath></defs>
 <circle cx="${x}" cy="${y}" r="${r+10}" fill="${bg}" stroke="${color}" stroke-width="6"/>
 <image x="${x-w/2}" y="${y-h/2}" width="${w}" height="${h}" clip-path="url(#${id})" xlink:href="${image.src}"/>`;
}
function profile(p,img,story,t,last,lang){
 const goal=progress(p,lang);
 const {accent:levelColor,next,remaining,max,fraction}=rank(p);
 const neon=p.theme==='neon',minimal=p.theme==='minimal',won=goal?.left===0;
 const accent=won?'#ffcd58':neon?'#46ffe1':minimal?'#ccd9ed':levelColor;
 let s=img?'':'<g opacity=".76">'+hero(-36,0,1150)+'</g>'+R(305,0,210,465,'url(#side)')+R(510,0,395,465,bg)+R(0,320,900,144,'url(#fade)');
 if(neon||won){
  const color=won?'#ffb229':'#965bff';
  s+=R(0,0,900,6,color)+R(0,6,620,3,accent);
  for(let i=0;i<8;i++)s+='<path d="M'+(7+i*58)+' 404 l143 -375" stroke="'+color+'" stroke-width="12" opacity=".18"/>';
 }
 if(img){

  if(neon||won)for(const r of [172,182,193])s+='<circle cx="215" cy="213" r="'+r+'" fill="none" stroke="'+accent+'" stroke-width="3" opacity=".42"/>';
  s+=portrait(img,215,213,151,accent,'profile');
 }
 if(won)for(const [x,y] of [[42,91],[368,62],[406,252],[83,349],[28,275],[325,374]]){
  s+='<path d="M'+x+' '+y+'l4 11 11 4 -11 4 -4 11 -4 -11 -11 -4 11 -4 Z" fill="'+accent+'"/>';
 }
 const info=p.career?describe(p.career,lang):null;
 s+=T(won?t('ЦЕЛЬ ДОСТИГНУТА'):story?'COUNTER-STRIKE 2':'FACEIT  /  SQUAD',855,57,28,accent,'end')+name(p.nick,855,127,60,441,'end');
 s+=T(p.elo,855,246,linux?113:125,white,'end','Impact')+T(t('ELO    /    УРОВЕНЬ ')+(p.level??'—'),855,293,31,accent,'end');
 s+=flag(p.country,399,263,42);
 if(info){
  s+=T((lang==='ru'?'Стиль':'Style')+'   /   '+info.style,855,347,31,white,'end');
  s+=T((lang==='ru'?'Значок':'Badge')+'   /   '+info.main,855,395,30,'#ffb266','end');
 }
 if(goal){
  s+=R(44,427,812,17,'#293446',8);
  if(goal.fraction>0)s+=R(44,427,Math.max(8,812*goal.fraction),17,accent,8);
  s+=T(goal.label+'  ·  '+p.goal+' Elo   /   '+goal.percent+'%',44,497,31,white);
  s+=T(goal.status,856,497,30,accent,'end');
 }else if(max||next){
  s+=R(44,427,812,17,'#293446',8);
  if(fraction>0)s+=R(44,427,Math.max(8,812*fraction),17,accent,8);
  s+=T(max?t('Максимальный уровень'):t('До уровня ')+(p.level+1)+t(' осталось ')+remaining+' Elo',44,497,32,white);
  s+=T(max?'LVL 10':next+' ELO',856,497,31,accent,'end');
 }else s+=R(44,473,812,5,accent);
 stats.forEach(([label,get],i)=>{
  const x=171+i%3*279,y=578+Math.floor(i/3)*147;
  s+=T(t(label),x,y,30,muted,'middle')+T(get(p),x,y+72,61,white,'middle');
 });
 if(neon){
  s+=R(44,526,400,3,'#965bff')+R(444,526,412,3,accent);
  for(const x of [307,586])s+=R(x,553,2,245,'#413557');
 }
 s+=R(44,842,812,2,'#303a4b');
 if(last)s+=T(last.title.toUpperCase(),44,897,24,muted)+T(last.value,44,941,31,white);
 else s+=T(t('ПОСЛЕДНИЕ ИГРЫ'),44,927,30,white);
 if(!p.recent.length)s+=T('—',850,927,40,muted,'end');
 p.recent.forEach((v,i)=>{const x=435+i*87;s+=R(x,878,73,71,+v?'#61eab8':'#ff626e',9)+T(+v?'W':'L',x+36,928,40,bg,'middle')});
 return s;
}
function duel(a,b,images,t){
 let s='<g opacity=".63">'+hero(0,0,900)+'</g>'+R(0,201,900,160,'url(#fade)')+T('VS',450,205,109,white,'middle','Impact');
 s+=portrait(images[0],185,150,119,orange,'a')+portrait(images[1],715,150,119,blue,'b');
 s+=flag(a.country,180,379,40)+flag(b.country,680,379,40);
 s+=name(a.nick,40,355,51,380)+name(b.nick,860,355,51,380,'end');
 s+=T('LVL '+(a.level??'—'),40,408,32,orange)+T('LVL '+(b.level??'—'),860,408,32,blue,'end');
 s+=R(40,442,399,6,orange)+R(461,442,399,6,blue);
 [['ELO',p=>p.elo],...stats.slice(0,5)].forEach(([label,get],i)=>{
  const y=520+i*83,v=get(a),w=get(b);
  if(i%2)s+=R(28,y-57,844,77,'#222226',8);
  const x=parseFloat(v),z=parseFloat(w);
  s+=T(v,55,y,53,x>z?orange:white)+T(t(label),450,y-5,33,muted,'middle')+T(w,845,y,53,z>x?blue:white,'end');
 });
 return s;
}
const cache=new Map(),render=renderer();
export async function draw(players=[],story=false,lang='ru',widget=false){
 const t=translator(lang);
 const last=players.length===1?lastMatch(players[0].lastMatchAt,lang,Date.now(),players[0].zone):null;
 const key=JSON.stringify([story,players,lang,widget,last?.value]);
 if(cache.has(key))return cache.get(key);
 try{return await render(key,async()=>{
 const images=await Promise.all(players.map(p=>avatar(p.avatar)));
 const range=players.length===1&&players[0].period?t('ПОСЛЕДНИЕ ')+players[0].period:t('ЗА ВСЁ ВРЕМЯ');
 const maps=players.length===1&&players[0].mapView;
 const h=maps&&maps.selected<0?291+152*maps.rows.length:[360,1051,1040][players.length];
 const form=players.length===1&&players[0].form;
 const career=players.length===1&&players[0].screen;
 let body=maps?await mapCard(players[0],lang,{T,R,name}):career?careerCard(players[0],images[0],lang,{T,R,name,portrait}):form?formCard(players[0],images[0],lang,{T,R,name,portrait}):players.length===2?duel(...players,images,t):players.length?profile(players[0],images[0],story,t,last,lang):'<g opacity=".56">'+hero(0,0,900)+'</g>'+T('FACEIT',450,172,linux?62:78,white,'middle','Impact')+T('SQUAD',450,253,linux?62:78,orange,'middle','Impact');
 if(players.length&&!story)body+=R(0,h-70,900,70,'#19191d')+T('@FaceitOriginalBot',44,h-23,30,white)+T('CS2   /   '+range,856,h-23,26,muted,'end');
 if(story){
  // Telegram places its link widget. Keep all data above y=990 on the 900×1600 canvas.
  const color=players.length===1?rank(players[0]).accent:orange;
  const title=maps?(lang==='ru'?'КАРТЫ CS2':'CS2 MAPS'):career?'FACEIT SQUAD':form?form.title:players.length===1?t('ПРОФИЛЬ'):players.length?t('СРАВНЕНИЕ'):'FACEIT SQUAD';
  const content=players.length?
    '<defs><clipPath id="cardCrop"><rect width="900" height="970"/></clipPath></defs><g transform="translate(63 164) scale(.86)" clip-path="url(#cardCrop)">'+body+'</g>':
    '<g transform="translate(0 325)">'+body+'</g>'+T(t('ПРОФИЛЬ    /    VS    /    КАРТЫ'),450,765,34,white,'middle');
  body=T(title,62,132,36,white)+
   T(players.length?range:'CS2',838,130,26,muted,'end')+
   R(62,151,776,4,color)+content+R(62,1010,776,3,'#334050')+
   (widget?'':T('@FaceitOriginalBot',450,1400,31,muted,'middle'));
 }
 const png=rasterize(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${story?1080:900}" height="${story?1920:h}" viewBox="0 0 900 ${story?1600:h}">${grad}${backdrop(story?1600:h,players[0]?.theme)}${body}</svg>`);
 if(cache.size>=12)cache.delete(cache.keys().next().value);
 succeeded('cards');
 cache.set(key,png);
 return png;
 });
 }catch(e){failed('render',e,'cards');throw e}
}

export function rasterize(svg){
 const res=new Resvg(svg,{font});
 let png;
 try{const img=res.render();try{png=Buffer.from(img.asPng())}finally{img.free()}}finally{res.free()}
 return png;
}
