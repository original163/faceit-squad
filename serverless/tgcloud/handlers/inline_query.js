import {originalEnabled} from '../lib/original/runtime.js'
import {originalInline} from '../lib/original/sharing.js'
export default async function(q){if(await originalEnabled())return originalInline(q)}
