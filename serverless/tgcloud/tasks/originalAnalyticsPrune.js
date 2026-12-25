import {api} from 'sdk'
import {originalEnabled} from '../lib/original/runtime.js'
import {pruneAnalytics} from '../lib/original/analytics.js'
export default async function(){if(await originalEnabled()&&(await api.getMe()).username?.toLowerCase()==='faceitoriginalbot')await pruneAnalytics()}
