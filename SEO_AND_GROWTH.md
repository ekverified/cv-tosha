# Growth, email, security and reliability for cv-tosha.com

Do these in order. Nothing here guarantees rankings or traffic. SEO is slow and honest work.

## 1. Cloudflare (speed, DDoS protection, free)
1. Create a free account at cloudflare.com and Add a site: `cv-tosha.com`, Free plan.
2. Cloudflare lists the DNS records it found. BEFORE changing anything, open your domain provider's DNS page and write down every record, especially **MX** and **TXT** records. They run your business email. Add any missing ones in Cloudflare exactly as they were.
3. Make sure the website records exist: a CNAME `@` and a CNAME `www` pointing to your Render address (for example `cv-tosha.onrender.com`). Leave them grey cloud (DNS only) until step 6.
4. At your domain provider, replace the nameservers with the two Cloudflare gives you. Wait until Cloudflare says Active (minutes to a few hours).
5. SSL/TLS: set mode to **Full (strict)**. Turn on **Always Use HTTPS** and **Automatic HTTPS Rewrites**. Turn OFF Rocket Loader and Auto Minify (they can break scripts).
6. Switch the website records to orange cloud (proxied). Check https://cv-tosha.com still loads.
7. Caching: Rules > Cache Rules > "Bypass cache" when URI path starts with `/api/`.
8. **Do not block Safaricom:** Security > WAF > Custom rules > rule "Allow Daraja" with URI path starts with `/api/mpesa/` and action Skip (all remaining rules). Bot fight mode can otherwise block payment callbacks.
9. In Render > Environment add `BEHIND_CLOUDFLARE` = `1` and redeploy. This makes the free-CV limit and rate limits use the real visitor IP instead of Cloudflare's.
10. Cloudflare's free proxy ends a connection that sends nothing for about 100 seconds. The live updates send a heartbeat every 25 seconds, so they are fine.

## 2. Google Search Console and Bing
1. search.google.com/search-console > Add property > **Domain** > `cv-tosha.com`. Copy the TXT record, add it in Cloudflare DNS (DNS only), click Verify.
2. Sitemaps > submit `https://cv-tosha.com/sitemap.xml` (generated automatically, includes every country page).
3. URL Inspection > paste `https://cv-tosha.com/`, `/pricing`, `/cv-maker/kenya` > Request indexing.
4. bing.com/webmasters > sign in > **Import from Google Search Console**.
5. **IndexNow** (Bing, Yandex and others; Google does not use it): generate a key (for example 32 random letters and numbers), set `INDEXNOW_KEY` in Render. The key file is served automatically at `https://cv-tosha.com/<key>.txt`. The site pings IndexNow after each deploy, and Admin > Payments has a "Ping search engines" button.

## 3. What is already built for SEO
- Real, crawlable URLs with their own titles, descriptions, canonical links and social images: `/`, `/pricing`, `/how-it-works`, `/countries`, `/templates`, `/privacy`, `/terms`, `/cookies`, and one page per country at `/cv-maker/<country>` with facts and FAQs from your country rules.
- Structured data (JSON-LD): Organization, WebSite, WebApplication with prices, FAQPage, HowTo, BreadcrumbList.
- sitemap.xml, robots.txt, security.txt, versioned and cached static files, gzip.
- Not used on purpose: JobPosting (you are not a job board), Review or star ratings (only add with real, verifiable reviews; fake ones can get the site penalised).
- Honest note: Google no longer shows FAQ or HowTo rich results for most sites. The markup is still valid and helps machines understand the pages.

## 4. Business email and reliable sending
Render's free plan blocks normal email ports, so the site sends through an HTTPS email API.
1. Create a free account at resend.com (or brevo.com).
2. Add the domain `cv-tosha.com`. The provider shows DNS records (usually TXT and MX/CNAME entries on a `send` subdomain plus a DKIM record). Add them exactly in Cloudflare with the cloud grey (DNS only). Click Verify.
3. Create an API key with sending access.
4. In Render > Environment set: `RESEND_API_KEY` (or `BREVO_API_KEY`), `MAIL_FROM` = `CV TOSHA <info@cv-tosha.com>`, `SUPPORT_EMAIL` = `info@cv-tosha.com`.
5. Add a DMARC record: TXT, name `_dmarc`, value `v=DMARC1; p=none; rua=mailto:info@cv-tosha.com`. Tighten it later.
6. Test: register a new account with a Gmail address and confirm the welcome email arrives. If it goes to spam, check that the provider shows the domain as Verified.
7. **info@cv-tosha.com for receiving mail:** use the webmail address, password and IMAP/SMTP settings your domain provider gave you, and add the mailbox to Gmail or Outlook (Add another account). Never delete the MX records they gave you. If they offer forwarding, forward info@ to your personal Gmail.


### If verification or reset emails do not arrive
Open **Admin > Email**. It shows which provider is active, the address links are built from, and the last sends with the provider's real error message. Use "Send test" to try any address.
- **Provider: Not configured.** `RESEND_API_KEY` (or `BREVO_API_KEY`) is missing in Render > Environment. Add it and redeploy.
- **Error mentions the domain is not verified / 403.** The domain's DNS records are not verified at Resend yet, or `MAIL_FROM` uses a different domain from the verified one. Finish verification, and use an address on that domain, such as `CV TOSHA <info@cv-tosha.com>`.
- **Sent but nothing in the inbox.** Check spam. Make sure SPF/DKIM show Verified at the provider and the DMARC record exists. Gmail and Outlook can take a few minutes the first time.
- **Link opens the wrong address or a broken page.** `BASE_URL` must be exactly `https://cv-tosha.com` (no trailing slash, https).
- Users who never receive the email can still use the site. The dashboard banner tells them the truth, and you can mark things manually later.

## 5. Instant payment alerts for the admin
- Set `ADMIN_NOTIFY_EMAIL` in Render (or Admin > Pricing > admin_notify_email). Use an inbox you check on your phone. You get an email the moment a payment needs verifying, when one is auto-verified, and when one needs review.
- In Admin > Payments click "Enable desktop alerts and sound". While the admin page is open you get a sound and a browser notification for each new payment.

## 6. Microsoft Clarity (see how users struggle)
1. clarity.microsoft.com > New project > website `https://cv-tosha.com`.
2. Copy the Project ID from the install instructions and set `CLARITY_ID` in Render.
3. In Clarity > Settings > Masking choose **Strict**. The site already masks the CV editor, dashboard and payment pages, but Strict is the safe default for a CV site.
4. Clarity only loads after a visitor clicks "Accept all" on the cookie banner.

## 7. Continuous SEO routine
- Weekly: Search Console > Performance. Note queries with impressions but no clicks and improve those page titles. Check Pages for indexing errors.
- Monthly: add one useful page. Ideas: "How to write a Kenyan CV", "CV vs resume", "How long should a CV be", "CV for fresh graduates", "Cover letter examples", "How to answer a gap in employment", one per major country. Write for people first, with real examples.
- Share country pages in relevant communities, university career offices and LinkedIn. Quality links matter more than volume.
- Check speed at pagespeed.web.dev after big changes.
- Keep the site fast, secure and honest about what it can do.

## 8. Reliability and cost
- Monitoring: a free monitor (UptimeRobot or similar) on `https://cv-tosha.com/healthz` every 5 minutes. It also stops a free Render service from sleeping most of the time. Always-on paid hosting is still strongly advised before real payments.
- Database: Neon (neon.com) has a permanent free Postgres plan (check current limits). Create a project, copy the connection string, put it in Render as `DATABASE_URL`, redeploy. Tables are created automatically. Back up before any move: `pg_dump "<old url>" > backup.sql` then `psql "<new url>" < backup.sql`. The payment checker only touches the database when a prompt is pending, so a sleeping serverless database is not kept awake.
- Other payment methods: Admin > Pricing > other_methods, for example `[{"name":"Bank transfer","instructions":"Equity Bank, A/C 123456, name CV TOSHA"},{"name":"PayPal","instructions":"Send to paypal.me/yourname"}]`. Users pick the method and enter a reference, and an admin verifies it. Card payments need a gateway such as Paystack, Flutterwave or Pesapal, which would be a separate integration.
