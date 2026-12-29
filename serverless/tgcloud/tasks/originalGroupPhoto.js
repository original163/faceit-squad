import {api} from 'sdk'
import {originalEnabled} from '../lib/original/runtime.js'
import {upgradePhoto} from '../lib/original/group-photo.js'

export default async function(input){
 if(!await originalEnabled())return
 if((await api.getMe()).username?.toLowerCase()!=='faceitoriginalbot')throw Error('Original only')
 await upgradePhoto(input)
}
