import {decode} from '../jpeg.js'
import p0 from './hero-hi-part-0.js'
import p1 from './hero-hi-part-1.js'
import p2 from './hero-hi-part-2.js'
import p3 from './hero-hi-part-3.js'
import p4 from './hero-hi-part-4.js'
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const encoded=[p0,p1,p2,p3,p4].join('')
let saved
export function highQualityHero(){
 if(saved)return saved
 const bytes=new Uint8Array(Math.floor(encoded.length*3/4)-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0))
 let bits=0,v=0,i=0
 for(const c of encoded){if(c==='=')break;v=(v<<6)|alphabet.indexOf(c);bits+=6;if(bits>=8)bytes[i++]=v>>(bits-=8)&255}
 const img=decode(bytes),rgb=new Uint8Array(img.width*img.height*3)
 for(let i=0,j=0;i<rgb.length;i+=3,j+=4)for(let k=0;k<3;k++)rgb[i+k]=Math.round(img.data[j+k]*.70)
 saved={rgb,w:img.width,h:img.height}
 return saved
}
