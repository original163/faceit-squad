import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {interLayout,interPaint} from '../../tgcloud/lib/original/inter.js';import {version} from '../../tgcloud/lib/original/version.js';
test('release version matches the card version',()=>assert.equal(version,JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).version));
test('Inter measures glyphs, renders Cyrillic, lowercase and antialiasing, and fits long nicknames',()=>{
 const W=640,H=100,raw=new Uint8Array((3*W+1)*H);const line=interLayout('Wm_Ёё.Русский 17.4',20,10,3,0,600,false,700),long=interLayout('Very_Long_32_character_Name_12345',20,40,4,0,275,true,700);
 assert.ok(long.width<=275&&long.width>250);assert.equal(line.glyphs.length,Array.from('Wm_Ёё.Русский 17.4').length);assert.notEqual(line.glyphs[0].advance,line.glyphs[1].advance);assert.notEqual(interLayout('A',0,0,4,0,100).glyphs[0],interLayout('a',0,0,4,0,100).glyphs[0]);assert.notEqual(interLayout('Ё',0,0,4,0,100).glyphs[0],interLayout('?',0,0,4,0,100).glyphs[0]);
 interPaint(raw,W,H,[line,long],[0xffffff]);assert.ok(raw.some(x=>x>0&&x<255));assert.ok(raw.some(x=>x===255));for(let y=40;y<100;y++)for(let x=295;x<W;x++)assert.equal(raw[y*(W*3+1)+1+x*3],0);
});

test('both LVL labels on comparison have high-contrast white text',async()=>{
 const {registerHooks}=await import('node:module');registerHooks({resolve(id,c,next){return id==='sdk'?{shortCircuit:true,url:new URL('../sdk.mjs',import.meta.url).href}:next(id,c)}});
 const {render}=await import('../../tgcloud/lib/original/visual.js');const {inflateSync}=await import('node:zlib');const p={nick:'Alpha',elo:1873,level:9,avgCount:20,avgKills:17.4,kd:1.2,adr:81,wr:52,hs:44,matches:213};const png=Buffer.from(await render({players:[p,{...p,nick:'Bravo',elo:1700,hs:50}]},'ru',{log(){},stage(){},error(){}}));const blocks=[];for(let i=8;i<png.length;){const n=png.readUInt32BE(i);if(png.toString('ascii',i+4,i+8)==='IDAT')blocks.push(png.subarray(i+8,i+8+n));i+=12+n}const data=inflateSync(Buffer.concat(blocks));
 for(const [from,to] of [[24,299],[341,616]]){let white=0,colored=0;for(let y=270;y<294;y++)for(let x=from;x<to;x++){const k=y*1921+1+x*3,c=data[k]*65536+data[k+1]*256+data[k+2];if(c===0xf6f7fa)white++;if([0xff6726,0x43cbff].includes(c))colored++}assert.ok(white>100);assert.equal(colored,0)}
 const at=(x,y)=>{const k=y*1921+1+x*3;return data[k]*65536+data[k+1]*256+data[k+2]};assert.equal(at(20,345),0xff6726);assert.equal(at(619,345),0x303a4b);assert.equal(at(619,320+5*62+20),0x43cbff);for(const [from,to] of [[26,236],[404,614]]){let white=0;for(let y=336;y<365;y++)for(let x=from;x<to;x++){const c=at(x,y);if(c===0xf6f7fa)white++;assert.ok(![0xff6726,0x43cbff].includes(c))}assert.ok(white>100)}
});
