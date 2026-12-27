// Offline build tool. Source: official Google Fonts static Inter 400/700 TTF (OFL).
// Run from serverless: node scripts/generate-inter-atlas.mjs /path/to/fonts
// Requires npm ci in ../bot for the project's existing SVG rasterizer. No runtime dependency.
import {readFileSync,writeFileSync,readdirSync,unlinkSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const here=dirname(fileURLToPath(import.meta.url)),dest=resolve(here,'../tgcloud/lib/original');
const require=createRequire(process.argv[3]?resolve(process.argv[3],'package.json'):resolve(here,'../../bot/package.json'));
const {initWasm,Resvg}=require('@resvg/resvg-wasm');
await initWasm(readFileSync(resolve(dirname(require.resolve('@resvg/resvg-wasm')),'index_bg.wasm')));
const folder=resolve(process.argv[2]||'.');
const chars=[...new Set([...Array.from({length:95},(_,i)=>String.fromCharCode(i+32)),...Array.from({length:64},(_,i)=>String.fromCharCode(i+0x410)),...'Ёё·—–…←→↑↓×−✓±'])];
const em=48,cell=68,base=53,pad=8,columns=16;
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function table(buf){const t={};for(let i=0;i<buf.readUInt16BE(4);i++){const n=12+i*16;t[buf.toString('ascii',n,n+4)]=buf.readUInt32BE(n+8)}return t}
function advances(buf){const t=table(buf),units=buf.readUInt16BE(t.head+18),n=buf.readUInt16BE(t.hhea+34),start=t.cmap;let off;
 for(let i=0;i<buf.readUInt16BE(start+2);i++){const pos=start+4+i*8,x=start+buf.readUInt32BE(pos+4);if(buf.readUInt16BE(x)===4)off=x;}
 if(!off)throw Error('No BMP Unicode cmap');const count=buf.readUInt16BE(off+6)/2,ends=off+14,starts=ends+2*count+2,deltas=starts+2*count,ranges=deltas+2*count;
 return ch=>{const cp=ch.codePointAt(0);let gid=0;for(let i=0;i<count;i++){if(cp>buf.readUInt16BE(ends+2*i))continue;if(cp<buf.readUInt16BE(starts+2*i))break;const d=buf.readInt16BE(deltas+2*i),r=buf.readUInt16BE(ranges+2*i);if(!r)gid=(cp+d)&65535;else{gid=buf.readUInt16BE(ranges+2*i+r+2*(cp-buf.readUInt16BE(starts+2*i)));if(gid)gid=(gid+d)&65535}break}return gid?buf.readUInt16BE(t.hmtx+4*Math.min(n-1,gid))*em/units:0};}
function pack(a){const bytes=[];for(let i=0;i<a.length;){let j=i+1;while(j<a.length&&a[j]===a[i]&&j-i<16)j++;bytes.push(((j-i-1)<<4)|a[i]);i=j}return Buffer.from(bytes).toString('base64')}
const groups=[];for(const weight of [400,700]){
 const buf=readFileSync(resolve(folder,`Inter-${weight}.ttf`)),advance=advances(buf),width=columns*cell,height=Math.ceil(chars.length/columns)*cell;
 const body=chars.map((c,i)=>`<text x="${(i%columns)*cell+pad}" y="${Math.floor(i/columns)*cell+base}" font-family="Inter" font-size="${em}" font-weight="${weight}" fill="white">${esc(c)}</text>`).join('');
 const v=new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`,{font:{fontBuffers:[buf],defaultFontFamily:'Inter'}}).render();const px=v.pixels;let entries=[],size=0;
 for(const [i,c] of chars.entries()){
  let minX=cell,maxX=-1,minY=cell,maxY=-1;const x0=i%columns*cell,y0=Math.floor(i/columns)*cell;
  for(let y=0;y<cell;y++)for(let x=0;x<cell;x++)if(px[((y+y0)*width+x+x0)*4+3]>8){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
  let w=0,h=0,a=[];if(maxX>=0){w=maxX-minX+1;h=maxY-minY+1;for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)a.push(Math.round(px[((y+y0)*width+x+x0)*4+3]/17))}
  const adv=advance(c);if(!adv)continue;const row=[c,Math.round(adv*64)/64,w?minX-pad:0,h?minY-base:0,w,h,pack(a)];const len=JSON.stringify(row).length;if(size+len>21800&&entries.length){groups.push({weight,entries});entries=[];size=0}entries.push(row);size+=len;
 }if(entries.length)groups.push({weight,entries});
}
for(const f of readdirSync(dest))if(/^inter-atlas-\d+\.js$/.test(f))unlinkSync(resolve(dest,f));
for(const [i,g] of groups.entries())writeFileSync(resolve(dest,`inter-atlas-${i}.js`),`// Generated from Inter (SIL OFL 1.1); see serverless/licenses/inter-OFL.txt.\nexport default ${JSON.stringify(g)}\n`);
writeFileSync(resolve(dest,'inter-atlas.js'),groups.map((_,i)=>`import p${i} from './inter-atlas-${i}.js'`).join('\n')+'\nexport default ['+groups.map((_,i)=>`p${i}`).join(',')+']\n');
console.log(groups.length,'atlas modules',groups.reduce((n,g)=>n+g.entries.length,0),'glyphs');
