// Safaricom Daraja client: STK Push (Lipa na M-PESA Online), STK Query, C2B URL registration.
// Sandbox by default. Set MPESA_ENV=production only after Safaricom approves your Go Live.
const E = process.env;
const prod = () => E.MPESA_ENV === 'production';
const mock = () => E.MPESA_MOCK === '1' && E.NODE_ENV !== 'production';
const base = () => prod() ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
// Daraja/STK is retired in favour of Paystack. Set ENABLE_DARAJA=1 only if you still need STK Push.
const configured = () => E.ENABLE_DARAJA === '1' && !!(E.MPESA_CONSUMER_KEY && E.MPESA_CONSUMER_SECRET && E.MPESA_PASSKEY && E.MPESA_SHORTCODE && E.BASE_URL && E.MPESA_CALLBACK_SECRET);
const urls = () => ({ stk: `${E.BASE_URL}/api/mpesa/stk/${E.MPESA_CALLBACK_SECRET}`, c2bConfirmation: `${E.BASE_URL}/api/mpesa/c2b/${E.MPESA_CALLBACK_SECRET}/confirmation`, c2bValidation: `${E.BASE_URL}/api/mpesa/c2b/${E.MPESA_CALLBACK_SECRET}/validation` });
let tok = null, tokAt = 0;
async function call(path, body, auth) {
  const r = await fetch(base() + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: auth }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  let j = {}; try { j = await r.json(); } catch {} return { ok: r.ok, status: r.status, data: j };
}
async function token() {
  if (tok && Date.now() - tokAt < 50 * 60 * 1000) return tok;
  const r = await call('/oauth/v1/generate?grant_type=client_credentials', null, 'Basic ' + Buffer.from(`${E.MPESA_CONSUMER_KEY}:${E.MPESA_CONSUMER_SECRET}`).toString('base64'));
  if (!r.ok || !r.data.access_token) throw new Error('Could not authenticate with Safaricom Daraja (check consumer key and secret).');
  tok = r.data.access_token; tokAt = Date.now(); return tok;
}
const stamp = () => new Date(Date.now() + 3 * 3600e3).toISOString().replace(/\D/g, '').slice(0, 14); // East Africa Time
const password = ts => Buffer.from(`${E.MPESA_SHORTCODE}${E.MPESA_PASSKEY}${ts}`).toString('base64');
async function stkPush({ amount, phone, ref, desc }) {
  if (mock()) return { checkoutId: 'ws_CO_MOCK_' + Math.random().toString(36).slice(2, 12), message: 'mock' };
  const ts = stamp();
  const r = await call('/mpesa/stkpush/v1/processrequest', {
    BusinessShortCode: E.MPESA_SHORTCODE, Password: password(ts), Timestamp: ts, TransactionType: E.MPESA_TXN_TYPE || 'CustomerBuyGoodsOnline',
    Amount: Math.round(amount), PartyA: phone, PartyB: E.MPESA_PARTYB || E.TILL_NUMBER || E.MPESA_SHORTCODE, PhoneNumber: phone,
    CallBackURL: urls().stk, AccountReference: String(ref).slice(0, 12), TransactionDesc: String(desc).slice(0, 13)
  }, 'Bearer ' + await token());
  if (!r.ok || String(r.data.ResponseCode) !== '0') throw new Error(r.data.errorMessage || r.data.CustomerMessage || 'Safaricom could not send the payment prompt.');
  return { checkoutId: r.data.CheckoutRequestID, message: r.data.CustomerMessage };
}
// Returns { resultCode, desc } when final, or null while still processing / unknown
async function stkQuery(checkoutId) {
  if (mock()) return null;
  const ts = stamp();
  const r = await call('/mpesa/stkpushquery/v1/query', { BusinessShortCode: E.MPESA_SHORTCODE, Password: password(ts), Timestamp: ts, CheckoutRequestID: checkoutId }, 'Bearer ' + await token());
  if (r.data && r.data.ResultCode !== undefined) return { resultCode: +r.data.ResultCode, desc: r.data.ResultDesc };
  return null;
}
async function registerC2B() {
  const u = urls();
  const r = await call('/mpesa/c2b/v2/registerurl', { ShortCode: E.MPESA_PARTYB || E.TILL_NUMBER || E.MPESA_SHORTCODE, ResponseType: 'Completed', ConfirmationURL: u.c2bConfirmation, ValidationURL: u.c2bValidation }, 'Bearer ' + await token());
  return r.data;
}
module.exports = { configured, urls, stkPush, stkQuery, registerC2B, prod, mock };
