import {locale} from './tgcloud/lib/language.js';

// Older keyboards can outlive the pilot. Never issue an invite or change its state.
export async function retiredPartnerAction(update,api){
 const cb=update.callback_query;
 if(!cb?.data?.startsWith('partner:'))return false;
 await api('answerCallbackQuery',{callback_query_id:cb.id,
  text:locale(cb.from)==='ru'?'Интеграция завершена.':'This integration has ended.'}).catch(()=>{});
 return true;
}
