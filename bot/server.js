import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {lookup} from './tgcloud/lib/player.js';
const files=new Map([['/','index.html'],['/style.css','style.css'],['/app.js','app.js']]);
createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:4173'||req.headers['sec-fetch-site']==='cross-site'){res.writeHead(403);return res.end();}
  const u=new URL('http://localhost'+req.url);
  if(u.pathname==='/player'){
    res.setHeader('Content-Type','application/json');
    return res.end(JSON.stringify(await lookup(u.searchParams.get('nick'),process.env.FACEIT_API_KEY,fetch)));
  }
  const f=files.get(u.pathname);
  if(!f){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',({'index.html':'text/html','style.css':'text/css','app.js':'text/javascript'})[f]+'; charset=utf-8');
  res.end(await readFile(new URL('./public/'+f,import.meta.url)));
}).listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'));
