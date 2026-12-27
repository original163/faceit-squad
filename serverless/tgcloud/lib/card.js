import {sprite} from './art.js'
import {interLayout,interPaint} from './original/inter.js'
import {localDate,localLabel} from './locale.js'
import {rank,progress} from './rank.js'
// Indexed PNG. Each scanline starts with filter 0. Store DEFLATE blocks verbatim.
const W=640
const palette=[0x0b1019,0x151f2f,0xf5f8ff,0xff6534,0xaabbd0,0x25354b,0x6aebbf,0xff586c,0xffbc62,0x354964,
  ...Array.from({length:216},(_,n)=>Math.floor(n/36)*51*65536+Math.floor(n/6)%6*51*256+n%6*51)]
const word=n=>[n>>>24,n>>>16&255,n>>>8&255,n&255]
const crcTable=Array.from({length:256},(_,c)=>{
  for(let i=0;i<8;i++) c=c&1 ? 0xedb88320^(c>>>1) : c>>>1
  return c
})
function png(raw,portrait,colors=palette,backgrounds=[],runs=[]) {
  const H=raw.length/(W+1)
  const rgb=portrait||backgrounds.length||runs.length?deflateRGB(rgbFrame(raw,portrait,colors,backgrounds,runs)):null
  const out=new Uint8Array((rgb??raw).length+1024)
  let pos=0
  function put(bytes){out.set(bytes,pos);pos+=bytes.length}
  function chunk(name,data){
    put(word(data.length))
    const start=pos
    put([...name].map(x=>x.charCodeAt(0)))
    put(data)
    let c=-1
    for(let i=start;i<pos;i++) c=(c>>>8)^crcTable[(c^out[i])&255]
    put(word(~c))
  }
  put([137,80,78,71,13,10,26,10])
  chunk('IHDR',[...word(W),...word(H),8,rgb?2:3,0,0,0])
  if(rgb){chunk("IDAT",rgb);chunk("IEND",[]);return out.slice(0,pos)}
  chunk('PLTE',colors.flatMap(n=>word(n).slice(1)))
  const z=new Uint8Array(raw.length+6+5*Math.ceil(raw.length/65535))
  z.set([120,1])
  let j=2,a=1,b=0
  for(let i=0;i<raw.length;i+=65535){
    const n=Math.min(65535,raw.length-i)
    z.set([+(i+n===raw.length),n,n>>8,~n,~n>>8],j)
    z.set(raw.subarray(i,i+n),j+5)
    j+=5+n
  }
  for(const x of raw){a=(a+x)%65521;b=(b+a)%65521}
  z.set(word((b<<16)|a),j)
  chunk('IDAT',z)
  chunk('IEND',[])
  return out.slice(0,pos)
}
// Five columns per glyph, low bit at the top.
const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.%/ :'
const glyphs=('7e1111117e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090901 3e41495172 7f0808087f 41417f4141 2040413f01 7f08142241 7f40404040 7f020c027f 7f0408107f 3e4141413e 7f09090906 3e4151215e 7f09192946 4649494931 01017f0101 3f4040403f 1f2040201f 7f2018207f 6314081463 0304780403 6151494543 '+
'3e5149453e 00427f4000 6249514946 2241494936 1814127f10 2745454539 3e49494930 0171090503 3649494936 064949493e 0808080808 4040404040 0060600000 2313086462 2010080402 0000000000 0036360000').split(' ').map(g=>g.match(/../g).map(x=>parseInt(x,16)))
const russian={
 А:'A',Б:'7f49494931',В:'B',Г:'7f01010101',Д:'603e212f60',Е:'E',Ё:'7d55545544',Ж:'63147f1463',З:'2241494936',И:'7f1008047f',Й:'7e21120a7e',К:'K',Л:'403e01017f',М:'M',Н:'H',О:'O',П:'7f0101017f',Р:'P',С:'C',Т:'T',У:'070848483f',Ф:'0e117f110e',Х:'X',Ц:'3f20203f60',Ч:'070808087f',Ш:'7f407f407f',Щ:'3f203f207f',Ъ:'017f484830',Ы:'7f4830007f',Ь:'7f48484830',Э:'224949493e',Ю:'7f083e413e',Я:'460929197f'
}
for(const [ch,g] of Object.entries(russian))russian[ch]=g.length===1?glyphs[chars.indexOf(g)]:g.match(/../g).map(x=>parseInt(x,16))
export function card(p,isDemo=false,portrait=null,paint=null){
  const pixels=new Uint8Array((W+1)*(paint?.height??600))
  const runs=[]
  function box(x,y,w,h,c){
    for(let i=y;i<y+h;i++){
      const k=i*(W+1)+x+1
      pixels.fill(c,k,k+w)
    }
  }
  function text(value,x,y,size,c,width=W-x-20,literal=false,center=false){
    if(paint?.font==='inter'){
      const original=String(value??'—');const raw=(!literal&&p.i===0&&value!==p.nick)?localLabel(original.toUpperCase()):original;
      const weight=size>=3||c===2&&y<60?700:400;const run=interLayout(raw,x,y,size,c,width,center,weight);runs.push(run);return run.width;
    }
    const raw=String(value??'-').toUpperCase()
    const str=(!literal&&p.i===0&&value!==p.nick?localLabel(raw):raw).slice(0,Math.floor(width/6))
    size=Math.min(size,Math.max(1,Math.floor(width/(6*str.length))))
    for(const ch of str){
      const cols=russian[ch]??glyphs[chars.indexOf(ch)]??glyphs[chars.indexOf("-")]
      for(let i=0;i<5;i++) for(let bit=0;bit<7;bit++)
        if(cols[i]&(1<<bit)) box(x+i*size,y+bit*size,size,size,c)
      x+=6*size
    }
  }
  box(0,0,W,6,3)
  for(let i=0;i<3;i++) for(let y=0;y<18;y++) box(34+16*i-(y>>1),24+y,10,1,3)
  const brandWidth=text('FACEIT / SQUAD',94,26,2,2)
  if(paint?.font==='inter'&&paint.version)text('v'+paint.version,94+brandWidth+10,27,1.45,4,95,true)
  if(paint?.font!=='inter')text(isDemo?'CS2 / DEMO':paint?.period?'CS2 / '+paint.period:'CS2 / LIFE',440,26,2,isDemo?3:4)
  if(paint){
    paint(text,box)
    return png(pixels,paint.faces?.length?paint.faces:null,paint.colors?paint.colors.concat(palette.slice(10)):palette,paint.backgrounds??[],runs)
  }
  const view=p.view,info=view?.rank
  const goal=progress(p,'en'),r=rank(p)
  const accent=goal?.left===0?8:3
  box(24,62,592,184,1)
  for(let y=0;y<144;y++)for(let x=0;x<144;x++){
    const d=(x-71.5)**2+(y-71.5)**2
    if(d>72**2)continue
    box(42+x,80+y,1,1,d>68**2?accent:d>64**2?0:5)
  }
  if(!portrait)text(p.nick.slice(0,2),p.nick.length===1?98:81,132,6,2)
  text(p.nick,206,86,5,2,380)
  text(p.elo,206,133,7,accent,215)
  text('ELO',431,164,2,4)
  for(let y=0;y<64;y++){
    const edge=Math.max(0,Math.abs(y-32)-16)
    box(516+edge,125+y,74-edge*2,1,accent)
  }
  const level=String(p.level??'-')
  text(level,555-level.length*12,144,4,0)
  emblem(box,205,206,3)
  text(info?.style??'-',232,208,2,2,155)
  emblem(box,393,206,8)
  text(info?.title??'-',420,208,2,8,186)
  text((view?.lifetime===false?'LAST 50':'LIFETIME')+' / '+(view?.count??0)+' OF 50',206,229,1,4)
  const fraction=goal?.fraction??r.fraction??0
  box(24,264,592,12,5)
  box(24,264,Math.round(592*fraction),12,accent)
  text(goal?'GOAL '+p.goal+' / '+goal.percent+'%':r.max?'MAX LEVEL':r.next?'LEVEL '+(p.level+1)+' / '+r.next+' ELO':'LEVEL -',24,294,2,2)
  const left=goal?.left??r.remaining
  if(left!=null){
    const value=left?left+' ELO LEFT':'GOAL REACHED'
    text(value,381,294,2,accent,236)
  }
  const fmt=(n,d=0)=>Number.isFinite(n)?n.toFixed(d):'-'
  const rows=[['K/D',fmt(p.kd,2)],['ADR',fmt(p.adr,2)],['WIN %',fmt(p.win)],['HS %',fmt(p.hs)],['MATCHES',p.matches],['WINS',p.wins]]
  rows.forEach(([label,v],i)=>{
    const x=26+(i%3)*202,y=326+Math.floor(i/3)*67
    text(label,x,y,2,4)
    text(v,x,y+21,4,i===2?6:2,172)
  })
  box(24,462,592,54,1)
  text('REPUTATION',36,481,2,4)
  const b=p.bans
  text(!b?'UNAVAILABLE':b.clear?'NO ACTIVE BANS':b.reason,188,b&&!b.clear?470:481,2,!b?4:b.clear?6:7,410)
  if(b&&!b.clear)text(b.end?'UNTIL '+localDate(Date.parse(b.end),p):'END NOT LISTED',188,492,2,2,410)
  text('LAST GAME',26,533,2,4)
  text(localDate(p.lastGame,p),26,560,2,2,254)
  if(!p.recent?.length)text('-',566,548,3,4)
  p.recent?.slice(0,5).forEach((v,i)=>{
    const x=292+i*66
    box(x,531,58,50,+v?6:7)
    text(+v?'W':'L',x+19,542,4,0)
  })
  return png(pixels,portrait)
}
// Fixed Huffman DEFLATE, with distance 3 for runs of identical RGB pixels.
// No colour quantisation or filtering of text and other UI elements.
function deflateRGB(raw){
  const out=new Uint8Array(raw.length*2+32)
  out.set([120,1])
  let at=2,bits=0,count=0
  function write(v,n){
    bits|=v<<count;count+=n
    while(count>=8){out[at++]=bits&255;bits>>>=8;count-=8}
  }
  function code(v,n){
    let reversed=0
    for(let i=0;i<n;i++){reversed=(reversed<<1)|(v&1);v>>>=1}
    write(reversed,n)
  }
  function symbol(n){
    if(n<144)code(n+48,8)
    else if(n<256)code(n+256,9)
    else if(n<280)code(n-256,7)
    else code(n-88,8)
  }
  const base=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258]
  write(3,3)
  for(let i=0;i<raw.length;){
    let len=0
    if(i>=3)while(len<258&&i+len<raw.length&&raw[i+len]===raw[i+len-3])len++
    if(len<3){symbol(raw[i++]);continue}
    let k=28
    while(base[k]>len)k--
    symbol(257+k)
    if(k>=8&&k<28)write(len-base[k],(k>>2)-1)
    code(2,5)
    i+=len
  }
  symbol(256)
  if(count)write(0,8-count)
  let a=1,b=0
  for(let i=0;i<raw.length;i++){
    a+=raw[i];if(a>=65521)a-=65521
    b+=a;if(b>=65521)b-=65521
  }
  out.set(word((b<<16)|a),at)
  return out.slice(0,at+4)
}
function rgbFrame(pixels,portrait,colors=palette,backgrounds=[],runs=[]){
  const H=pixels.length/(W+1)
  const raw=new Uint8Array((1+3*W)*H)
  for(let y=0;y<H;y++){
    let dst=y*(1+3*W)+1
    for(let x=0;x<W;x++){
      const idx=pixels[y*(W+1)+x+1]
      if(idx===255){const b=backgrounds.find(v=>x>=v.x&&x<v.x+v.width&&y>=v.y&&y<v.y+v.height);if(b){const u=Math.floor((x-b.x)*b.w/b.width),v=Math.floor((y-b.y)*b.h/b.height),k=(v*b.w+u)*3;raw[dst++]=b.rgb[k];raw[dst++]=b.rgb[k+1];raw[dst++]=b.rgb[k+2];continue}}
      const c=colors[idx]??colors[0]
      raw[dst++]=c>>16;raw[dst++]=c>>8;raw[dst++]=c
    }
  }
  const faces=Array.isArray(portrait)?portrait:portrait?[{rgb:portrait,left:50,top:88,size:128}]:[]
  for(const {rgb,left,top,size} of faces){
    const step=128/size
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      if((x+.5-size/2)**2+(y+.5-size/2)**2>size*size/4)continue
      const dst=(y+top)*(3*W+1)+1+3*(x+left),src=3*step*(y*128+x)
      for(let k=0;k<3;k++){
        const j=src+k
        raw[dst+k]=step===1?rgb[j]:(rgb[j]+rgb[j+3]+rgb[j+384]+rgb[j+387]+2)>>2
      }
    }
  }
  return interPaint(raw,W,H,runs,colors)
}

export function emblem(box,x,y,c){
 for(let j=0;j<7;j++)for(let i=0;i<7;i++)if((c===8?[8,8,127,62,28,54,34]:[8,28,42,119,42,28,8])[j]&(1<<i))box(x+i*3,y+j*3,3,3,c)
}
export function banner(nick,i){
 const paint=(text,box)=>{
   sprite(box,'logo',176,68,3)
   text('FACEIT',60,374,7,2)
   text('SQUAD',362,374,7,3)
   box(108,457,424,2,5)
   const label=nick||'CS2 / PLAYER HUB'
   const scale=Math.min(4,Math.floor(560/(6*label.length)))
   text(label,320-3*scale*label.length,496,scale,2)
 }
 paint.period='HOME'
 return card({i,nick},false,null,paint)
}
