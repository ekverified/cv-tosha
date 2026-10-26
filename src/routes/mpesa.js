// Safaricom callbacks. Mounted BEFORE the CSRF check because Safaricom cannot send our custom header.
// Protection: the callback URLs contain MPESA_CALLBACK_SECRET (keep it private), and every payment is matched on code and exact amount.
const express = require('express');
const crypto = require('crypto');
const { q } = require('../db');
const { h } = require('../security');
const pay = require('../payments');
const r = express.Router();
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const ok = req => !!process.env.MPESA_CALLBACK_SECRET && same(req.params.secret, process.env.MPESA_CALLBACK_SECRET);
const accept = res => res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
r.post('/stk/:secret', h(async (req, res) => {
  if (!ok(req)) return res.status(404).end();
  try {
    const cb = req.body && req.body.Body && req.body.Body.stkCallback;
    if (cb) {
      const it = Object.fromEntries(((cb.CallbackMetadata && cb.CallbackMetadata.Item) || []).map(i => [i.Name, i.Value]));
      await pay.applyStk({ id: cb.CheckoutRequestID, code: +cb.ResultCode, desc: cb.ResultDesc, amount: it.Amount, receipt: it.MpesaReceiptNumber, phone: it.PhoneNumber, raw: req.body });
    }
  } catch (e) { console.error('stk callback error', e); }
  accept(res);
}));
r.post('/c2b/:secret/validation', (req, res) => ok(req) ? accept(res) : res.status(404).end());
r.post('/c2b/:secret/confirmation', h(async (req, res) => {
  if (!ok(req)) return res.status(404).end();
  try {
    const b = req.body || {}, id = String(b.TransID || '').toUpperCase();
    if (id) {
      await q('insert into mpesa_transactions(trans_id,amount,msisdn,bill_ref,shortcode,raw) values($1,$2,$3,$4,$5,$6) on conflict(trans_id) do nothing', [id, +b.TransAmount || 0, String(b.MSISDN || '').slice(0, 40), String(b.BillRefNumber || '').slice(0, 40), String(b.BusinessShortCode || ''), b]);
      await pay.autoVerifyByCode(id);
    }
  } catch (e) { console.error('c2b confirmation error', e); }
  accept(res);
}));
module.exports = r;
