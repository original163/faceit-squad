export const fallbackZone='Europe/Samara';
const clocks=new Map();
export function localTime(ms,zone=fallbackZone){
 if(!clocks.has(zone))clocks.set(zone,new Intl.DateTimeFormat('en-GB',{
  timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
 }));
 const {year,month,day,hour,minute}=Object.fromEntries(clocks.get(zone).formatToParts(ms).map(p=>[p.type,p.value]));
 return {date:Date.UTC(year,month-1,day),time:hour+':'+minute};
}
const regions=[
 ['Россия','Russia',`Europe/Kaliningrad Калининград
Europe/Moscow Москва
Europe/Samara Самара
Asia/Yekaterinburg Екатеринбург
Asia/Omsk Омск
Asia/Novosibirsk Новосибирск
Asia/Krasnoyarsk Красноярск
Asia/Irkutsk Иркутск
Asia/Yakutsk Якутск
Asia/Vladivostok Владивосток
Asia/Magadan Магадан
Asia/Kamchatka Камчатка`],
 ['Соседние страны','Nearby countries',`Europe/Minsk Минск
Europe/Kyiv Киев
Europe/Chisinau Кишинёв
Asia/Tbilisi Тбилиси
Asia/Yerevan Ереван
Asia/Baku Баку
Asia/Almaty Алматы
Asia/Tashkent Ташкент
Asia/Dushanbe Душанбе
Asia/Bishkek Бишкек
Asia/Ashgabat Ашхабад
Asia/Ulaanbaatar Улан-Батор`],
 ['Европа','Europe',`Europe/London Лондон
Europe/Lisbon Лиссабон
Europe/Berlin Берлин
Europe/Paris Париж
Europe/Warsaw Варшава
Europe/Stockholm Стокгольм
Europe/Belgrade Белград
Europe/Helsinki Хельсинки
Europe/Riga Рига
Europe/Tallinn Таллин
Europe/Vilnius Вильнюс
Europe/Istanbul Стамбул`],
 ['Азия и Океания','Asia & Oceania',`Asia/Dubai Дубай
Asia/Jerusalem Иерусалим
Asia/Karachi Карачи
Asia/Kolkata Калькутта
Asia/Bangkok Бангкок
Asia/Singapore Сингапур
Asia/Shanghai Шанхай
Asia/Tokyo Токио
Asia/Seoul Сеул
Australia/Perth Перт
Australia/Sydney Сидней
Pacific/Auckland Окленд`],
 ['Америка и Африка','Americas & Africa',`Pacific/Honolulu Гонолулу
America/Anchorage Анкоридж
America/Los_Angeles Лос-Анджелес
America/Denver Денвер
America/Chicago Чикаго
America/New_York Нью-Йорк
America/Mexico_City Мехико
America/Sao_Paulo Сан-Паулу
Africa/Casablanca Касабланка
Africa/Lagos Лагос
Africa/Johannesburg Йоханнесбург
Africa/Cairo Каир`]
].map(([ru,en,cities])=>({ru,en,cities:cities.split('\n').map(line=>{
 const [zone,ru]=line.split(' ');
 return {zone,ru,en:zone.split('/')[1].replaceAll('_',' '),code:zone.replace('/','-')};
})}));
const offsets=Array.from({length:27},(_,i)=>(i-12)*60).concat([-570,-210,210,270,330,345,390,525,570,630,765]).sort((a,b)=>a-b);
for(let start=0;start<offsets.length;start+=12){
 const cities=offsets.slice(start,start+12).map(n=>{
  const zone=(n<0?'-':'+')+String(Math.floor(Math.abs(n)/60)).padStart(2,'0')+':'+String(Math.abs(n)%60).padStart(2,'0');
  return {zone,ru:'UTC'+zone,en:'UTC'+zone,code:'utc'+n};
 });
 regions.push({ru:'UTC',en:'UTC',cities});
}
const cities=regions.flatMap(r=>r.cities);
export const byCode=code=>cities.find(c=>c.code===code)?.zone;
export const zoneName=(zone,lang)=>cities.find(c=>c.zone===zone)?.[lang]??zone;
export function picker(zone,lang,page,btn,group=false,now=Date.now()){
 const ru=lang==='ru',open=group?'weekzones':'zones',choose=group?'weekzone':'zone';
 const index=regions[page]?+page:Math.max(0,regions.findIndex(r=>r.cities.some(c=>c.zone===zone)));
 const region=regions[index];
 const heading='🌍  <b>'+(ru?'Часовой пояс':'Time zone')+'</b>\n\n'+(ru?'Выбрано  ·  ':'Selected  ·  ')+zoneName(zone,lang)+'   '+localTime(now,zone).time+'\n'+
  (index>=5?(ru?'Фиксированное смещение без перехода на летнее время.':'Fixed offset without daylight saving.'):
   (ru?'Выбери город, где сейчас такое же время, как у тебя.':'Pick a city that matches your local time.'));
 const tab=(i,label)=>btn(label,open+':'+i,i===index||i===5&&index>=5?'primary':undefined);
 const rows=[[tab(0,regions[0][lang]),tab(1,regions[1][lang])],[tab(2,regions[2][lang]),tab(3,regions[3][lang])],[tab(4,regions[4][lang]),tab(5,'UTC ±')]];
 for(let i=0;i<region.cities.length;i+=2)rows.push(region.cities.slice(i,i+2).map(c=>btn(
  (zone===c.zone?'✓ ':'')+c[lang]+'  '+localTime(now,c.zone).time,choose+':'+c.code,zone===c.zone?'success':undefined)));
 if(index>=5)rows.push(regions.slice(5).map((r,i)=>tab(5+i,r.cities[0].ru.slice(3)+' …')));
 rows.push([btn(ru?'‹  Назад':'‹  Back',group?'weekly':'settings')]);
 return {heading,rows};
}
