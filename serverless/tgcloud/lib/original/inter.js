// Antialiased Inter glyph atlas, generated offline. No font download, canvas or WASM at runtime.
import parts from './inter-atlas.js'
const em=48,alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const maps={400:new Map(),700:new Map()}
for(const part of parts)for(const row of part.entries){const [ch,advance,x,y,w,h,encoded]=row;maps[part.weight].set(ch,{advance,x,y,w,h,encoded})}
function mask(g){
 if(g.mask)return g.mask
 const out=new Uint8Array(g.w*g.h);let p=0,v=0,bits=0
 for(const c of g.encoded){if(c==='=')break;v=(v<<6)|alphabet.indexOf(c);bits+=6;if(bits>=8){const byte=(v>>(bits-=8))&255;out.fill((byte&15)*17,p,p+(byte>>4)+1);p+=(byte>>4)+1}}
 if(p!==out.length)throw Error('Inter mask length mismatch')
 return g.mask=out
}
export function interLayout(value,x,y,size,color,width,center=false,weight=400){
 const table=maps[weight]??maps[400],chars=Array.from(String(value??'—')).slice(0,256)
 const glyphs=chars.map(ch=>table.get(ch==='\u00a0'?' ':ch)??table.get('?'))
 let advance=0,min=0,max=0
 for(const g of glyphs){min=Math.min(min,advance+g.x);max=Math.max(max,advance+g.x+g.w);advance+=g.advance}
 max=Math.max(max,advance);const span=max-min;
 const clipWidth=Math.max(0,width),scale=Math.min(size*9.5/em,span?clipWidth/span:1)
 const w=span*scale,left=x+(center?(clipWidth-w)/2:0)
 return {glyphs,scale,width:w,origin:left-min*scale,baseline:y+size*7,clipLeft:x,clipRight:x+clipWidth,color}
}
function sample(a,w,h,x,y){
 const x0=Math.floor(x),y0=Math.floor(y),dx=x-x0,dy=y-y0
 const read=(i,j)=>i>=0&&j>=0&&i<w&&j<h?a[j*w+i]:0
 return (read(x0,y0)*(1-dx)+read(x0+1,y0)*dx)*(1-dy)+(read(x0,y0+1)*(1-dx)+read(x0+1,y0+1)*dx)*dy
}
export function interPaint(raw,W,H,runs,colors){
 const stride=3*W+1
 for(const r of runs){const {scale,baseline}=r,clr=colors[r.color]??colors[2];if(!(scale>0))continue;let start=r.origin
  for(const g of r.glyphs){const a=mask(g),gx=start+g.x*scale,gy=baseline+g.y*scale
   const x0=Math.max(0,Math.ceil(r.clipLeft),Math.floor(gx)),x1=Math.min(W,Math.floor(r.clipRight),Math.ceil(gx+g.w*scale))
   const y0=Math.max(0,Math.floor(gy)),y1=Math.min(H,Math.ceil(gy+g.h*scale))
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const alpha=sample(a,g.w,g.h,(x+.5-gx)/scale-.5,(y+.5-gy)/scale-.5)/255;if(alpha<=0)continue;const k=y*stride+1+x*3;raw[k]=Math.round(raw[k]*(1-alpha)+(clr>>16&255)*alpha);raw[k+1]=Math.round(raw[k+1]*(1-alpha)+(clr>>8&255)*alpha);raw[k+2]=Math.round(raw[k+2]*(1-alpha)+(clr&255)*alpha)}
   start+=g.advance*scale
  }
 }
 return raw
}
