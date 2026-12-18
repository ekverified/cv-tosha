// Shared payment activation. Used by manual admin approval AND automatic M-PESA confirmation.
const { q, tx } = require('./db');
const live = require('./live');
const { mail, notifyAdmin } = require('./mailer');
// STK prompts we are waiting on (checkout id -> started at). Lets the background check run WITHOUT touching the database when nothing is pending, so serverless Postgres can sleep.
const pendingStk = new Map();
const trackStk = id => pendingStk.set(id, Date.now());
async function grant(c, p) {
  if (!p.user_id) return;
  const plan = p.plan || '';
  // Lifetime (legacy Gold)
  if (plan === 'lifetime') {
    await c.query('update users set lifetime=true where id=$1', [p.user_id]);
    return;
  }
  // Time-based unlimited (monthly / yearly)
  const days = Math.max(0, +(p.days_granted || 0));
  if (days > 0 || plan === 'monthly' || plan === 'yearly') {
    const d = days || (plan === 'yearly' ? 365 : 30);
    await c.query(
      `update users set premium_until = case
         when premium_until is not null and premium_until > now()
           then premium_until + ($2 || ' days')::interval
         else now() + ($2 || ' days')::interval
       end
       where id=$1`,
      [p.user_id, String(d)]
    );
    return;
  }
  // Credit packs (single, pack3, starter, extra)
  const credits = Math.max(1, +(p.credits_granted || 1));
  await c.query(
    'insert into premium_credits(user_id,credits) values($1,$2) on conflict(user_id) do update set credits=premium_credits.credits+$2, updated_at=now()',
    [p.user_id, credits]
  );
}
async function adminAlert(p, kind, extra) {
  const u = p.user_id ? (await q('select name,email,phone from users where id=$1', [p.user_id])).rows[0] : {};
  const label = { review: 'NEEDS REVIEW', submitted: 'Verify now', auto: 'Auto-verified' }[kind];
  const body = `${label}\n\nUser: ${u.name || '-'} (${u.email || '-'}, ${u.phone || '-'})\nPlan: ${p.plan}\nAmount: ${p.currency} ${p.amount}\nCode: ${p.transaction_code}\nMethod: ${p.payment_method || 'MPESA_TILL'}${extra ? '\nNote: ' + extra : ''}\n\nOpen the admin panel: ${process.env.BASE_URL || ''}/#/admin`;
  return notifyAdmin(`[CV TOSHA] ${label}: ${p.currency} ${p.amount} ${p.plan} (${p.transaction_code})`, body);
}
async function notify(p, reason, message) {
  live.emitUser(p.user_id, 'billing', { reason, plan: p.plan, message, auto: true });
  live.emitAdmins('payment', { id: p.id, status: reason === 'verified' ? 'PAID' : 'REJECTED' });
  const u = p.user_id ? (await q('select email from users where id=$1', [p.user_id])).rows[0] : null;
  if (u) mail(u.email, reason === 'verified' ? 'Your CV TOSHA plan is active' : 'Your payment was not completed', reason === 'verified' ? 'Your M-PESA payment was confirmed automatically. Log in to My CV TOSHA to create your CV.' : 'Your M-PESA payment was not completed' + (message ? ` (${message})` : '') + '. You have not been charged for a plan. You can try again from the Pay page or contact support.');
}
// A user entered a transaction code (manual Till payment): confirm it against Safaricom's own notification
async function autoVerifyByCode(code) {
  const out = await tx(async c => {
    const p = (await c.query("select * from payments where transaction_code=$1 and status='PENDING' for update", [code])).rows[0];
    const t = (await c.query('select * from mpesa_transactions where trans_id=$1 for update', [code])).rows[0];
    if (!p || !t || t.claimed_payment_id) return null;
    if (Math.round(+t.amount) !== Math.round(+p.amount)) { await c.query('update payments set flag=$2 where id=$1', [p.id, `Paid KES ${t.amount} but plan costs KES ${p.amount}. Needs admin review.`]); return { mismatch: true, p }; }
    await c.query("update payments set status='PAID',auto_verified=true,verified_at=now(),flag=null where id=$1", [p.id]);
    await c.query('update mpesa_transactions set claimed_payment_id=$2 where id=$1', [t.id, p.id]);
    await grant(c, p); return { paid: true, p };
  });
  if (out && out.paid) { await notify(out.p, 'verified'); adminAlert(out.p, 'auto'); } else if (out && out.mismatch) { live.emitAdmins('payment', { id: out.p.id, flag: true }); adminAlert(out.p, 'review', 'Amount does not match the plan price'); }
  return out;
}
// Result of an STK prompt (callback or query)
async function applyStk(cb) {
  pendingStk.delete(cb.id);
  const out = await tx(async c => {
    const p = (await c.query('select * from payments where checkout_request_id=$1 for update', [cb.id])).rows[0];
    if (!p) return { unknown: true };
    if (p.status !== 'PENDING') return { done: true, p };
    if (cb.code !== 0) { await c.query("update payments set status='REJECTED',verified_at=now(),auto_verified=true,note=$2 where id=$1", [p.id, String(cb.desc || '').slice(0, 200)]); return { failed: true, p }; }
    if (cb.amount !== undefined && Math.round(+cb.amount) !== Math.round(+p.amount)) { await c.query('update payments set flag=$2 where id=$1', [p.id, `STK paid KES ${cb.amount} but plan costs KES ${p.amount}. Receipt ${cb.receipt}. Needs admin review.`]); return { mismatch: true, p }; }
    if (cb.receipt) {
      if ((await c.query('select 1 from payments where transaction_code=$1 and id<>$2', [cb.receipt, p.id])).rowCount) { await c.query('update payments set flag=$2 where id=$1', [p.id, 'Receipt already used: ' + cb.receipt]); return { mismatch: true, p }; }
      await c.query("update payments set status='PAID',transaction_code=$2,phone=coalesce($3,phone),auto_verified=true,verified_at=now(),flag=null where id=$1", [p.id, cb.receipt, cb.phone ? String(cb.phone) : null]);
      await c.query('insert into mpesa_transactions(trans_id,amount,msisdn,raw,claimed_payment_id) values($1,$2,$3,$4,$5) on conflict(trans_id) do update set claimed_payment_id=excluded.claimed_payment_id', [cb.receipt, cb.amount || p.amount, cb.phone ? String(cb.phone) : null, cb.raw || {}, p.id]);
    } else await c.query("update payments set status='PAID',auto_verified=true,verified_at=now(),flag='Confirmed by STK query (no receipt number)' where id=$1", [p.id]);
    await grant(c, p); return { paid: true, p };
  });
  if (out.paid) { await notify(out.p, 'verified'); adminAlert(out.p, 'auto'); } else if (out.failed) await notify(out.p, 'failed', cb.desc); else if (out.mismatch) { live.emitAdmins('payment', { id: out.p.id, flag: true }); adminAlert(out.p, 'review', 'STK amount or receipt problem'); }
  return out;
}
module.exports = { grant, autoVerifyByCode, applyStk, adminAlert, pendingStk, trackStk };
