import p0 from './cover-part-0.js'
import p1 from './cover-part-1.js'
import p2 from './cover-part-2.js'
import p3 from './cover-part-3.js'
import p4 from './cover-part-4.js'
import p5 from './cover-part-5.js'
import p6 from './cover-part-6.js'
import p7 from './cover-part-7.js'
import p8 from './cover-part-8.js'
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const encoded=[p0,p1,p2,p3,p4,p5,p6,p7,p8].join('')
export function originalCover(){
 const out=new Uint8Array(Math.floor(encoded.length*3/4)-(encoded.endsWith('==')?2:encoded.endsWith('=')?1:0))
 let bits=0,v=0,i=0
 for(const c of encoded){if(c==='=')break;v=(v<<6)|alphabet.indexOf(c);bits+=6;if(bits>=8)out[i++]=v>>(bits-=8)&255}
 return out
}
