# Automatic M-PESA verification (Daraja)

CV TOSHA supports two automatic paths. Manual admin approval always remains as a fallback.

1. **M-PESA prompt (STK Push):** the user enters their phone number, gets a PIN prompt, and the plan activates by itself.
2. **Manual Till payment:** the user pays your Till and enters the code. If Safaricom has told us about that exact code and amount (C2B confirmation), the plan activates instantly. Otherwise it waits for admin approval.

Nothing is auto-approved unless the code matches AND the amount equals the plan price exactly. Mismatches stay pending with a warning in Admin > Payments.

## Part 1: Sandbox (testing, no real money)
1. Create an account at the Safaricom Daraja developer portal (developer.safaricom.co.ke) and log in.
2. My Apps > Add a new app, tick the M-Pesa Express / Lipa Na M-Pesa sandbox product. Copy the **Consumer Key** and **Consumer Secret**.
3. Open the M-Pesa Express (STK Push) simulator page and copy the sandbox **Passkey**. The sandbox shortcode is 174379.
4. In Render > your service > Environment, set:
   - `MPESA_ENV` = `sandbox`
   - `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_PASSKEY` = from the portal
   - `MPESA_SHORTCODE` = `174379`
   - `MPESA_PARTYB` = `174379`
   - `MPESA_TXN_TYPE` = `CustomerPayBillOnline` (sandbox uses a Paybill-style shortcode)
   - `MPESA_CALLBACK_SECRET` = a long random text (Render can generate it)
   - `BASE_URL` = your exact public address, for example `https://cv-tosha.onrender.com`
5. Save. Render redeploys. Log in to Admin > **M-PESA**: status should say Configured, Environment sandbox.
6. Follow the Daraja simulator instructions for receiving test prompts, then try a payment from the Pay page.

## Part 2: Go Live (real money)
1. You need an active M-PESA Buy Goods Till (or Paybill) with Business Admin/Manager operators set up. Your Till should settle to your bank or M-PESA account.
2. In the Daraja portal use **Go Live** and submit the details Safaricom asks for. When approved you receive production credentials.
3. Safaricom tells you the values to use. Confirm with them:
   - `MPESA_SHORTCODE`: the shortcode used with your STK passkey (for Tills this is often the store or head-office number they give you)
   - `MPESA_PARTYB`: your Till number
   - `MPESA_PASSKEY`: the production passkey
   - `MPESA_TXN_TYPE` = `CustomerBuyGoodsOnline`
4. In Render set `MPESA_ENV` = `production` and replace the key, secret, passkey, shortcode and party values. Save and redeploy.
5. For manual Till payments to auto-verify, open Admin > M-PESA and click **Register C2B URLs**. If Safaricom returns an error, ask Daraja support to enable C2B URL registration for your shortcode.
6. Live test: in Admin > Pricing temporarily set the Bronze price to 10, pay it yourself, check that the plan activates, then set it back to 500.

## Important
- **Always-on hosting:** Safaricom calls your server when a payment completes. Free Render services sleep, so callbacks can be missed. Use a paid always-on plan before taking real payments. A background check every 60 seconds asks Safaricom about stuck prompts, but only while the server is awake.
- Keep the callback URLs (shown in Admin > M-PESA) private. They contain `MPESA_CALLBACK_SECRET`.
- Safaricom payments that no user has claimed yet appear in Admin > M-PESA.
- `MPESA_MOCK` is for tests only and is ignored when `NODE_ENV=production`.
