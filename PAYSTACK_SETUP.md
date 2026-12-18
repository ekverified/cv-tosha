# Paystack setup (replaces Daraja STK)

## Plans

- **single** — 1 Premium CV (KES 1500 / USD 15)  
- **pack3** — 3 Premium CVs (KES 2500 / USD 25)  
- **monthly** — unlimited 30 days (KES 7500 / USD 75)  
- **yearly** — unlimited 365 days (KES 30000 / USD 200)  

Currency is controlled in **Admin → Settings → currency** (`KES` or `USD`).  
`PAYSTACK_CURRENCY` should match.

## Env

```bash
PAYSTACK_SECRET_KEY=sk_test_...   # or sk_live_...
PAYSTACK_PUBLIC_KEY=pk_test_...
PAYSTACK_CURRENCY=KES
BASE_URL=https://your-domain.com
```

## Webhook

`POST https://your-domain.com/api/payments/paystack/webhook`  
Event: `charge.success`

## User flow

1. User picks a plan on **Pay**  
2. **Pay with Paystack** → hosted checkout (card / mobile money)  
3. Callback + webhook mark payment PAID and grant credits or extend `premium_until`

## Daraja

Safaricom Daraja STK is **disabled by default**.  
To re-enable (not recommended): `ENABLE_DARAJA=1` plus all old `MPESA_*` vars.

Manual Till code entry remains available if `till_number` is set in Admin (optional fallback).
