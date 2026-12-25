import {kv,api} from 'sdk'
import {storage,prefix,locked} from './store.js'
import {publishWeekly} from './weekly.js'
import {source} from './data.js'
import {trace} from '../trace.js'
export async function weeklyPage(input={},enqueue){
 if((await api.getMe()).username?.toLowerCase()!=='faceitoriginalbot')throw Error('Original only')
 const page=await kv.list({prefix:prefix+'weekly:',cursor:input.cursor??undefined,limit:8})
 for(const key of page.keys){
  const chat=Number(key.slice((prefix+'weekly:').length))
  if(!Number.isSafeInteger(chat)||chat>=0)continue
  if(enqueue)await enqueue('originalWeeklyChat',{chat})
 }
 if(page.cursor&&enqueue)await enqueue('originalWeeklyPage',{cursor:page.cursor})
}
export async function weeklyChat(input={}){
 if((await api.getMe()).username?.toLowerCase()!=='faceitoriginalbot')throw Error('Original only')
 if(!Number.isSafeInteger(input.chat)||input.chat>=0)return
 const tr=trace('originalWeekly')
 await locked(input.chat,input.chat,()=>publishWeekly(input.chat,{store:storage,load:source(tr).load,api:(m,b)=>api[m](b)}))
}
