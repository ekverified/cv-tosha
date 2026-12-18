const { q } = require('./db');
const DEFAULTS = {
  site_name: 'CV TOSHA', currency: 'KES', business_name: 'CV TOSHA',
  // Pricing — KES defaults (Kenya). Switch currency to USD in Admin to use USD amounts.
  // KES: 1 CV 1500 | 3 CVs 2500 | monthly 7500 | yearly 30000
  // USD: 1 CV 15   | 3 CVs 25   | monthly 75   | yearly 200
  single_price: '1500', pack3_price: '2500', monthly_price: '7500', yearly_price: '30000',
  single_price_usd: '15', pack3_price_usd: '25', monthly_price_usd: '75', yearly_price_usd: '200',
  // Legacy keys kept for existing admin screens / old payments
  premium_price: '2500', starter_credits: '3', extra_price: '1500', lifetime_price: '30000', lifetime_daily_cap: '20',
  till_number: process.env.TILL_NUMBER || '',
  payment_instructions: '1. Open M-PESA\n2. Select Lipa na M-PESA\n3. Select Buy Goods and Services\n4. Enter the CV TOSHA Till Number shown above\n5. Enter the exact amount for your chosen plan\n6. Complete payment\n7. Enter your M-PESA transaction code below',
  payment_verification: 'manual', support_email: process.env.SUPPORT_EMAIL || '', whatsapp: '',
  free_cv_policy: 'lifetime_one', max_cv_pages: '3',
  ai_provider: process.env.AI_PROVIDER || 'anthropic', ai_model: process.env.AI_MODEL || 'claude-sonnet-5-5',
  file_storage: 'rendered on demand', watermark_premium: 'false', docx_free: 'false', ai_free_access: 'false', payments_enabled: 'false',
  require_email_verification: process.env.REQUIRE_EMAIL_VERIFICATION || 'false', max_photo_kb: '800',
  admin_notify_email: process.env.ADMIN_NOTIFY_EMAIL || '', other_methods: '[]', terms: '', privacy: '', testimonials: '[]', social_links: '{}', logo_url: ''
};
let cache = null, at = 0;
async function settings(force) {
  if (!force && cache && Date.now() - at < 10000) return cache;
  const o = { ...DEFAULTS };
  (await q('select key,value from settings')).rows.forEach(r => { o[r.key] = r.value; });
  cache = o; at = Date.now(); return o;
}
async function setSettings(obj) {
  for (const k of Object.keys(DEFAULTS)) {
    if (obj[k] === undefined) continue;
    await q('insert into settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value', [k, String(obj[k]).slice(0, 20000)]);
  }
  cache = null;
}
module.exports = { settings, setSettings, DEFAULTS };
