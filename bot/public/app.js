const $=q=>document.querySelector(q),tg=window.Telegram?.WebApp;
tg?.ready();tg?.expand();
const demo=[
 {nick:'orbit',level:9,elo:1942,matches:1260,wins:684,wr:54.3,adr:83.8,kd:1.24,hs:47,current:2,streak:11,recent:[1,1,0,1,0]},
 {nick:'kairo',level:10,elo:2136,matches:1782,wins:926,wr:52,adr:81.3,kd:1.17,hs:53,current:0,streak:9,recent:[0,1,1,1,1]},
 {nick:'nova',level:8,elo:1660,matches:894,wins:446,wr:49.9,adr:73,kd:1.03,hs:39,current:0,streak:6,recent:[0,0,1,0,1]}];
const metrics=[['wr','Винрейт','%'],['kd','Средний K/D',''],['adr','Урон за раунд',''],['hs','Хедшоты','%'],['matches','Матчи',''],['wins','Победы',''],['streak','Рекорд побед подряд',''],['current','Побед подряд сейчас','']];
const fmt=(n,key='',unit='')=>n==null?'—':n.toLocaleString('ru-RU',{minimumFractionDigits:key==='kd'?2:0,maximumFractionDigits:key==='kd'?2:1})+unit;
const safe=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const local=location.protocol==='file:', input=$('input'), form=$('form'),statusBox=$('#status');
const storageKey='duel:cs2:'+(tg?.initDataUnsafe?.user?.id||'local');
let vs=false,me=local?demo[0]:null,rival=local?demo[1]:null,version=0;
function card(p){
 return '<section><div class="name">'+safe(p.nick)+'</div><strong>'+fmt(p.elo)+'</strong> <small>ELO</small><div class="rank">Уровень '+fmt(p.level)+'</div></section>';
}
function results(p){
 return '<div class="results">'+(p.recent.map(v=>+v?'<em>W</em>':'<em class="loss">L</em>').join('')||'—')+'</div>';
}
function render(){
 $('#profile').className=vs?'':'active';$('#versus').className=vs?'active':'';
 input.placeholder=vs?'Ник соперника':me?'Сменить свой ник':'Твой ник FACEIT';
 const sample=demo.includes(me);
 $('#samples').innerHTML=sample?'<span>Демо</span>'+demo.filter(x=>x!==me).map(x=>'<button>'+x.nick+'</button>').join('')+(local?'':'<button>Выйти</button>'):!me?'<button>Открыть демо</button>':'';
 let html='';
 if(!me) html='<article><h2>Твоя статистика CS2</h2>Введи свой ник FACEIT. Он сохранится на этом устройстве для следующих сравнений.</article>';
 else if(!vs) html=card(me)+'<aside>Последние матчи'+results(me)+'</aside><div class="grid">'+metrics.map(([k,label,u])=>'<div><small>'+label+'</small><b>'+fmt(me[k],k,u)+'</b></div>').join('')+'</div><button id="compare">Сравнить с игроком　↗</button>';
 else if(!rival) html=card(me)+'<article>Введи ник соперника, чтобы сравнить его показатели с '+safe(me.nick)+'.</article>';
 else {
  const d=me.elo==null||rival.elo==null?null:me.elo-rival.elo;
  html='<div class="pair">'+card(me)+card(rival)+'</div><h3>'+(d===null?'Разница Elo неизвестна':d===0?'Равный рейтинг':'У тебя на '+fmt(Math.abs(d))+' Elo '+(d>0?'больше':'меньше'))+'</h3>';
  for(const [k,label,u] of metrics){
   const a=me[k],b=rival[k],valid=a!=null&&b!=null;
   html+='<div class="row"><b class="'+(valid&&a>b?'win':'')+'">'+fmt(a,k,u)+'</b><small>'+label+'</small><b class="'+(valid&&b>a?'win':'')+'">'+fmt(b,k,u)+'</b></div>';
  }
  html+='<div class="row">'+results(me)+'<small>Форма</small>'+results(rival)+'</div>';
 }
 $('main').innerHTML=html;
 if($('#compare')) $('#compare').onclick=()=>switchTab(true);
}
function switchTab(next){
 version++;input.value='';form.querySelector('button').disabled=false;
 vs=next&&!!me; statusBox.textContent=next&&!me?'Сначала укажи свой ник.':'';
 render();
}
$('#profile').onclick=()=>switchTab(false);
$('#versus').onclick=()=>switchTab(true);
$('#samples').onclick=e=>{
 if(e.target.tagName!=='BUTTON')return;
 const t=e.target.textContent;
 if(t==='Выйти'){me=rival=null;switchTab(false);}
 else if(!me){me=demo[0];rival=demo[1];switchTab(false);}
 else search(t);
};
async function getPlayer(nick){
 if(local||demo.includes(me))return demo.find(x=>x.nick===nick.toLowerCase())||{error:'В демо доступны только orbit, kairo и nova.'};
 if(tg?.Serverless?.call&&tg.initData)return new Promise((resolve,reject)=>tg.Serverless.call('player',{nick},(err,p)=>err?reject(err):resolve(p)));
 if(location.protocol==='https:')return {error:'Открой приложение внутри Telegram.'};
 return (await fetch('/player?nick='+encodeURIComponent(nick))).json();
}
async function search(nick){
 const id=++version;
 statusBox.textContent='Загружаем…';form.querySelector('button').disabled=true;
 try{
  const p=await getPlayer(nick);
  if(version!==id)return;
  if(p.error){statusBox.textContent=p.error;return;}
  if(vs){
    if(me.nick.toLowerCase()===p.nick.toLowerCase()){statusBox.textContent='Укажи другого игрока.';return;}
    rival=p;
  }else{
    me=p;
    if(rival?.nick===me.nick)rival=null;
    if(!demo.includes(p))try{localStorage.setItem(storageKey,p.nick)}catch{}
  }
  input.value='';statusBox.textContent='';render();
 }catch{if(version===id)statusBox.textContent='Ошибка подключения. Попробуй ещё раз.'}
 finally{if(version===id)form.querySelector('button').disabled=false;}
}
form.onsubmit=e=>{e.preventDefault();search(input.value.trim())};
render();
if(!local)try{const saved=localStorage.getItem(storageKey);if(saved)search(saved);else if(location.hostname==='127.0.0.1')search('original163')}catch{}
