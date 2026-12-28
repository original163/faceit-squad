import {kv,api} from 'sdk'
import {storage,prefix,locked} from '../lib/original/store.js'
import {releasePage} from '../lib/original/release-announcement.js'

// The release operator explicitly supplies version and mode; there is no cron.
export default async function(input={}){
 return releasePage(input,{kv,store:storage,prefix,lock:locked,api:(m,b)=>api[m](b)})
}
