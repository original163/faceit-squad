// Opaque revision marker, not an authentication credential. Confirmation also checks
// the authenticated Telegram user, message id, saved state and expiry.
export async function nonce(store){
 if(store.nonce)return store.nonce();
 return Array.from({length:12},()=>Math.floor(Math.random()*16).toString(16)).join('');
}
