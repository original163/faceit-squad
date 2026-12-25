import {localTime} from './zones.js';
// FACEIT supplies Unix milliseconds in game stats and seconds in history.
export function finishedAt(value,now=Date.now()){
 if(!/^\d{10}(?:\d{3})?$/.test(String(value)))return null;
 const ms=String(value).length===10?Number(value)*1000:Number(value);
 return ms<=now?ms:null;
}

export function lastMatch(timestamp,lang='ru',now=Date.now(),zone){
 const ms=finishedAt(timestamp,now);
 if(!ms)return null;
 const {date,time}=localTime(ms,zone);
 const days=(localTime(now,zone).date-date)/86400000;
 const en=lang==='en';
 const title=en?'Last match':'Последняя игра';
 let value;
 if(days<2){
  const prefix=en?(days?'Yesterday at ':'Today at '):(days?'Вчера в ':'Сегодня в ');
  value=prefix+time;
 }else if(days<=7){
  value=days+(en?' days ago':days<5?' дня назад':' дней назад');
 }else value=en?'Over a week ago':'Более недели назад';
 return {title,value,line:title+' '+value.toLowerCase()};
}
