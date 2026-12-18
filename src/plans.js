// Pricing rules (all amounts come from admin settings, never from the browser):
//  single  : single_price (default KES 1500) → 1 Premium CV credit
//  pack3   : pack3_price  (default KES 2500) → 3 Premium CV credits (usable at once or over time)
//  monthly : monthly_price (default KES 7500) → unlimited Premium for 30 days
//  yearly  : yearly_price  (default KES 30000) → unlimited Premium for 365 days
// Legacy: starter / lifetime still honoured if already paid.

async function billing(db, uid) {
  const u = (await db.query(
    'select lifetime, premium_until from users where id=$1',
    [uid]
  )).rows[0] || {};
  const now = new Date();
  const until = u.premium_until ? new Date(u.premium_until) : null;
  const subActive = !!(until && until > now);
  const rows = (await db.query(
    "select plan,status from payments where user_id=$1 and status in ('PAID','PENDING')",
    [uid]
  )).rows;
  const has = (plan, st) => rows.some(r => r.plan === plan && (!st || r.status === st));
  return {
    lifetime: !!u.lifetime,
    premiumUntil: subActive ? until.toISOString() : null,
    subActive,
    paidStarter: has('starter', 'PAID') || has('pack3', 'PAID'),
    pendingAny: rows.some(r => r.status === 'PENDING'),
    pendingStarter: has('starter', 'PENDING') || has('pack3', 'PENDING'),
    pendingLifetime: has('lifetime', 'PENDING') || has('yearly', 'PENDING') || has('monthly', 'PENDING')
  };
}

function offers(S, b) {
  const o = [];
  // Fully unlimited (lifetime) — no further offers needed
  if (b.lifetime) return o;

  const usd = String(S.currency || 'KES').toUpperCase() === 'USD';
  const singlePrice = +(usd ? (S.single_price_usd || 15) : (S.single_price || S.extra_price || 1500));
  const pack3Price = +(usd ? (S.pack3_price_usd || 25) : (S.pack3_price || S.premium_price || 2500));
  const monthlyPrice = +(usd ? (S.monthly_price_usd || 75) : (S.monthly_price || 7500));
  const yearlyPrice = +(usd ? (S.yearly_price_usd || 200) : (S.yearly_price || S.lifetime_price || 30000));

  o.push({
    id: 'single',
    price: singlePrice,
    credits: 1,
    days: 0,
    label: '1 Premium CV',
    description: 'One-time CV generation'
  });
  o.push({
    id: 'pack3',
    price: pack3Price,
    credits: 3,
    days: 0,
    label: '3 Premium CVs',
    description: 'Use all at once or on different occasions'
  });
  o.push({
    id: 'monthly',
    price: monthlyPrice,
    credits: 0,
    days: 30,
    label: 'Monthly unlimited',
    description: 'Unlimited Premium CVs for 30 days'
  });
  o.push({
    id: 'yearly',
    price: yearlyPrice,
    credits: 0,
    days: 365,
    label: 'Yearly unlimited',
    description: 'Unlimited Premium CVs for 12 months'
  });
  return o;
}

/** Map plan id → { credits, days, lifetime? } using current settings */
function planGrant(S, planId) {
  const map = {
    single: { credits: 1, days: 0 },
    pack3: { credits: 3, days: 0 },
    monthly: { credits: 0, days: 30 },
    yearly: { credits: 0, days: 365 },
    starter: { credits: +(S.starter_credits || 3), days: 0 },
    lifetime: { credits: 0, days: 0, lifetime: true }
  };
  return map[planId] || { credits: 1, days: 0 };
}

module.exports = { billing, offers, planGrant };
