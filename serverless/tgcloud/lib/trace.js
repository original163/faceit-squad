import {kv} from 'sdk'

// Only fixed labels and numeric metrics enter this module. Never serialize SDK errors.
export function status(e){
  const n=e?.code
  return Number.isInteger(n)&&n>=100&&n<=599?n:'failed'
}
export function trace(kind){
  const start=Date.now()
  const requestId=start.toString(36)+'-'+Math.random().toString(36).slice(2,12)
  const events=[]
  let stage='identity'
  let active=false
  function log(event,fields={}){
    const row={requestId,event,elapsedMs:Date.now()-start,...fields}
    events.push(row)
    console.log(JSON.stringify(row))
  }
  async function save(){
    if(!active)return
    try {await kv.set('diag:v1:'+requestId,events,{ttl:3600})}
    catch {console.log(JSON.stringify({requestId,event:'error',message:'diagnostics unavailable'}))}
  }
  function error(message,e){
    log('error',{stage,message,status:status(e)})
  }
  log('update.received',{kind})
  return {log,save,error,
    async begin(){active=true;await save()},
    stage(name){stage=name},
    async send(method,fn){
      stage=method
      log('telegram.send.start',{method})
      await save()
      const sent=Date.now()
      try {
        await fn()
        log('telegram.send.done',{method,status:'ok',durationMs:Date.now()-sent})
      }catch(e){
        log('telegram.send.done',{method,status:status(e),durationMs:Date.now()-sent})
        error('Telegram request failed',e)
        throw Error('delivery')
      }
    },
    async end(){log('update.done');await save()}
  }
}
