import {originalEnabled,runOriginal} from '../lib/original/runtime.js'
import {executeGroup} from '../lib/original/group-queue.js'
export default async function(job){if(await originalEnabled())await executeGroup(job,runOriginal)}
