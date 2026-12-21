import {cache,fetch} from 'sdk';
import key from '../lib/key.js';
import {lookup} from '../lib/player.js';
export default async function(input){
  return lookup(input?.nick,key,fetch,cache);
}
