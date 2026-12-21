import {api,cache,fetch} from 'sdk';
import {answer} from '../lib/inline.js';
import {lookup} from '../lib/player.js';
import key from '../lib/key.js';
export default async function(query){
 await api.answerInlineQuery(await answer(query,n=>lookup(n,key,fetch,cache)));
}
