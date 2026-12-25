import {originalEnabled} from '../lib/original/runtime.js'
import {weeklyChat} from '../lib/original/weekly-task.js'
export default async function(input){if(await originalEnabled())await weeklyChat(input)}
