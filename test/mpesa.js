// M-PESA automation test with simulated Safaricom callbacks. Start the server with:
//   MPESA_MOCK=1 MPESA_CONSUMER_KEY=k MPESA_CONSUMER_SECRET=s MPESA_PASSKEY=p MPESA_SHORTCODE=174379 MPESA_CALLBACK_SECRET=sek BASE_URL=http://localhost:3060
const assert = require('assert');
const BASE = process.env.BASE || 'http://localhost:3060', SEC = process.env.MPESA_CALLBACK_SECRET || 'sek';
function client() { const jar = {}; const fn = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'cvtosha', Cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') }, body: b ? JSON.stringify(b) : undefined }); (r.headers.getSetCookie() || []).forEach(c => { const [kv] = c.split(';'), i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }); let j = {}; try { j = await r.json(); } catch {} return { ...j, status: r.status }; }; return fn; }
const raw = (p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });   // Safaricom sends no CSRF header
const uid = () => Math.random().toString(36).slice(2, 10).toUpperCase();
const user = async () => { const u = client(); await u('POST', '/api/auth/register', { name: 'Test User', email: `m${Date.now()}${Math.random()}@t.com`, phone: '0700000000', password: 'password123' }); return u; };
(async () => {
  assert((await (await fetch(BASE + '/api/config')).json()).mpesa.stk === true, 'STK enabled in config');
  // wrong secret is invisible
  assert.equal((await raw('/api/mpesa/c2b/wrong/confirmation', { TransID: 'X1' })).status, 404);
  assert.equal((await raw('/api/mpesa/stk/wrong', {})).status, 404);
  // A) user pays manually, Safaricom confirmation arrives FIRST, then user enters code -> instantly PAID
  let u = await user(), code = 'QA' + uid();
  let r = await raw(`/api/mpesa/c2b/${SEC}/confirmation`, { TransID: code, TransAmount: '500.00', MSISDN: '2547****000', BusinessShortCode: '123456' }); assert.equal((await r.json()).ResultCode, 0);
  r = await u('POST', '/api/payments', { transactionCode: code, plan: 'starter' }); assert.equal(r.status, 200); assert.equal(r.status === 200 && (r.message || '').includes('automatically'), true, 'auto message');
  assert.equal((await u('GET', '/api/billing')).credits, 3, 'A credits');
  // B) user enters code FIRST, confirmation arrives later -> PAID, user told live
  u = await user(); code = 'QB' + uid();
  assert.equal((await u('POST', '/api/payments', { transactionCode: code, plan: 'starter' })).status, 200); assert.equal((await u('GET', '/api/billing')).credits, 0, 'still pending');
  await raw(`/api/mpesa/c2b/${SEC}/confirmation`, { TransID: code, TransAmount: 500 }); await raw(`/api/mpesa/c2b/${SEC}/confirmation`, { TransID: code, TransAmount: 500 });  // replay is harmless
  assert.equal((await u('GET', '/api/billing')).credits, 3, 'B credits once only');
  // C) wrong amount is NOT auto-approved
  u = await user(); code = 'QC' + uid();
  await raw(`/api/mpesa/c2b/${SEC}/confirmation`, { TransID: code, TransAmount: 50 });
  await u('POST', '/api/payments', { transactionCode: code, plan: 'starter' }); r = await u('GET', '/api/billing'); assert.equal(r.credits, 0); assert.equal(r.pending, 1, 'mismatch stays pending for admin');
  // D) STK push: prompt sent, success callback activates plan; replay is idempotent
  u = await user(); r = await u('POST', '/api/payments/stk', { phone: '0712345678', plan: 'starter' }); assert.equal(r.status, 200, r.error);
  assert.equal((await u('POST', '/api/payments/stk', { phone: '12345', plan: 'starter' })).status, 400, 'bad phone');
  assert.equal((await u('GET', '/api/billing')).pending, 1);
  const { Pool } = require('pg'), db = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false });
  const checkout = async email => (await db.query("select p.checkout_request_id id, p.amount from payments p join users u on u.id=p.user_id where u.email=$1 order by p.id desc limit 1", [email])).rows[0];
  const emailOf = async uc => (await uc('GET', '/api/auth/me')).user.email;
  let co = await checkout(await emailOf(u)); assert(co.id.startsWith('ws_CO_MOCK'), 'checkout id stored');
  const cb = (id, code, amt, receipt) => ({ Body: { stkCallback: { MerchantRequestID: 'm', CheckoutRequestID: id, ResultCode: code, ResultDesc: code ? 'Request cancelled by user' : 'The service request is processed successfully.', ...(code ? {} : { CallbackMetadata: { Item: [{ Name: 'Amount', Value: amt }, { Name: 'MpesaReceiptNumber', Value: receipt }, { Name: 'PhoneNumber', Value: 254712345678 }] } }) } } });
  const rcpt = 'QD' + uid();
  assert.equal((await (await raw(`/api/mpesa/stk/${SEC}`, cb(co.id, 0, 500, rcpt))).json()).ResultCode, 0);
  await raw(`/api/mpesa/stk/${SEC}`, cb(co.id, 0, 500, rcpt));  // replay
  r = await u('GET', '/api/billing'); assert.equal(r.credits, 3, 'D credits exactly once'); assert.equal(r.pending, 0);
  assert.equal((await db.query('select transaction_code, status, auto_verified from payments where checkout_request_id=$1', [co.id])).rows[0].transaction_code, rcpt, 'receipt stored');
  // E) cancelled prompt -> REJECTED, nothing granted, user can try again
  u = await user(); await u('POST', '/api/payments/stk', { phone: '254712345678', plan: 'lifetime' }); co = await checkout(await emailOf(u));
  assert.equal(+co.amount, 6000); await raw(`/api/mpesa/stk/${SEC}`, cb(co.id, 1032)); r = await u('GET', '/api/billing'); assert.equal(r.credits, 0); assert.equal(r.lifetime, false); assert.equal(r.pending, 0);
  assert.equal((await u('POST', '/api/payments/stk', { phone: '254712345678', plan: 'lifetime' })).status, 200, 'retry allowed');
  // F) lifetime via STK
  co = await checkout(await emailOf(u)); await raw(`/api/mpesa/stk/${SEC}`, cb(co.id, 0, 6000, 'QF' + uid())); assert.equal((await u('GET', '/api/billing')).lifetime, true, 'gold via STK');
  // G) STK with wrong paid amount is not auto-approved
  u = await user(); await u('POST', '/api/payments/stk', { phone: '254712345678', plan: 'starter' }); co = await checkout(await emailOf(u)); await raw(`/api/mpesa/stk/${SEC}`, cb(co.id, 0, 10, 'QG' + uid()));
  r = await u('GET', '/api/billing'); assert.equal(r.credits, 0); assert.equal(r.pending, 1);
  await db.end(); console.log('MPESA AUTOMATION OK');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
