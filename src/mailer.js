// Email delivery. Render's free plan blocks SMTP ports (25/465/587), so HTTPS APIs are preferred:
//   1. Resend (RESEND_API_KEY)   2. Brevo (BREVO_API_KEY)   3. SMTP (SMTP_HOST, needs a paid Render plan)   4. none (logged only)
// send() never throws and returns { ok, provider, error } so callers can tell the user the truth.
const E = process.env;
const nodemailer = require('nodemailer');
const FROM = () => E.MAIL_FROM || (E.SUPPORT_EMAIL ? `CV TOSHA <${E.SUPPORT_EMAIL}>` : 'CV TOSHA <no-reply@cv-tosha.com>');
const parse = s => { const m = String(s).match(/^(.*?)\s*<([^>]+)>$/); return m ? { name: m[1].replace(/^"|"$/g, '') || 'CV TOSHA', email: m[2] } : { name: 'CV TOSHA', email: String(s).trim() }; };
const provider = () => E.RESEND_API_KEY ? 'resend' : E.BREVO_API_KEY ? 'brevo' : E.SMTP_HOST ? 'smtp' : 'none';
const recent = [];
const note = (ok, to, subject, error) => { recent.unshift({ at: new Date().toISOString(), ok, to, subject: String(subject).slice(0, 80), error: error || '' }); recent.length = Math.min(recent.length, 25); };
let smtp = null;
function smtpTransport() {
  if (smtp) return smtp;
  const port = +E.SMTP_PORT || 587;
  smtp = nodemailer.createTransport({ host: E.SMTP_HOST, port, secure: port === 465, auth: E.SMTP_USER ? { user: E.SMTP_USER, pass: E.SMTP_PASS } : undefined, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  return smtp;
}
async function post(url, headers, body, label) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  if (!r.ok) { let t = ''; try { t = (await r.text()).slice(0, 300); } catch {} throw new Error(`${label} said HTTP ${r.status}: ${t}`); }
}
async function send(to, subject, text, html) {
  const p = provider();
  if (!to) return { ok: false, provider: p, error: 'No recipient address' };
  if (p === 'none') { const error = 'No email provider is configured. Set RESEND_API_KEY (or BREVO_API_KEY) in Render > Environment.'; console.log(`[mail:not-sent] to=${to} subject="${subject}"`); note(false, to, subject, error); return { ok: false, provider: p, error }; }
  const replyTo = E.SUPPORT_EMAIL || undefined;
  try {
    if (p === 'resend') await post(E.RESEND_API_URL || 'https://api.resend.com/emails', { Authorization: 'Bearer ' + E.RESEND_API_KEY }, { from: FROM(), to: [to], subject, text, ...(html ? { html } : {}), ...(replyTo ? { reply_to: replyTo } : {}) }, 'Resend');
    else if (p === 'brevo') await post('https://api.brevo.com/v3/smtp/email', { 'api-key': E.BREVO_API_KEY }, { sender: parse(FROM()), to: [{ email: to }], subject, textContent: text, ...(html ? { htmlContent: html } : {}), ...(replyTo ? { replyTo: { email: replyTo } } : {}) }, 'Brevo');
    else await smtpTransport().sendMail({ from: FROM(), to, subject, text, html, replyTo });
    note(true, to, subject); return { ok: true, provider: p };
  } catch (e) { console.error('mail failed:', e.message); note(false, to, subject, e.message); return { ok: false, provider: p, error: e.message }; }
}
const mail = async (to, subject, text, html) => (await send(to, subject, text, html)).ok;
// Alert the site owner (payments to verify, flagged payments). Address comes from admin settings or env.
async function notifyAdmin(subject, text) {
  let to = E.ADMIN_NOTIFY_EMAIL || E.SUPPORT_EMAIL;
  try { const s = await require('./settings').settings(); to = s.admin_notify_email || to; } catch {}
  return mail(to, subject, text);
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Simple, clean HTML email with one button and a plain link fallback
function emailHtml(title, lines, buttonText, url) {
  return `<!doctype html><html><body style="margin:0;background:#f6f8fa;font-family:Arial,Helvetica,sans-serif;color:#0b1f33"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;padding:28px"><tr><td><div style="font-weight:800;font-size:20px;color:#0a6b4a">CV TOSHA</div><h2 style="margin:18px 0 8px">${esc(title)}</h2>${lines.map(l => `<p style="line-height:1.5;margin:8px 0">${esc(l)}</p>`).join('')}${url ? `<p style="margin:22px 0"><a href="${esc(url)}" style="background:#0a6b4a;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;display:inline-block">${esc(buttonText)}</a></p><p style="font-size:12px;color:#5b6b7b;word-break:break-all">If the button does not work, copy this link into your browser:<br>${esc(url)}</p>` : ''}<p style="font-size:12px;color:#5b6b7b;margin-top:24px">If you did not request this, you can ignore this email.</p></td></tr></table></td></tr></table></body></html>`;
}
module.exports = { mail, send, notifyAdmin, provider, configured: () => provider() !== 'none', recent, emailHtml, from: FROM };
