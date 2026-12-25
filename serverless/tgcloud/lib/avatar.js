import {cache,fetch} from 'sdk'
import {decode} from './jpeg.js'
const allowed=url=>typeof url==='string' && url.length<=300 &&
  /^https:\/\/(distribution|assets)\.faceit-cdn\.net\/[a-zA-Z0-9._/-]+$/.test(url)&&!url.includes('..')
export async function avatar(p,tr){
  if(!allowed(p.avatar))return null
  const key='lab:portrait2:'+p.nick.toLowerCase()
  try{
    const hit=await cache.get(key)
    if(hit?.url===p.avatar && typeof hit.rgb==='string')return unpack(hit.rgb)
    const response=await fetch(p.avatar,{redirect:'error'})
    const header=k=>response.headers.get(k)||''
    if(!response.ok||!allowed(response.url)||!/^image\/jpeg(;|$)/i.test(header('content-type'))||
        Number(header('content-length'))>262144)return null
    const bytes=new Uint8Array(262144)
    let n=0
    for await(const part of response.body){
      if(n+part.length>bytes.length)return null
      bytes.set(part,n)
      n+=part.length
    }
    const pixels=resample(decode(bytes.subarray(0,n)))
    const cc=header('cache-control')
    const ttl=Math.min(600,Number(cc.match(/max-age=(\d+)/i)?.[1]??600)-Number(header('age')))
    if(ttl>0&&!/no-store|private|no-cache/i.test(cc)){
      try {await cache.set(key,{url:p.avatar,rgb:pack(pixels)},{ttl})}catch{}
    }
    return pixels
  }catch{tr?.error('avatar unavailable');return null}
}
// Pixel centres map into a centred square crop. Use area coverage for
// minification, linear interpolation on each axis for enlargement.
export function resample({width,height,data}){
  const side=Math.min(width,height),step=side/128
  function axis(length){
    return Array.from({length:128},(_,i)=>{
      const start=(length-side)/2+i*step
      if(step<=1){
        const c=Math.max(0,Math.min(length-1,start+step/2-.5))
        const j=Math.floor(c),f=c-j
        return [[j,1-f],[Math.min(j+1,length-1),f]]
      }
      const weights=[]
      for(let j=Math.floor(start);j<start+step;j++){
        weights.push([j,(Math.min(j+1,start+step)-Math.max(j,start))/step])
      }
      return weights
    })
  }
  const xs=axis(width),ys=axis(height),rgb=new Uint8Array(128*128*3)
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    let r=0,g=0,b=0
    for(const [j,wy] of ys[y])for(const [i,wx] of xs[x]){
      const weight=wx*wy,k=(j*width+i)*4
      r+=data[k]*weight; g+=data[k+1]*weight; b+=data[k+2]*weight
    }
    const p=(y*128+x)*3
    rgb[p]=Math.round(r);rgb[p+1]=Math.round(g);rgb[p+2]=Math.round(b)
  }
  return rgb
}
// Each visible RGB triplet takes four ASCII characters. Omit the corners
// outside the existing circular mask to stay below the 64 KiB cache limit.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function visible(i){return (i%128-63.5)**2+((i>>7)-63.5)**2<=4096}
function pack(rgb){
  let s=''
  for(let i=0;i<16384;i++)if(visible(i)){
    const k=3*i,n=(rgb[k]<<16)|(rgb[k+1]<<8)|rgb[k+2]
    s+=alphabet[n>>18]+alphabet[n>>12&63]+alphabet[n>>6&63]+alphabet[n&63]
  }
  return s
}
function unpack(s){
  const rgb=new Uint8Array(49152)
  let pos=0
  for(let i=0;i<16384;i++)if(visible(i)){
    let n=0
    for(let j=0;j<4;j++)n=(n<<6)|alphabet.indexOf(s[pos++])
    rgb[3*i]=n>>16;rgb[3*i+1]=n>>8;rgb[3*i+2]=n
  }
  return rgb
}
