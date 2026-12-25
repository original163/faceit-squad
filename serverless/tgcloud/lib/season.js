// Product heuristics, not FACEIT ranks or percentiles.
const keys=['rounds','kills','sniper','entry','first','utility','flashes','success','blind','solo','soloWins','pair','pairWins']
export function complete(c){
 return keys.every(k=>Number.isSafeInteger(c[k])&&c[k]>=0)&&c.rounds>0&&c.sniper<=c.kills&&c.first<=c.entry&&c.success<=c.flashes&&c.soloWins<=c.solo&&c.pairWins<=c.pair
}
export function classify(c,games=[]){
 if(!complete(c)||c.rounds<500||!c.kills)return null
 const {rounds:r,kills:k,sniper:s,entry:e,first:f,utility:u,flashes:a,success:b,blind:d,solo:x,soloWins:y,pair:z,pairWins:w}=c
 const usage=[['Sniper',s/k/.20],['Entry',e/r/.23],['Support',(u/r/.7+a/r/.6+d/r/.5)/3]].sort((a,b)=>b[1]-a[1])
 const style=usage[0][1]>=1&&usage[0][1]-usage[1][1]>=.08?usage[0][0]:'Universal'
 const pct=(n,total)=>total?Math.round(n*100/total)+'%':'-'
 const evidence=['SNIPER '+pct(s,k),'ENTRY '+(e/r).toFixed(2)+'/R','FLASH '+(a/r).toFixed(2)+'/R','BLIND '+(d/r).toFixed(2)+'/R','UTILITY '+(u/r).toFixed(2)+'/R']
 const awards=[['Flash Master',a>=80?b/a/.60:0,'FLASH '+pct(b,a)],['First Blood',e>=60?f/e/.60:0,'ENTRY '+pct(f,e)],
 ['Clutch King',x+z>=25?(y+w)/(x+z)/.48:0,'CLUTCH '+pct(y+w,x+z)],
 ['Sharpshooter',k>=400&&Number.isFinite(c.hs)?c.hs/k/.60:0,'HS '+pct(c.hs,k)]]
 if(games.length===50&&games.slice(0,8).every(g=>g.win===1))awards.push(['On Fire',1.3,'8 WINS'])
 const top=awards.sort((a,b)=>b[1]-a[1])[0]
 return {style,title:top[1]>=1?top[0]:null,reason:top[1]>=1?top[2]:'NO TITLE',evidence}
}
export function evaluate(games,records,life,previous,now){
 const window=games.slice(0,50),rows=window.map(g=>records[g.id]).filter(v=>v&&complete(v))
 const base={count:rows.length,lifetime:true,rank:classify(life),last:previous}
 if(rows.length!==50||new Set(window.map(g=>g.id)).size!==50)return base
 const totals={}
 for(const k of [...keys,'hs'])if(rows.every(v=>Number.isFinite(v[k])))totals[k]=rows.reduce((n,v)=>n+v[k],0)
 const rank=classify(totals,window)
 if(!rank)return base
 const last=previous?.[0]
 const ready=!last||now-last.at>=30*86400000&&window.filter(g=>g.finishedAt>last.at).length>=20
 // Missing denominators cannot revoke an existing title.
 const missing=last?.title&&(!Number.isFinite(totals.hs)&&last.title==='Sharpshooter'||
 last.title==='Clutch King'&&totals.solo+totals.pair<25||last.title==='First Blood'&&totals.entry<60||last.title==='Flash Master'&&totals.flashes<80)
 const changed=!last||rank.style!==last.style||rank.title!==last.title
 const next=ready&&changed&&!missing?[{at:now,style:rank.style,title:rank.title,reason:rank.reason,match:window[0].id},...previous]:previous
 return {rank,count:50,lifetime:false,last:next}
}
export const dateLabel=(ms,now=Date.now())=>{
 if(!Number.isFinite(ms))return '-'
 const iso=new Date(ms).toISOString(),days=Math.floor(now/86400000)-Math.floor(ms/86400000)
 return (days===0?'TODAY':days===1?'YESTERDAY':iso.slice(0,10))+' '+iso.slice(11,16)+' UTC'
}
