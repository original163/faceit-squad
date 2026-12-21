import {imageSize} from 'image-size';
import {readFileSync} from 'node:fs';

const CDN=new Set(['distribution.faceit-cdn.net','assets.faceit-cdn.net']);
const limit=2*1024*1024;
const memory=new Map();
export async function avatar(url,request=fetch,ttl=600000){
 if(!url)return null;
 try{
  const u=new URL(url);
  if(u.protocol!=='https:'||u.port||u.username||u.password||!CDN.has(u.hostname))return null;
  const hit=memory.get(url);
  if(hit&&hit.until>Date.now())return hit.image;
  const r=await request(u,{redirect:'error',signal:AbortSignal.timeout(2600)});
  if(!r.ok||Number(r.headers.get('content-length'))>limit||!/^image\/(jpeg|png)(;|$)/i.test(r.headers.get('content-type')||'')){
   await r.body?.cancel();return null;
  }
  let size=0;
  const chunks=[];
  for await(const part of r.body){
   size+=part.byteLength;
   if(size>limit)return null;
   chunks.push(part);
  }
  const bytes=Buffer.concat(chunks);
  const {type,width,height}=imageSize(bytes);
  if(!['jpg','png'].includes(type)||!width||!height||width>2500||height>2500||width*height>4000000)return null;
  const image={src:'data:image/'+(type==='jpg'?'jpeg':'png')+';base64,'+bytes.toString('base64'),width,height};
  if(memory.size>=36)memory.delete(memory.keys().next().value);
  const control=r.headers.get('cache-control')||'';
  const max=control.match(/(?:^|,)\s*max-age\s*=\s*"?(\d+)/i);
  if(/no-cache|no-store|private/i.test(control))ttl=0;
  else if(max)ttl=Math.min(ttl,1000*(Number(max[1])-Number(r.headers.get('age')||0)));
  else if(r.headers.has('expires'))ttl=Math.min(ttl,Date.parse(r.headers.get('expires'))-Date.now());
  if(ttl>0)memory.set(url,{image,until:Date.now()+ttl});
  return image;
 }catch{return null}
}
export function flag(code,x,y,w=48){
 if(!/^[a-z]{2}$/.test(code))return '';
 try{
  const data=readFileSync(new URL('./node_modules/flag-icons/flags/4x3/'+code+'.svg',import.meta.url));
  return `<image x="${x}" y="${y}" width="${w}" height="${w*.75}" xlink:href="data:image/svg+xml;base64,${data.toString('base64')}"/>`;
 }catch{return ''}
}
// FACEIT CS2 · https://support.faceit.com/hc/en-us/articles/10525200579740
const brackets=[null,100,501,751,901,1051,1201,1351,1531,1751,2001];
const colors=['#c0cddd','#dfe7f3','#99edb8','#56eca6','#e1ef63','#ffe25b','#ffc64c','#ff9f3c','#ff7138','#ff5840','#ff3658'];
export function rank({level,elo}){
 const accent=colors[level]||colors[0];
 if(!Number.isInteger(level)||level<1||level>10||!Number.isFinite(elo))return {accent};
 if(level===10)return {accent,max:true,fraction:1};
 const low=brackets[level],next=brackets[level+1];
 if(elo<low||elo>=next)return {accent};
 return {accent,next,remaining:next-elo,fraction:(elo-low)/(next-low)};
}
