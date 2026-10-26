// Pricing rules (all amounts come from admin settings, never from the browser):
//  BRONZE (id starter): premium_price (default KES 500) buys starter_credits (default 3) Premium CVs. One-time offer per account.
//  single   : extra_price (default KES 300) buys 1 more Premium CV, available after the starter bundle is paid.
//  GOLD (id lifetime): lifetime_price (default KES 6000) unlimited Premium CVs (fair-use daily cap).
async function billing(db, uid) {
  const u = (await db.query('select lifetime from users where id=$1', [uid])).rows[0] || {};
  const rows = (await db.query("select plan,status from payments where user_id=$1 and status in ('PAID','PENDING')", [uid])).rows;
  const has = (plan, st) => rows.some(r => r.plan === plan && (!st || r.status === st));
  return { lifetime: !!u.lifetime, paidStarter: has('starter', 'PAID'), pendingStarter: has('starter', 'PENDING'), pendingLifetime: has('lifetime', 'PENDING') };
}
function offers(S, b) {
  const o = [];
  if (b.lifetime) return o;
  if (!b.paidStarter && !b.pendingStarter) o.push({ id: 'starter', price: +S.premium_price, credits: +S.starter_credits, label: `Bronze: ${+S.starter_credits} Premium CVs` });
  if (b.paidStarter) o.push({ id: 'single', price: +S.extra_price, credits: 1, label: 'Extra Premium CV (Bronze)' });
  if (!b.pendingLifetime) o.push({ id: 'lifetime', price: +S.lifetime_price, credits: 0, label: 'Gold: Lifetime, unlimited CVs' });
  return o;
}
module.exports = { billing, offers };
