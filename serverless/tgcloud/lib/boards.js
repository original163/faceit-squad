import {classify} from './season.js'
import {sprite} from './art.js'
import {localDate} from './locale.js'
import {card} from './card.js'
import {deliver} from './screen.js'
const fixed=(n,d=0)=>Number.isFinite(n)?n.toFixed(d):'-'
function face(paint,text,p,left,top,size){
 if(p.rgb)paint.faces.push({rgb:p.rgb,left,top,size})
 else text(p.nick.slice(0,2),left+size/2-18,top+size/2-10,3,4,36,true)
}
const metrics=[['ELO','elo'],['LVL','level'],['K/D','kd',2],['ADR','adr',1],['WR %','win'],['HS %','hs']]
export function comparison(a,b,c){
 const players=c?[a,b,c]:[a,b],colors=[3,8,2],cols=players.length
 const gap=12,width=Math.floor((600-gap*(cols-1))/cols)
 const left=j=>20+j*(width+gap)
 const header=64,rowTop=234,rowHeight=62
 const paint=(text,box)=>{
   const center=(v,j,y,size,color)=>{
     v=String(v)
     const available=width-16,scale=Math.min(size,Math.max(1,Math.floor(available/(6*v.length))))
     text(v,left(j)+Math.max(8,Math.floor((width-6*scale*v.length)/2)),y,scale,color,available,true)
   }
   players.forEach((p,j)=>{
     const x=left(j),color=colors[j],size=64
     box(x,header,width,156,1)
     box(x,header,width,4,color)
     const faceLeft=x+Math.floor((width-size)/2)
     box(faceLeft-3,82,70,70,5)
     face(paint,text,p,faceLeft,85,size)
     const nick=String(p.nick)
     const line=Math.floor((width-16)/12)
     if(nick.length>line){const split=Math.ceil(nick.length/2);center(nick.slice(0,split),j,168,2,2);center(nick.slice(split),j,184,2,2)}
     else center(nick,j,173,3,2)
     const style=classify(p.career??{})?.style??(a.i===0?'НЕТ ДАННЫХ':'UNAVAILABLE')
     center(style,j,203,2,4)
   })
   metrics.forEach(([label,key,d],k)=>{
     const y=rowTop+k*rowHeight
     const values=players.map(p=>fixed(p[key],d)),numbers=values.filter(v=>v!=='-').map(Number)
     const best=Math.max(...numbers),distinct=best>Math.min(...numbers)
     values.forEach((v,j)=>{
       const x=left(j),winner=distinct&&Number(v)===best
       box(x,y,width,56,k%2?1:5)
       center(label,j,y+7,2,4)
       center(v,j,y+24,4,winner?6:2)
       if(winner)box(x+8,y+53,width-16,3,6)
     })
   })
 }
 paint.height=620
 paint.period='VS'
 paint.faces=[]
 return card(a,false,null,paint)
}
export function teammatesBoard(p,list,count){
 const paint=(text,box)=>{
   text(p.i?'FRIENDS':'ДРУЗЬЯ',26,70,3,2,258)
   text((p.i?'MATCHES ':'МАТЧЕЙ ')+count+' / 50',344,74,2,3,268)
   list.forEach((v,j)=>{
     const y=114+j*94
     box(20,y,600,86,1)
     text(String(j+1),32,y+33,3,4,38)
     face(paint,text,v,78,y+11,64)
     text(v.nick,158,y+14,3,2,388,true)
     text('LVL '+fixed(v.level),158,y+49,2,4,140)
     text(String(v.count),552,y+26,4,6,56)
   })
 }
 paint.period='5V5'
 paint.faces=[]
 return card(p,false,null,paint)
}
export function board(p,view){
  const paint=(text,box)=>{
    text(p.nick,24,72,4,2,350)
    const m=view.mapView,s=view.form
    const heading=m?'MAPS':s.screen==='trend'?'TREND':s.screen==='log'?'HISTORY':'FORM'
    text(heading,466,74,3,3)
    const row=(i,left,right,color=2)=>{
      const y=132+i*56
      box(24,y,592,48,1)
      text(left,38,y+15,2,4,260)
      text(right,312,y+14,3,color,286)
    }
    if(m){
      m.rows.forEach((v,i)=>{
        const y=132+i*86,c=v.rate==null?4:v.rate<45?7:v.rate<55?3:6
        box(24,y,592,76,1)
        text(v.title,38,y+11,3,2,290)
        text(v.wr,468,y+11,3,c,130)
        const record=v.wins==null?v.matches+' GAMES':v.wins+'W '+(v.matches-v.wins)+'L'
        text(record+' / KD '+v.kd+' / ADR '+v.adr,38,y+40,2,4)
        if(v.rate>0)box(24,y+71,Math.round(v.rate*5.92),5,c)
      })
      if(m.selected>=0){
        text('HS '+m.rows[0].hs,38,220,2,2)
        if(m.extra.length)text('5V5 / LIFETIME',312,220,2,3)
      }
      if(m.selected>=0)m.extra.forEach((v,i)=>row(i+2,[p.i===0?'ПЕРВЫЕ ДУЭЛИ':'ENTRY','1V1','UTILITY / ROUND','SNIPER %','MVP %'][i],v[1]))
      text((view.period?'LAST ':'5V5 / ')+m.count+' GAMES',24,562,2,4)
    }else if(s.screen==='log'){
      s.matches.forEach((g,i)=>{
        const y=112+i*96,c=g.win?6:7
        box(20,y,600,90,1)
        box(20,y,4,90,c)
        sprite(box,g.map,32,y+17,2)
        text(String(i+1),138,y+9,2,4,18)
        text(g.map,162,y+7,3,2,264,true)
        text(g.win?'W':'L',450,y+7,3,c,28,true)
        text(g.score.replaceAll(' ',''),492,y+7,3,2,118)
        text(localDate(g.finishedAt,p),138,y+36,2,4,466)
        text('KDA '+g.kda,138,y+63,2,2,194)
        text('K/D '+g.kd,336,y+63,2,3,134)
        text('ADR '+g.adr,476,y+63,2,6,134)
      })
    }else{
      s.rows.slice(0,4).forEach((v,j)=>{
        const x=24+j*150
        text(['WIN %','K/D','ADR','HS %'][j],x,125,2,4)
        text(v.value,x,151,3,j===1?3:j===2?6:2,138)
      })
      const games=s.matches.slice().reverse()
      for(const [key,y,c] of [['kd',198,3],['adr',348,6]]){
        box(24,y,592,138,1)
        const values=games.map(g=>Number(g[key]))
        const max=Math.max(1,...values.filter(Number.isFinite))
        text(key==='kd'?'K/D':'ADR',38,y+12,2,c)
        text(max.toFixed(1),38,y+38,2,4,66)
        text('0',38,y+110,2,4)
        for(let j=0;j<3;j++)box(112,y+34+j*42,484,1,5)
        let prev
        values.forEach((v,j)=>{
          if(!Number.isFinite(v)){prev=null;return}
          const x=112+Math.round(480*j/Math.max(1,values.length-1)),h=y+118-Math.round(84*v/max)
          if(prev){
            const steps=Math.max(x-prev.x,Math.abs(h-prev.h))
            for(let k=0;k<steps;k++)box(Math.round(prev.x+(x-prev.x)*k/steps),Math.round(prev.h+(h-prev.h)*k/steps),3,3,c)
          }
          box(x-1,h-1,5,5,c);prev={x,h}
        })
      }
      text('K / D / A   '+s.totals,24,503,2,4)
      text('LATEST',532,503,2,2)
      const width=Math.floor(592/s.matches.length)
      s.matches.slice().reverse().forEach((g,i)=>box(24+i*width,546,width-1,24,g.win?6:7))
    }
  }
  paint.period=view.period
  return card(p,false,null,paint)
}
export async function publish(tr,id,mid,reply,render,caption,rows){
  tr.stage('render')
  tr.log('render.start')
  const start=Date.now(),bytes=render()
  tr.log('render.done',{size:bytes.length,durationMs:Date.now()-start})
  return deliver(tr,id,mid,reply,bytes,'stats.png',caption,rows?{inline_keyboard:rows}:undefined)
}
export function careerBoard(p,view,games=[]){
 const t=(ru,en)=>p.i===0?ru:en,c=p.career??{},rank=view?.rank
 const pct=(a,b)=>Number.isFinite(a)&&b>0&&a<=b?Math.round(a/b*100)+'%':'-'
 const stat=(a,b)=>pct(a,b)==='-'?'-':pct(a,b)+'  '+a+'/'+b
 const avg=k=>{
   const values=games.map(g=>g[k]).filter(Number.isFinite)
   return values.length?fixed(values.reduce((a,b)=>a+b,0)/values.length,k==='kd'?2:1):'-'
 }
 const wins=games.filter(g=>g.win===1).length
 const paint=(text,box)=>{
   text(p.nick,24,58,3,2,340)
   text('CAREER',455,58,3,3,160)
   box(24,96,592,92,1)
   text(games.length?t('ПОСЛЕДНИЕ ИГРЫ','RECENT MATCHES')+' / '+games.length:t('ОТКРОЙ ФОРМУ ДЛЯ ЗАГРУЗКИ МАТЧЕЙ','OPEN FORM TO LOAD RECENT MATCHES'),38,110,2,6)
   text('K/D '+avg('kd'),38,145,3,2,173)
   text('ADR '+avg('adr'),222,145,3,2,177)
   text(games.length?wins+'W '+(games.length-wins)+'L':'-',421,145,3,2,178)
   text(t('ЗА ВСЁ ВРЕМЯ','LIFETIME STATS')+' / '+(c.matches??p.matches??'-'),24,206,2,3)
   const entries=[[t('ПЕРВЫЕ ДУЭЛИ','OPENING DUELS'),stat(c.first,c.entry)],['1V1',stat(c.soloWins,c.solo)],['1V2',stat(c.pairWins,c.pair)],[t('УСПЕШНЫЕ ФЛЕШКИ','FLASH SUCCESS'),stat(c.success,c.flashes)],[t('ДОЛЯ СНАЙПЕРСКИХ','SNIPER SHARE'),stat(c.sniper,c.kills)]]
   entries.forEach(([label,value],j)=>{
     const y=232+j*25
     text(label,24,y,2,4,245);text(value,289,y,2,2,326)
   })
   box(24,360,592,70,1)
   text((view?.lifetime===false?t('ФОРМА','FORM'):t('ЗА КАРЬЕРУ','LIFETIME'))+' / '+t('СОБРАНО ','COLLECTED ')+(view?.count??0)+'/50',38,372,2,4)
   text(rank?.style??t('МАЛО ДАННЫХ','LIMITED DATA'),38,397,3,2,245)
   text(rank?.title??'-',305,397,3,8,294)
   text(t('ИЗМЕНЕНИЯ','CONFIRMED CHANGES'),24,448,2,3)
   if(!view?.last?.length){
     text(t('ОТКРЫВАЙ МАТЧИ В ИСТОРИИ','OPEN MATCHES IN HISTORY'),24,488,2,2)
     text(t('ПЕРВАЯ ЗАПИСЬ ПОСЛЕ 50 ПОЛНЫХ ИГР','FIRST RECORD AFTER 50 COMPLETE GAMES'),24,522,2,4)
   }
   view?.last?.slice(0,5).forEach((v,j)=>{
     const y=475+j*23
     text(localDate(v.at,p,Date.now(),true),24,y,2,4,128)
     text(v.style+' / '+(v.title??'-'),160,y,2,2,295)
     text(v.reason,467,y,2,6,150)
   })
 }
 paint.period='CAREER'
 return card(p,false,null,paint)
}
export function matchBoard(p,g,d){
 const paint=(text,box)=>{
   text(p.nick,24,65,3,2,344)
   text(g.map,380,65,3,3,232)
   sprite(box,g.map,24,110,4)
   text(localDate(g.finishedAt,p),238,122,2,4)
   text((g.win?'WIN ':'LOSS ')+String(g.score).replaceAll(' ',''),238,156,4,g.win?6:7)
   text('K/D '+fixed(g.kd,2)+'  ADR '+fixed(g.adr,1),238,198,2,2)
   const metrics=[['ROUNDS',d.rounds],['SNIPER KILLS',d.sniper],['ENTRY WINS / TRIES',[d.first,d.entry]],['FLASH SUCCESS / USED',[d.success,d.flashes]],['ENEMIES FLASHED',d.blind],['CLUTCH KILLS',d.clutch],['1V1 WINS / TRIES',[d.soloWins,d.solo]],['1V2 WINS / TRIES',[d.pairWins,d.pair]]]
   metrics.forEach(([label,v],j)=>{
     const y=240+43*j
     box(24,y,592,37,1)
     text(label,38,y+11,2,4)
     text([v].flat().map(x=>x??'-').join(' / '),454,y+8,3,2,150)
   })
 }
 paint.period='MATCH'
 return card(p,false,null,paint)
}
