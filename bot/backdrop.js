export function backdrop(h,theme){
 const neon=theme==='neon',minimal=theme==='minimal';
 const a=neon?'#16f3df':minimal?'#8597ac':'#ff5500',b=neon?'#8f3bff':a;
 let svg=`<defs>
 <radialGradient id="warm" cx="4%" cy="6%" r="75%"><stop stop-color="${a}" stop-opacity="${minimal?.08:.32}"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient>
 <radialGradient id="edge" cx="100%" cy="92%" r="65%"><stop stop-color="${b}" stop-opacity="${neon?.33:.15}"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient>
 <pattern id="slash" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0V12" stroke="#fff" opacity=".055" stroke-width="2"/></pattern></defs>
 <rect width="900" height="${h}" fill="#101013"/><rect width="900" height="${h}" fill="url(#warm)"/><rect width="900" height="${h}" fill="url(#edge)"/>`;
 if(!minimal)svg+=`<path d="M0 0H330L0 525ZM900 ${h}H585L900 ${h-505}Z" fill="url(#slash)"/>
 <path d="M900 0H760L452 482L900 190Z" fill="#ffffff" opacity=".027"/>
 <path d="M900 ${h-390}L650 ${h}H670L900 ${h-354}Z" fill="${b}" opacity=".18"/>
 <path d="M0 0H305L295 12H0Z M315 0H350L340 12H305Z M360 0H380L370 12H350Z" fill="${a}"/>`;
 return svg;
}
