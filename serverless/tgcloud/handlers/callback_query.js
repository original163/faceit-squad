import {originalEnabled,runOriginal} from '../lib/original/runtime.js'
export default async function(update){if(await originalEnabled())return runOriginal({callback_query:update})}
