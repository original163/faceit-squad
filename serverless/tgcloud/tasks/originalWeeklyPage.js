import {tasks} from 'sdk'
import {originalEnabled} from '../lib/original/runtime.js'
import {weeklyPage} from '../lib/original/weekly-task.js'
export default async function(input){if(await originalEnabled())await weeklyPage(input,(name,data)=>tasks.enqueue(name,data))}
