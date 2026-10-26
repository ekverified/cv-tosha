# CV TOSHA

Your CV. Your Country. Your Opportunity. Country-tailored, ATS-friendly CV generator.

**Stack:** Node 20 + Express, PostgreSQL, PDFKit (PDF), docx (DOCX), vanilla JS single-page frontend (no build step), PWA.

## Plans
- **Basic (free):** 1 CV for life, country formatting, free draft summary, skill suggestions, job keyword matching, ATS and proofreading checks, basic templates.
- **Bronze (KES 500):** 3 Premium CVs, then KES 300 per extra CV. AI summary, AI CV Coach, AI tailoring, cover letter, all templates, PDF + DOCX.
- **Gold (KES 6,000, one-time):** unlimited Premium CVs for life (fair-use cap per day, default 20).
All prices and the cap are editable in Admin > Pricing and are always read on the server, never from the browser.

## What is real in this build
- Accounts, email verification, password reset, 10-step wizard with live preview, autosave, 49 country and region rules (editable in Admin), 10 templates, PDF + DOCX
- Free CV limit enforced server-side (account + device cookie + fingerprint/IP + IP volume cap)
- Manual M-PESA Till verification with duplicate-code blocking. When an admin verifies or rejects a payment the user's screen updates instantly (Server-Sent Events, with 20-second polling as a fallback). Admins are alerted live to new payments.
- Skill suggestions from education and job history (user confirms each), job-advert link import (SSRF-protected) or pasted text, keyword matching, tailoring, cover letter (PDF/DOCX)
- AI summary (Bronze/Gold; free users get a basic draft) and AI CV Coach (summary, bullets, skills, tips; the user chooses what to apply). Needs AI_API_KEY, otherwise falls back to rule-based writing.
- Proofreading: auto-corrects common typos and spacing, flags date errors, bad emails/phones, repeated lines and first-person bullets
- Samples and live previews carry a diagonal CV TOSHA watermark. Free CVs carry a footer. Bronze/Gold downloads are clean.
- Template gallery: click any template for a full-page watermarked sample CV (switch country, next/previous, use this template)
- Animated, responsive UI (respects reduced-motion settings), PWA
- Admin dashboard with roles, charts, audit logs, plan-aware payment verification

## Run locally
```bash
npm install
cp .env.example .env     # set DATABASE_URL, AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, TILL_NUMBER
npm run dev              # Node 20.6+ and a local Postgres
npm test                 # offline tests, no DB needed
npm run test:integration # needs a running server and DB (see top of test/integration.js)
```
Tables, countries, templates and the first super admin are created automatically on boot.

## Push to GitHub
```bash
git init && git add . && git commit -m "CV TOSHA initial"
git branch -M main
git remote add origin https://github.com/<you>/cv-tosha.git
git push -u origin main
```

## Deploy on Render
1. Render dashboard > New > Blueprint > connect the GitHub repo. It reads render.yaml and creates the web service and Postgres database.
2. Set when prompted: BASE_URL (e.g. https://cv-tosha.onrender.com), ADMIN_EMAIL, ADMIN_PASSWORD (10+ chars), TILL_NUMBER, optionally AI_API_KEY, SUPPORT_EMAIL, SMTP vars.
3. Deploy, open /#/admin, log in, then set pricing, Till Number, support contacts, terms and privacy in Admin > Pricing / Settings.
4. Free Render web services sleep when idle and the free Postgres plan is time-limited. Use paid plans before real launch. CVs are rendered on demand from stored data, so no file storage is needed.
5. Add your custom domain in Render (HTTPS is automatic).

## Environment variables
See .env.example. Required: DATABASE_URL, AUTH_SECRET. Recommended: BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, TILL_NUMBER, AI_API_KEY, SMTP settings. MPESA_* and PAYMENT_CALLBACK_URL are reserved for the Daraja integration (Phase 5).

## Architecture
src/rules.js country rules | src/engine/ layout, HTML, PDF, DOCX | src/ats.js | src/ai.js | src/routes/ user, admin, seo | src/security.js auth, CSRF, hashing | public/ UI. AI produces content only; the render engine owns layout.



## Free launch mode
Set `payments_enabled` to `false` in Admin → Settings (or Pricing). Default on new deploys is **off**.

While off:
- Unlimited CVs, all templates, PDF + DOCX
- AI coach / outreach tools unlocked
- Payment pages show a free-launch message
- M-PESA checkout is disabled

To charge again: set `payments_enabled` to `true` in admin (value must be exactly `true`), wait up to 60s for config cache, hard-refresh.

## Product features (this build)
- **Autosave + local recover** — drafts save to the server; browser backup with restore banner
- **Version history** — last 5 snapshots per CV (every ~3 min while editing); restore from Preview
- **Share link** — `/share/:token` watermarked view, expires in 7 days
- **Download checklist** — completeness + suggested `Name_Role_Company.pdf` filename
- **Paste import** — parse old CV text into suggested fields (user confirms)
- **Admin payment queue** — defaults to PENDING; admin notes; weekly digest + n8n push
- **Template tips** — templates matching the selected country sort first
- **Config cache** (60s) + static asset `?v=` cache-bust

## What is new in this build
- **Garden-inspired design**: deep greens, cream accents, soft texture background, refined cards and hero
- **CV Agent** (Preview step): completeness, ATS, proofread, job-match, summary suggestion
- **Job outreach agent** (Download step): draft application email, LinkedIn note, or follow-up — you send it yourself
- **Full sample CVs**: richer demo data, sample route defaults to Kenya, denser layout, better gallery scaling
- **n8n ops**: set `N8N_WEBHOOK_URL`; events `user.registered`, `support.ticket`, `payment.verified` / `rejected`. Import JSON from `/n8n/`
- **Payment status API** for help chat when logged in
- Email verification optional for downloads; admin 24h codes; button spinners

### Not included (by design)
- Cold-email infrastructure / warmed domains (Explee-style bulk outreach)
- Public agent that **sends M-Pesa money** to arbitrary numbers (fraud risk). STK collect + status + admin tools only.

## n8n
See `n8n/README.md`. Import `n8n/cvtosha-slack-alerts.json` or `n8n/cvtosha-support-notify.json`.


## CV Agent
On the wizard **Preview** step, **Run CV Agent** runs completeness, ATS checklist, proofreading, job-keyword match and a summary suggestion in one pass. Users review and apply changes; the agent never invents experience.
Logged-in help chat can answer **payment status** via `GET /api/payments/status`.

## Email delivery & admin fallback
Email uses Resend / Brevo / SMTP (see `src/mailer.js`). Render free plans block SMTP ports, so prefer RESEND_API_KEY or BREVO_API_KEY.
**Email verification is not required to download a CV** unless Admin sets `require_email_verification` to `true`.
If verification or password-reset emails never arrive:
1. User contacts support with their registered email.
2. Admin > Users → **Codes** retrieves or issues a 6-digit code (valid **24 hours**).
3. Admin can **Mark verified** or **Set password** for the member.
Admin can also change their own password via the API (`POST /api/admin/change-password`).

## Chatbot
A floating self-help chatbot answers common questions (free vs Premium, pricing, email, password, download, M-PESA, privacy) without leaving the page.

## Limits
- Payment verification is manual (MVP). Daraja can plug into the verify flow in src/routes/admin.js.
- Marital status and religion are never collected. Photo, DOB, nationality, gender and driving licence appear only where country rules allow.
- Free CV gets country formatting and a "Created with CV TOSHA" footer. AI, JD tailoring, DOCX and premium templates are Premium.
- Testimonials stay hidden until you add real ones (Admin > Settings > testimonials: [{"name":"..","text":".."}]).
- Not included: Google login, Daraja, rich analytics beyond event counts, object storage.
- Test on real Android and iPhone devices before launch.

## Manual test checklist
Register, login, password reset, free CV works, second free CV blocked, submit payment, duplicate code rejected, admin verify, premium generate (credit -1), DOCX download; try Kenya, USA, Canada, UK, Germany, Poland, Australia, International; long names and histories; with and without photo.

## Guides
- **UPDATING.md**: how to push updates to GitHub and Render
- **DARAJA_SETUP.md**: automatic M-PESA verification (STK prompt and Till confirmation)
- **AI key**: create a key at console.anthropic.com, add it in Render as `AI_API_KEY`, and set `AI_MODEL` (for example `claude-sonnet-5-5`, or `claude-haiku-4-5-20251001` for lower cost). Check Admin > AI Usage afterwards: provider should read anthropic, not rules.
- **SEO_AND_GROWTH.md**: Cloudflare, Search Console, IndexNow, email, Clarity, alerts, reliability
