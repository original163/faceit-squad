import {cache,fetch} from 'sdk'
import {decode} from '../jpeg.js'
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const safe=url=>typeof url==='string'&&url.length<=300&&/^https:\/\/(distribution|assets)\.faceit-cdn\.net\/[a-zA-Z0-9._/-]+$/.test(url)&&!url.includes('..')
function pack(rgb){let s='';for(let i=0;i<rgb.length;i+=3){const n=(rgb[i]<<16)|(rgb[i+1]<<8)|rgb[i+2];s+=alphabet[n>>18]+alphabet[n>>12&63]+alphabet[n>>6&63]+alphabet[n&63]}return s}
function unpack(s,w,h){if(typeof s!=='string'||s.length!==w*h*4)return null;const rgb=new Uint8Array(w*h*3);for(let i=0,j=0;i<s.length;i+=4){const n=alphabet.indexOf(s[i])<<18|alphabet.indexOf(s[i+1])<<12|alphabet.indexOf(s[i+2])<<6|alphabet.indexOf(s[i+3]);rgb[j++]=n>>16;rgb[j++]=n>>8;rgb[j++]=n}return {rgb,w,h}}
async function read(id,url,w,h){const m=await cache.get(id);if(m?.url!==url||typeof m.stamp!=='string'||!Number.isInteger(m.chunks)||m.chunks<1||m.chunks>4)return null;const parts=await Promise.all(Array.from({length:m.chunks},(_,j)=>cache.get(id+':'+m.stamp+':'+j)));return parts.every(x=>typeof x==='string')?unpack(parts.join(''),w,h):null}
async function save(id,url,art,ttl){const packed=pack(art.rgb),stamp=Date.now().toString(36)+Math.random().toString(36).slice(2,8),parts=packed.match(/.{1,62000}/g)??[];await Promise.all(parts.map((part,j)=>cache.set(id+':'+stamp+':'+j,part,{ttl})));await cache.set(id,{url,stamp,chunks:parts.length},{ttl})}
function resample(img,W,H,thumb){const out=new Uint8Array(W*H*3),scale=Math.min(img.width/W,img.height/H),dx=(img.width-W*scale)/2,dy=(img.height-H*scale)/2;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const sy=Math.max(0,Math.min(img.height-1,dy+(y+.5)*scale-.5)),sx=Math.max(0,Math.min(img.width-1,dx+(x+.5)*scale-.5)),y0=Math.floor(sy),x0=Math.floor(sx),y1=Math.min(img.height-1,y0+1),x1=Math.min(img.width-1,x0+1),fy=sy-y0,fx=sx-x0,b=(y*W+x)*3,light=thumb?0.9:0.70-0.24*x/W;for(let k=0;k<3;k++){const a=img.data[(y0*img.width+x0)*4+k]*(1-fx)+img.data[(y0*img.width+x1)*4+k]*fx,c=img.data[(y1*img.width+x0)*4+k]*(1-fx)+img.data[(y1*img.width+x1)*4+k]*fx;out[b+k]=Math.round((a*(1-fy)+c*fy)*light)}}return {rgb:out,w:W,h:H}}
export async function mapArt(row,tr,variant='detail'){
 const urls=[...new Set([row?.image,row?.imageSmall].filter(safe))];if(!urls.length)return null;const primary=urls[0],thumb=variant==='thumb',W=thumb?160:352,H=96,name=String(row.map).toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,32),id='original:map-image:v2:'+(thumb?'thumb:':'detail:')+name;
 try{const hit=await read(id,primary,W,H);if(hit)return hit}catch{}
 for(const url of urls)try{
  const r=await fetch(url,{redirect:'error'});if(!r.ok||!safe(r.url)||!/^image\/jpeg(;|$)/i.test(r.headers.get('content-type')||'')||Number(r.headers.get('content-length'))>262144)continue;
  const bytes=new Uint8Array(262144);let n=0,overflow=false;for await(const part of r.body){if(n+part.length>bytes.length){overflow=true;break}bytes.set(part,n);n+=part.length}if(overflow)continue;
  const art=resample(decode(bytes.subarray(0,n),{map:true}),W,H,thumb),cc=r.headers.get('cache-control')||'',age=Number(r.headers.get('age')||0),ttl=Math.floor(Math.min(86400,Number(cc.match(/max-age=(\d+)/i)?.[1]??86400)-age));if(ttl>0&&!/no-store|private|no-cache/i.test(cc))try{await save(id,primary,art,ttl)}catch{}return art;
 }catch{tr?.error('map artwork unavailable')}
 // Older cached art remains usable when the CDN is down; still never invent an image.
 try{const old=await cache.get('original:map-image:'+name);if(urls.includes(old?.url)){const legacy=unpack(old.pixels,224,56);if(legacy){const rgba=new Uint8Array(224*56*4);for(let a=0,b=0;a<legacy.rgb.length;a+=3,b+=4){const light=.58-.36*(a/3%224)/224;rgba[b]=Math.min(255,legacy.rgb[a]/light);rgba[b+1]=Math.min(255,legacy.rgb[a+1]/light);rgba[b+2]=Math.min(255,legacy.rgb[a+2]/light);rgba[b+3]=255}return resample({width:224,height:56,data:rgba},W,H,thumb)}}}catch{}return null
}
