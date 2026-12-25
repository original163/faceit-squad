import {api} from 'sdk'
import {originalEnabled} from '../lib/original/runtime.js'
import {storage} from '../lib/original/store.js'
import {alertCheck} from '../lib/original/analytics.js'
export default async function(){if(await originalEnabled()&&(await api.getMe()).username?.toLowerCase()==='faceitoriginalbot')await alertCheck(storage)}
