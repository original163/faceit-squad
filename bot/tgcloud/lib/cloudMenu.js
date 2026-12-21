import {api,cache,kv,fetch} from 'sdk';
import {menu} from './menu.js';
import {lookup,recent} from './player.js';
import key from './key.js';
export default function cloudMenu(update){
 return menu(update,{api:(method,data)=>api[method](data),store:kv,
  load:n=>lookup(n,key,fetch,cache),games:n=>recent(n,key,fetch,cache)});
}
