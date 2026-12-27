import {card} from '../card.js'
import {version} from './version.js'
import {hero} from './hero.js'
import {highQualityHero} from './hero-hi.js'
import {mapArt} from './map-art.js'
import {sprite} from '../art.js'
import {flag} from './flags.js'
import {avatar} from '../avatar.js'
import {rank} from '../rank.js'
import {describe} from './career.js'
import {progress} from './settings.js'
import {lastMatch} from './last-match.js'
import {avgKillLabel,avgKillText,compareAVG} from './player.js'
const value=(n,d=0)=>Number.isFinite(n)?n.toFixed(d):'-'
const textValue=v=>v??'-'
export async function render(visual,lang,tr){
 const players=visual?.players??[],p=players[0]??{nick:'FACEIT SQUAD'},i=lang==='ru'?0:1
 const portraits=await Promise.all(players.map(v=>avatar(v,tr)))
 const images=p.mapView?await Promise.all(p.mapView.rows.slice(0,5).map(v=>mapArt(v,tr))):[]
 const paint=(rawText,rawBox)=>{
  const text=rawText,box=rawBox
  const t=(ru,en)=>i?en:ru
  const label=(v,x,y,w,scale=3,c=2)=>text(textValue(v),x,y,scale,c,w,true,true)
  const frame=(j,x,y,size,c)=>{
   for(let j=-4;j<size+4;j++){const d=Math.floor(Math.sqrt(Math.max(0,(size/2+4)**2-(j-size/2)**2)));box(x+size/2-d,y+j,2*d,1,c)}
   for(let j=0;j<size;j++){const d=Math.floor(Math.sqrt(Math.max(0,(size/2)**2-(j-size/2)**2)));box(x+size/2-d,y+j,2*d,1,0)}
   if(portraits[j])paint.faces.push({rgb:portraits[j],left:x,top:y,size})
   else label(players[j].nick.slice(0,2),x,y+size/2-14,size,4,2)
  }
  const divider=y=>box(30,y,580,2,5)
  if(!players.length){
   hero(box,0,44);label('FACEIT',32,102,576,10,2);label('SQUAD',32,200,576,10,3);return
  }
  if(players.length===2){
   try{const art=highQualityHero();box(0,60,640,256,255);paint.backgrounds.push({...art,x:0,y:60,width:640,height:256})}catch{hero(box,0,60)}
   frame(0,70,80,128,3);frame(1,442,80,128,8)
   label('VS',260,123,120,7,2);flag(box,players[0].country,48,272);flag(box,players[1].country,568,272)
   label(players[0].nick,24,228,275,4,2);label(players[1].nick,341,228,275,4,2)
   label('LVL '+textValue(players[0].level),24,270,275,3,2);label('LVL '+textValue(players[1].level),341,270,275,3,2)
   const avg=compareAVG(players[0],players[1]);
   const rows=[['ELO','elo',0],[avg.label,'avgKills',1],['K/D','kd',2],['ADR','adr',1],[t('ВИНРЕЙТ','WIN RATE'),'wr',0],['HS %','hs',0],[t('МАТЧИ','MATCHES'),'matches',0]]
   rows.forEach(([s,k,d],j)=>{
    const y=320+j*62
    box(20,y,600,56,j%2?1:5)
    const a=players[0][k],b=players[1][k],both=k==='avgKills'?avg.comparable:Number.isFinite(a)&&Number.isFinite(b)
    if(both&&a>b)box(20,y,4,56,3)
    if(both&&b>a)box(616,y,4,56,8)
    label(k==='avgKills'?avg.left:value(a,d),26,y+16,210,4,2)
    label(s,236,y+20,168,2,4)
    label(k==='avgKills'?avg.right:value(b,d),404,y+16,210,4,2)
   })
   return
  }
  if(p.mapView){
   label(p.nick,28,66,300,4,2);label(t('КАРТЫ','MAPS'),340,70,270,3,3)
   const m=p.mapView
   for(const [j,v] of m.rows.entries()){
    const y=115+j*100,c=v.rate==null?4:v.rate<45?7:v.rate<55?3:6
    const detail=m.selected>=0,h=detail?190:90,art=images[j]
    box(22,y,596,h,art?255:1)
    if(art)paint.backgrounds.push({...art,x:22,y,width:596,height:h})
    else sprite(box,v.map,28,y+4,detail?4:3)
    const tx=art?36:detail?230:184,ty=detail?y+114:y+11
    text(v.title,tx,ty,4,2,Math.max(150,436-tx),true);text(v.wr,468,ty,4,c,142,true)
    text((v.wins??'-')+' / '+v.matches+'   AVG '+(v.avg??'-'),tx,ty+36,2,2,610-tx,true)
    text('K/D '+v.kd+'   ADR '+v.adr+(detail?'   HS '+v.hs:''),tx,ty+52,2,2,610-tx,true)
    if(v.rate>0)box(22,y+h-6,Math.round(v.rate*5.96),5,c)
   }
   if(m.selected>=0)m.extra.forEach(([s,v],j)=>{const y=327+j*63;box(22,y,596,55,1);text(s,36,y+9,2,4,400,true);label(v,440,y+15,168,3,2)})
   label(t('ИГР: ','GAMES: ')+m.count,24,645,592,3,4);return
  }
  if(p.form){
   const f=p.form
   label(p.nick,26,66,280,4,2);label(f.title,310,66,304,3,3)
   label(f.record,24,110,360,3,4);label(t('ИГР: ','GAMES: ')+p.period,396,110,220,3,3)
   if(f.screen==='log'){
    f.matches.forEach((g,j)=>{
     const y=156+j*95
     box(24,y,592,85,1);box(24,y,6,85,g.win?6:7)
     text(g.map,40,y+14,4,2,360,true);label(g.score,432,y+16,170,3,g.win?6:7)
     text('KDA '+g.kda+' / K/D '+g.kd+' / ADR '+g.adr,40,y+54,2,4,564,true)
    })
    label(avgKillLabel(f)+'  '+avgKillText(f,'-'),24,652,592,3,3)
   }else f.rows.forEach((r,j)=>{
    const y=155+j*69
    box(24,y,592,61,j%2?1:5)
    text(r.label,36,y+18,3,4,295,true)
    if(f.screen==='trend'){label(r.before,325,y+12,110,2,4);label(r.now,435,y+12,110,2,2);label(r.delta,545,y+12,64,2,r.change>0?6:r.change<0?7:4)}
    else label(r.value,364,y+14,240,4,2)
   })
   return
  }
  const accent=p.theme==='neon'?6:p.theme==='minimal'?4:progress(p,lang)?.left===0?8:3
  if(!portraits[0]){hero(box,0,60,4);box(232,60,408,256,0);box(0,248,232,68,0)}else frame(0,64,106,128,accent)
  text(p.nick,238,83,4,2,380,true);text(p.elo,238,134,8,2,366,true)
  text('ELO / LVL '+textValue(p.level),242,204,3,accent,365,true);flag(box,p.country,192,210)
  const info=p.career?describe(p.career,lang):null
  if(p.screen==='details')text(avgKillLabel(p)+'  '+avgKillText(p,'-'),242,235,2,accent,365,true)
  if(info){text(t('СТИЛЬ: ','STYLE: ')+info.style,35,262,3,2,570,true);text(t('ЗНАЧОК: ','BADGE: ')+info.main,35,294,3,accent,570,true)}
  if(p.screen&&info){
   const data=p.screen==='badges'?info.badges.map(b=>[b.label,(b.n??'-')+' / '+b.goal,b.earned,null]):[...info.metrics.map(v=>[v.label,v.text,false,v.v]),...info.perRound.map(v=>[v.label,v.text,false,null])]
   data.forEach(([s,v,ok,ratio],j)=>{
    const y=343+j*45,percentage=p.screen!=='badges'&&j<info.metrics.length
    box(24,y,592,40,1)
    text(s,34,y+(percentage?5:10),2,4,375,true);label(v,420,y+(percentage?5:10),180,2,ok?6:2)
    if(percentage){
     box(34,y+27,568,7,5)
     if(Number.isFinite(ratio)&&ratio>0)box(34,y+27,Math.round(568*Math.min(1,ratio)),7,accent)
    }
   })
   return
  }
  const g=progress(p,lang),r=rank(p),frac=g?.fraction??r.fraction??0
  box(32,339,576,14,5);if(frac>0)box(32,339,Math.round(576*frac),14,accent)
  text(g?g.label+' '+p.goal+' ELO / '+g.percent+'%':r.max?t('МАКС. УРОВЕНЬ','MAX LEVEL'):r.next?t('ДО УРОВНЯ ','TO LEVEL ')+(p.level+1)+' · '+r.remaining+' ELO':'LVL '+textValue(p.level),35,369,3,2,570,true)
  divider(408)
  const rows=[
   [[avgKillLabel(p),avgKillText(p,'-')],['K/D',value(p.kd,2)],['ADR',value(p.adr,1)]],
   [[t('ВИНРЕЙТ','WIN RATE'),value(p.wr)+'%'],['HS %',value(p.hs)+'%'],[t('МАТЧИ','MATCHES'),textValue(p.matches)],[t('ПОБЕДЫ','WINS'),textValue(p.wins)]]
  ]
  rows.forEach((row,i)=>{const w=Math.floor(588/row.length),y=427+i*91;row.forEach(([s,v],j)=>{const x=26+j*w;label(s,x,y,w-6,2,4);label(v,x,y+29,w-6,5,2)})})
  divider(614)
  const last=lastMatch(p.lastMatchAt,lang,Date.now(),p.zone)
  if(last){text(last.title,32,628,2,4,280,true);text(last.value,32,650,2.5,2,280,true)}
  else text(t('Последние игры','Recent matches'),32,644,2.5,4,280,true)
  p.recent?.slice(0,5).forEach((v,j)=>{box(325+j*56,636,49,42,+v?6:7);label(+v?'W':'L',325+j*56,648,49,3,0)})
 }
 paint.font='inter'
 paint.version=version
 paint.height=!players.length?300:players.length===1&&!p.mapView&&!p.form&&!p.screen?700:760
 paint.period=players.length===2?'VS':players.length?'LIFE':'HOME'
 paint.faces=[]
 paint.backgrounds=[]
 paint.colors=[0x101013,0x222226,0xf6f7fa,0xff6726,0xaab8ca,0x303a4b,0x61eab8,0xff626e,0x43cbff,0x38383d]
 return card({...p,i},false,null,paint)
}
