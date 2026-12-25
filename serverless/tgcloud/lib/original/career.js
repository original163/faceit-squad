// Lifetime only. Never infer a rate from a missing counter or an empty denominator.
export function career(l){
 const count=k=>l[k]!=null&&String(l[k]).trim()&&Number.isFinite(+l[k])&&+l[k]>=0?+l[k]:null;
 const rounds=count('Total Rounds with extended stats');
 return {rounds,matches:count('Matches'),streak:count('Longest Win Streak'),
  entry:count('Total Entry Count'),first:count('Total Entry Wins'),sniper:count('Total Sniper Kills'),
  solo:count('Total 1v1 Count'),soloWins:count('Total 1v1 Wins'),pair:count('Total 1v2 Count'),pairWins:count('Total 1v2 Wins'),
  flashes:count('Total Flash Count'),success:count('Total Flash Successes'),blind:count('Total Enemies Flashed'),damage:count('Total Utility Damage')};
}
export function describe(c,lang){
 const tr=(ru,en)=>lang==='ru'?ru:en;
 const ratio=(n,d)=>n!=null&&d>0?n/d:null;
 const pct=v=>v==null?'—':(100*v).toFixed(1)+'%';
 const rate=ratio(c.entry,c.rounds),duels=ratio(c.first,c.entry),snipe=ratio(c.sniper,c.rounds);
 const solo=ratio(c.soloWins,c.solo),pair=ratio(c.pairWins,c.pair);
 const blind=ratio(c.blind,c.rounds),damage=ratio(c.damage,c.rounds);
 const support=ratio(c.success,c.flashes);
 const styles=[
  [tr('Снайпер','Sniper'),snipe/.15],
  [tr('Инициатор','Opener'),rate/.23],
  [tr('Поддержка','Support'),blind/.65],
  [tr('Клатчер','Closer'),c.solo>=40?solo/.60:0]
 ].sort((a,b)=>b[1]-a[1]);
 const ready=c.rounds>=500&&[rate,snipe,blind].every(Number.isFinite);
 const style=!ready?tr('Мало данных','Limited data'):styles[0][1]>=1?styles[0][0]:tr('Смешанный','Mixed');
 const badges=[
  [tr('Первая кровь','First blood'),tr('Победы в первых дуэлях','Opening duels won'),c.first,250],
  [tr('Хладнокровие','Composure'),tr('Победы 1v1','1v1 wins'),c.soloWins,50],
  [tr('Один против двух','Against the odds'),tr('Победы 1v2','1v2 wins'),c.pairWins,20],
  [tr('Снайпер','Sharpshooter'),tr('Снайперские убийства','Sniper kills'),c.sniper,500],
  [tr('Мастер флешек','Flash master'),tr('Успешные флешки','Successful flashes'),c.success,500],
  [tr('На волне','On fire'),tr('Победы подряд','Win streak'),c.streak,8],
  [tr('Ветеран','Veteran'),tr('Матчи','Matches'),c.matches,1000],
 ].map(([label,desc,n,goal])=>({label,desc,n,goal,earned:n!=null&&n>=goal}));
 const earned=badges.filter(b=>b.earned).sort((a,b)=>b.n/b.goal-a.n/a.goal);
 const main=earned[0]?.label??tr('Пока нет','None yet');
 const metrics=[
  [tr('Участие в первых дуэлях','Opening duels per round'),rate],
  [tr('Победы в первых дуэлях','Opening duels won'),duels,c.first,c.entry],
  [tr('Победы 1v1','1v1 wins'),solo,c.soloWins,c.solo],
  [tr('Победы 1v2','1v2 wins'),pair,c.pairWins,c.pair],
  [tr('Успешные флешки','Flash success'),support,c.success,c.flashes]
 ].map(([label,v,n,d])=>({label,v,text:pct(v),count:n!=null&&d>0?n+' / '+d:''}));
 const perRound=[[tr('Ослеплено','Blinded'),blind],[tr('Урон гранат','Utility dmg'),damage],[tr('Снайп. убийства','Sniper kills'),snipe]].map(([label,v])=>({label,text:v?.toFixed(2)??'—'}));
 return {style,main,metrics,perRound,badges,earned:earned.length};
}
