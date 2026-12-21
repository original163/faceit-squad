// Synchronous file store. No network calls between reading and updating a roster.
export function eraseUser(id,store,metrics){
 if(!Number.isSafeInteger(id)||id<=0)throw Error('Invalid account');
 const changes=[];
 for(const k of store.keys()){
  if(/^(card|draft):/.test(k)&&k.endsWith(':'+id))changes.push([k,'']);
  if(!/^team:-\d+$/.test(k))continue;
  const roster=JSON.parse(store.get(k));
  if(!Object.hasOwn(roster,id))continue;
  const nick=roster[id].toLowerCase();
  const week=k.replace('team:','weekly:'),cfg=JSON.parse(store.get(week)||'{}');
  if(cfg.scores&&Object.hasOwn(cfg.scores,nick)){
   delete cfg.scores[nick];changes.push([week,JSON.stringify(cfg)]);
  }
  delete roster[id];
  changes.push([k,Object.keys(roster).length?JSON.stringify(roster):'']);
 }
 for(const prefix of ['player','prefs','goal','screen','protected','report-screen','report-detail'])changes.push([prefix+':'+id,'']);
 for(const [k,value] of changes)store.set(k,value);
 metrics.erase(id);
}
