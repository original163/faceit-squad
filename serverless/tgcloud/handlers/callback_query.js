import {originalEnabled,runOriginal} from '../lib/original/runtime.js'
import {enqueueGroup} from '../lib/original/group-queue.js'
export default async function(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||!await originalEnabled())return
 const update={callback_query:input}
 if(!await enqueueGroup(update))return runOriginal(update)
}
