import {startPublisher} from './story-cloud.js';
let publisher;
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync,statSync,rmSync,chmodSync} from 'node:fs';
export const referral='https://t.me/FaceitOriginalBot?start=story';
const lifetime=600000, images=new Map();
let origin,bridge;
function current(){
 if(!bridge)return origin;
 try{
  if(Date.now()-statSync(bridge).mtimeMs>20000)return;
  const url=readFileSync(bridge,'utf8');
  if(/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(url))return url;
 }catch{}
}
function purge(){
 for(const [key,v] of images)if(v.expires<=Date.now())images.delete(key);
}
function trim(){
 let bytes=0;
 for(const [key,item] of [...images].reverse()){
  bytes+=item.bytes||0;
  if(bytes>48*1024*1024)images.delete(key);
 }
}
export function storyLink(png){
 if(publisher)return publisher.link(png);
 const base=current();
 if(!base)return;
 purge();
 const token=randomBytes(24).toString('hex');
 if(images.size>=300)images.delete(images.keys().next().value);
 images.set(token,{png,expires:Date.now()+lifetime,bytes:png.length||0});trim();
 return base+'/story/'+token;
}
function page(path){
 return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FACEIT Squad</title>
 <script src="https://telegram.org/js/telegram-web-app.js"></script>
 <style>*{box-sizing:border-box}body{margin:auto;max-width:480px;background:#090e17;color:white;font:15px system-ui;text-align:center;padding:16px}img{height:61vh;max-width:100%;object-fit:contain;border-radius:12px}button{display:block;width:100%;margin:12px auto;border:0;border-radius:12px;padding:15px;font:bold 17px system-ui;background:#ff7845;color:#100e0b}p,a{color:#c1cdde}</style>
 <img src="${path}.png" alt="Карточка для истории"><button>Открыть редактор истории</button>
 <p>Выбери аудиторию и подтверди публикацию в Telegram.</p><a href="${path}.png" download="faceit-story.png">Скачать PNG</a>
 <script>
 const app=window.Telegram?.WebApp, preview=document.querySelector('img');
 const message=document.querySelector('p');
 function share(){
  try{
   if(!app?.isVersionAtLeast('7.8')||!app.initData)throw Error();
   const options=app.initDataUnsafe?.user?.is_premium
    ?{widget_link:{url:'${referral}',name:'@FaceitOriginalBot'}}
    :{text:'@FaceitOriginalBot'};
   app.shareToStory(preview.src,options);
   if(!options.widget_link)message.textContent='В подпись добавлен @FaceitOriginalBot. Стикер со ссылкой доступен с Telegram Premium.';
  }catch{message.textContent='Открой карточку в мобильном Telegram или скачай PNG и добавь @FaceitOriginalBot в подпись.'}
 }
 document.querySelector('button').onclick=share;
 app?.ready();app?.expand();
 preview.onerror=()=>{message.textContent='Обнови карточку в боте и попробуй ещё раз.'};
 if(preview.complete&&preview.naturalWidth)share();else preview.onload=share;
 </script></html>`;
}
export function serveStories(base,port=4185,source){
 if(process.env.STORY_SIGNING_KEY&&!base&&!source){
  try{publisher=startPublisher(process.env.STORY_SIGNING_KEY);return publisher}
  catch{console.warn('Story signing unavailable, using PNG');return}
 }
 if(!base&&!source)return;
 const u=base&&new URL(base);
 if(u&&(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash))throw Error('Use an HTTPS origin for STORY_ORIGIN');
 const socket='/media/editor.sock';
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  const match=req.url.match(/^\/story\/([0-9a-f]{48})(\.png)?$/);
  const item=match&&images.get(match[1]);
  if(!['GET','HEAD'].includes(req.method)||!item||item.expires<=Date.now()){
   res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Ссылка недоступна. Обнови карточку в боте.');
  }
  if(match[2]){
   try{
    if(typeof item.png==='function'){
     const render=item.png;item.png=Promise.resolve().then(render);
     item.png.catch(()=>{item.png=render});
    }
    const png=await item.png;item.bytes=png.length;trim();
    res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.length});
    return res.end(png);
   }catch{res.writeHead(503);return res.end()}
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end(page(req.url));
 });
 server.on('listening',()=>{
  if(source){chmodSync(socket,0o660);bridge=source}
  else origin=u.origin;
 });
 server.on('error',()=>{origin=bridge=undefined;console.warn('Story editor unavailable, PNG only')});
 const timer=setInterval(purge,60000);timer.unref();
 server.on('close',()=>{clearInterval(timer);origin=bridge=undefined;images.clear()});
 if(source){rmSync(socket,{force:true});return server.listen(socket)}
 return server.listen(port,'127.0.0.1');
}
