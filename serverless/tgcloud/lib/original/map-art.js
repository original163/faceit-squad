import {cache,fetch} from 'sdk'
import {decode} from '../jpeg.js'
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const safe=url=>typeof url==='string'&&url.length<=300&&/^https:\/\/(distribution|assets)\.faceit-cdn\.net\/[a-zA-Z0-9._/-]+$/.test(url)&&!url.includes('..')
const W=224,H=56
function pack(rgb){let s='';for(let i=0;i<rgb.length;i+=3){const n=(rgb[i]<<16)|(rgb[i+1]<<8)|rgb[i+2];s+=alphabet[n>>18]+alphabet[n>>12&63]+alphabet[n>>6&63]+alphabet[n&63]}return s}
function unpack(s){if(typeof s!=='string'||s.length!==W*H*4)return null;const rgb=new Uint8Array(W*H*3);for(let i=0,j=0;i<s.length;i+=4){const n=alphabet.indexOf(s[i])<<18|alphabet.indexOf(s[i+1])<<12|alphabet.indexOf(s[i+2])<<6|alphabet.indexOf(s[i+3]);rgb[j++]=n>>16;rgb[j++]=n>>8;rgb[j++]=n}return {rgb,w:W,h:H}}
export async function mapArt(row,tr){
 const url=row?.image;if(!safe(url))return null
 const id='original:map-image:'+String(row.map).toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,32)
 try{
  const hit=await cache.get(id);if(hit?.url===url){const image=unpack(hit.pixels);if(image)return image}
  const r=await fetch(url,{redirect:'error'})
  if(!r.ok||!safe(r.url)||!/^image\/jpeg(;|$)/i.test(r.headers.get('content-type')||'')||Number(r.headers.get('content-length'))>262144)return null
  const bytes=new Uint8Array(262144);let n=0
  for await(const part of r.body){if(n+part.length>bytes.length)return null;bytes.set(part,n);n+=part.length}
  const img=decode(bytes.subarray(0,n)),out=new Uint8Array(W*H*3)
  const scale=Math.min(img.width/W,img.height/H),dx=(img.width-W*scale)/2,dy=(img.height-H*scale)/2
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const sy=Math.min(img.height-1,Math.floor(dy+(y+.5)*scale)),sx=Math.min(img.width-1,Math.floor(dx+(x+.5)*scale));const a=(sy*img.width+sx)*4,b=(y*W+x)*3;for(let k=0;k<3;k++)out[b+k]=Math.round(img.data[a+k]*(.58-.36*x/W))}
  const cc=r.headers.get('cache-control')||'',age=Number(r.headers.get('age')||0),ttl=Math.min(86400,Number(cc.match(/max-age=(\d+)/i)?.[1]??86400)-age)
  if(ttl>0&&!/no-store|private|no-cache/i.test(cc))try{await cache.set(id,{url,pixels:pack(out)},{ttl})}catch{}
  return {rgb:out,w:W,h:H}
 }catch{tr?.error('map artwork unavailable');return null}
}
