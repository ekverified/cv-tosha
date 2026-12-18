// Paystack helpers: initialize, verify, webhook signature.
// Amounts are always sent in the smallest currency unit (KES cents = amount * 100).
const crypto = require('crypto');

const SECRET = () => process.env.PAYSTACK_SECRET_KEY || '';
const PUBLIC = () => process.env.PAYSTACK_PUBLIC_KEY || '';
const BASE = () => (process.env.BASE_URL || '').replace(/\/$/, '');

function configured() {
  return !!(SECRET() && PUBLIC());
}

async function call(path, body, method = 'GET') {
  const opts = {
    method,
    headers: {
      Authorization: `Bearer ${SECRET()}`,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache'
    }
  };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(`https://api.paystack.co${path}`, opts);
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok && data.status === true, status: r.status, data };
}

/**
 * Initialize a one-time charge.
 * @returns {{ reference, authorization_url, access_code }}
 */
async function initialize({ email, amount, reference, plan, userId, callbackUrl, currency }) {
  if (!configured()) throw new Error('Paystack is not configured (PAYSTACK_SECRET_KEY / PAYSTACK_PUBLIC_KEY).');
  const cur = String(currency || process.env.PAYSTACK_CURRENCY || 'KES').toUpperCase();
  const amountKobo = Math.round(Number(amount) * 100); // minor units (cents / kobo)
  // USD minimum is often higher in practice; keep a soft floor of 1 major unit
  if (!Number.isFinite(amountKobo) || amountKobo < 100) throw new Error('Invalid amount for Paystack.');
  const r = await call('/transaction/initialize', {
    email: String(email).toLowerCase().trim(),
    amount: amountKobo,
    currency: cur,
    reference: String(reference).slice(0, 100),
    callback_url: callbackUrl || `${BASE()}/api/payments/paystack/callback`,
    metadata: {
      user_id: userId,
      plan,
      custom_fields: [
        { display_name: 'Plan', variable_name: 'plan', value: plan },
        { display_name: 'User ID', variable_name: 'user_id', value: String(userId) }
      ]
    }
  }, 'POST');
  if (!r.ok || !r.data.data) {
    const msg = (r.data && (r.data.message || r.data.data)) || 'Paystack could not start the payment.';
    throw new Error(typeof msg === 'string' ? msg : 'Paystack could not start the payment.');
  }
  return {
    reference: r.data.data.reference,
    authorization_url: r.data.data.authorization_url,
    access_code: r.data.data.access_code
  };
}

async function verify(reference) {
  if (!configured()) throw new Error('Paystack is not configured.');
  const r = await call(`/transaction/verify/${encodeURIComponent(reference)}`);
  if (!r.ok || !r.data.data) return { ok: false, status: 'failed', data: r.data };
  const d = r.data.data;
  return {
    ok: d.status === 'success',
    status: d.status,
    amount: d.amount / 100, // back to major units
    currency: d.currency,
    reference: d.reference,
    paidAt: d.paid_at,
    channel: d.channel,
    customer: d.customer,
    metadata: d.metadata || {},
    raw: d
  };
}

/** Verify x-paystack-signature against the raw request body (Buffer or string). */
function verifySignature(rawBody, signatureHeader) {
  if (!SECRET() || !signatureHeader) return false;
  const hash = crypto.createHmac('sha512', SECRET()).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(hash, 'utf8'), Buffer.from(String(signatureHeader), 'utf8'));
  } catch {
    return false;
  }
}

module.exports = { configured, initialize, verify, verifySignature, PUBLIC, SECRET };
