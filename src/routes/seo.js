// Server-rendered, crawlable pages with real URLs (the app itself uses #/ routes, which search engines do not index).
const express = require('express');
const fs = require('fs');
const path = require('path');
const { allCountries } = require('../rules');
const { settings } = require('../settings');
const { q } = require('../db');
const { h } = require('../security');
const indexnow = require('../indexnow');
const r = express.Router();
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BUILD = (process.env.RENDER_GIT_COMMIT || '').slice(0, 8) || Date.now().toString(36);
const base = req => process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const STATIC_URLS = ['/', '/pricing', '/how-it-works', '/countries', '/templates', '/privacy', '/terms', '/cookies'];

const FAQ = P => [
  ['Is the free CV really free?', 'Yes. Every account gets one free CV for life. It uses your target country\'s conventions and carries a small "Created with CV TOSHA" footer.'],
  ['How much do Bronze and Gold cost?', `Bronze is ${P.cur} ${P.starter} for ${P.credits} Premium CVs, then ${P.cur} ${P.extra} for each extra CV. Gold is ${P.cur} ${P.gold} once for unlimited Premium CVs for life, with a fair-use limit of ${P.cap} per day.`],
  ['How do I pay?', 'Pay by M-PESA. You can approve a payment prompt on your phone, or pay to our Till Number and enter your transaction code. Your plan is activated once the payment is confirmed.'],
  ['Does CV TOSHA guarantee a job?', 'No. CV TOSHA helps you create a professionally structured CV tailored to your selected market. It does not guarantee interviews or employment.'],
  ['Does the AI invent experience?', 'No. The AI only rewrites what you provide. It is instructed never to invent employers, qualifications, achievements or numbers, and you choose which suggestions to apply.'],
  ['Can I delete my data?', 'Yes. You can export your data, delete your CV data, or delete your account from your dashboard.']
];
const prices = async () => { const s = await settings(); return { cur: s.currency, starter: +s.premium_price, credits: +s.starter_credits, extra: +s.extra_price, gold: +s.lifetime_price, cap: +s.lifetime_daily_cap }; };
const offers = (P, url) => [{ '@type': 'Offer', name: 'Basic', price: 0, priceCurrency: P.cur, url }, { '@type': 'Offer', name: `Bronze (${P.credits} Premium CVs)`, price: P.starter, priceCurrency: P.cur, url }, { '@type': 'Offer', name: 'Gold (lifetime, unlimited CVs)', price: P.gold, priceCurrency: P.cur, url }];
const faqLd = list => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: list.map(([q2, a]) => ({ '@type': 'Question', name: q2, acceptedAnswer: { '@type': 'Answer', text: a } })) });

function layout(req, { p, title, desc, h1, body, schema = [], noindex }) {
  const b = base(req), url = b + p;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">${noindex ? '<meta name="robots" content="noindex">' : ''}<meta name="theme-color" content="#0a6b4a"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="manifest" href="/manifest.json"><meta property="og:type" content="website"><meta property="og:site_name" content="CV TOSHA"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${b}/og.png"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="/styles.css?v=${BUILD}">${schema.map(ld).join('')}</head><body>
<header class="top"><a class="brand" href="/">CV <span>TOSHA</span></a><nav style="display:flex"><a href="/#/create">Create CV</a><a href="/templates">Templates</a><a href="/pricing">Pricing</a><a href="/countries">Countries</a><a href="/how-it-works">How It Works</a><a href="/#/login">Login</a><a class="btn sm" href="/#/register">Register</a></nav></header>
<main class="wrap seo"><h1>${esc(h1)}</h1>${body}</main>
<footer><div class="wrap"><div><b style="color:#fff">CV TOSHA</b><p>Your CV. Your Country. Your Opportunity.</p><small>CV TOSHA helps you create a professionally structured CV tailored to your selected market. It does not guarantee interviews or employment.</small></div><div><a href="/pricing">Pricing</a><a href="/countries">Countries</a><a href="/templates">Templates</a><a href="/#/support">Support</a></div><div><a href="/privacy">Privacy Policy</a><a href="/terms">Terms &amp; Conditions</a><a href="/cookies">Cookie Policy</a></div></div></footer></body></html>`;
}
const cta = '<p><a class="btn gold" href="/#/create">CREATE MY CV</a> <a class="btn ghost" href="/pricing">See pricing</a></p>';
const faqHtml = list => list.map(([a, b]) => `<details><summary>${esc(a)}</summary><p>${esc(b)}</p></details>`).join('');
const steps = [['Enter your details', 'Tell us about your education, experience and skills. Skill suggestions are based on your qualifications and past jobs, and you confirm each one.'], ['Choose your destination', 'Select the country or region where you want to work.'], ['Tailor your CV', 'Paste a job advert or link. CV TOSHA matches keywords, proofreads your CV and adapts the layout to your target market.'], ['Download', 'Download a professional CV as PDF, plus DOCX and a cover letter on Bronze and Gold.']];
const stepsHtml = '<ol>' + steps.map(s => `<li><b>${esc(s[0])}.</b> ${esc(s[1])}</li>`).join('') + '</ol>';

async function pageFor(req, name) {
  const P = await prices(), b = base(req), F = FAQ(P), cs = (await allCountries()).filter(c => c.active);
  const app = { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'CV TOSHA', url: b, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', description: 'Country-tailored, ATS-friendly CV builder.', offers: offers(P, b + '/pricing') };
  const region = {}; cs.forEach(c => (region[c.region] = region[c.region] || []).push(c));
  const plans = `<div class="grid g3"><div class="card"><h3>Basic: free</h3><p>1 CV for life, country formatting, free draft summary, skill suggestions, job keyword matching, ATS and proofreading checks, PDF download.</p></div><div class="card"><h3>Bronze: ${esc(P.cur)} ${P.starter}</h3><p>${P.credits} Premium CVs, then ${esc(P.cur)} ${P.extra} per extra CV. AI summary, AI CV Coach, job tailoring, cover letter, all templates, PDF and DOCX.</p></div><div class="card"><h3>Gold: ${esc(P.cur)} ${P.gold}</h3><p>One payment for unlimited Premium CVs for life (fair use ${P.cap} per day). Everything in Bronze.</p></div></div>`;
  const legal = (title, html) => ({ title: `${title} | CV TOSHA`, desc: `${title} for CV TOSHA, the country-tailored CV builder.`, h1: title, body: html });
  switch (name) {
    case 'pricing': return { p: '/pricing', title: `Pricing: Free, Bronze ${P.cur} ${P.starter}, Gold ${P.cur} ${P.gold} | CV TOSHA`, desc: `Create one CV free. Bronze gives ${P.credits} Premium CVs for ${P.cur} ${P.starter}. Gold is ${P.cur} ${P.gold} once for unlimited CVs. Pay by M-PESA.`, h1: 'CV TOSHA pricing', body: plans + cta + '<h2>Questions</h2>' + faqHtml(F), schema: [app, faqLd(F)] };
    case 'how-it-works': return { p: '/how-it-works', title: 'How CV TOSHA works: build a country-tailored CV | CV TOSHA', desc: 'Enter your details, choose your destination country, tailor to the job advert and download an ATS-friendly CV as PDF.', h1: 'How CV TOSHA works', body: stepsHtml + cta, schema: [{ '@context': 'https://schema.org', '@type': 'HowTo', name: 'How to create a country-tailored CV with CV TOSHA', step: steps.map(s => ({ '@type': 'HowToStep', name: s[0], text: s[1] })) }] };
    case 'countries': return { p: '/countries', title: 'CV and resume formats by country | CV TOSHA', desc: `CV and resume conventions for ${cs.length} countries and regions: length, photo, dates, personal details and section order.`, h1: 'CV and resume formats by country', body: '<p>A US resume, a UK CV, a German Lebenslauf and a Kenyan CV are different documents. Choose your destination for its conventions.</p>' + Object.entries(region).map(([rg, l]) => `<h2>${esc(rg)}</h2><ul>${l.map(c => `<li><a href="/cv-maker/${c.slug}">${esc(c.name)} ${/resume/i.test(c.rules.terminology) ? 'resume' : 'CV'} maker</a></li>`).join('')}</ul>`).join('') + cta, schema: [] };
    case 'templates': {
      const t = (await q('select id,name,category,ats_compatible,premium_only from templates where active order by premium_only,name')).rows;
      return { p: '/templates', title: 'ATS-friendly CV templates | CV TOSHA', desc: `${t.length} clean, single-column CV templates. Free and premium designs for every country.`, h1: 'CV templates', body: '<p>Every template is single-column text with no tables or images in the content, so applicant tracking systems can read it. Live previews are in the app.</p><div class="grid g4">' + t.map(x => `<div class="card"><div class="tfix"><iframe loading="lazy" sandbox title="${esc(x.name)} sample CV" tabindex="-1" src="/api/sample?tpl=${esc(x.id)}"></iframe></div><b>${esc(x.name)}</b><div class="muted">${esc(x.category)}: ${x.premium_only ? 'Bronze or Gold' : 'Free'}${x.ats_compatible ? ', ATS-friendly' : ''}</div></div>`).join('') + '</div>' + cta, schema: [] };
    }
    case 'privacy': return { p: '/privacy', ...legal('Privacy Policy', '<p>CV TOSHA collects the information you enter (account details and CV content) only to create and store your CVs. We do not sell your CV data and we do not use it to train AI models unless you explicitly consent.</p><p>When you use AI features, the relevant CV text is sent to our AI provider to produce the result. Passwords are stored hashed. To prevent abuse of the free CV we store hashed IP and device identifiers.</p><p>You can export your data, delete your CV data or delete your account at any time from My CV TOSHA, or contact support. Payment records and hashed abuse-prevention records may be retained as needed for accounting and fraud prevention.</p>') };
    case 'terms': return { p: '/terms', ...legal('Terms &amp; Conditions'.replace('&amp;', '&'), `<p>CV TOSHA helps you create a professionally structured CV tailored to your selected market. It does not guarantee interviews or employment.</p><p>You are responsible for the accuracy of your information and must not claim qualifications, skills or experience you do not have. Suggestions and AI rewrites are drafts you must review.</p><p>One free CV is available per person for life. Bronze is ${esc(P.cur)} ${P.starter} for ${P.credits} Premium CVs, each extra Premium CV is ${esc(P.cur)} ${P.extra}, and Gold is ${esc(P.cur)} ${P.gold} for unlimited CVs (fair use ${P.cap} per day). Payments are non-refundable once a Premium CV has been generated, except where required by law.</p>`) };
    case 'cookies': return { p: '/cookies', ...legal('Cookie Policy', '<p>Essential cookies keep you signed in and help prevent repeated claims of the free CV. With your consent we also load Microsoft Clarity, an analytics tool that records anonymous usage to help us fix confusing screens. If you choose essential only, it is not loaded. Forms that contain personal CV details are masked.</p>') };
    default: return null;
  }
}
for (const n of ['pricing', 'how-it-works', 'countries', 'templates', 'privacy', 'terms', 'cookies']) r.get('/' + n, h(async (req, res) => res.type('html').send(layout(req, await pageFor(req, n)))));

r.get('/cv-maker/:slug', h(async (req, res, next) => {
  const c = (await allCountries()).find(x => x.slug === req.params.slug && x.active); if (!c) return next();
  const ru = c.rules, b = base(req), term = /resume/i.test(ru.terminology) ? 'resume' : 'CV', T = term === 'CV' ? 'CV' : 'Resume';
  const photo = ru.photo === 'no' ? 'A photo is not recommended. Leave it off.' : 'A photo is optional. Include one only if you want to and it is customary for the employer.';
  const personal = (ru.personal || []).length ? `Optional personal details used in this market: ${ru.personal.map(k => ({ dob: 'date of birth', nationality: 'nationality', gender: 'gender', drivingLicence: 'driving licence' }[k] || k)).join(', ')}. Include only what you are comfortable sharing.` : 'Do not include date of birth, nationality, gender or marital status.';
  const refs = { show: 'List two or three referees with their contact details.', request: 'You can write "References available upon request".', omit: 'Do not list references on the document. Provide them when asked.' }[ru.references] || '';
  const titles = { summary: 'Professional summary', objective: 'Career objective', experience: 'Work experience', education: 'Education', certifications: 'Certifications', skills: 'Skills', languages: 'Languages', achievements: 'Achievements', memberships: 'Professional memberships', publications: 'Publications', references: 'References', consent: 'Data consent', ...(ru.titles || {}) };
  const order = (ru.sectionOrder || []).filter(k => titles[k]);
  const faq = [[`How long should a ${c.name} ${term} be?`, `Typically ${ru.length}.`], [`Should I put a photo on a ${c.name} ${term}?`, photo], [`What date format should I use?`, `Use ${ru.dateFormat}, for example ${ru.dateFormat === 'MM/YYYY' ? '03/2024' : 'Mar 2024'}.`], [`Do I list references on a ${c.name} ${term}?`, refs], [`Which personal details belong on a ${c.name} ${term}?`, personal]].filter(x => x[1]);
  const title = `${c.name} ${T} Maker: ATS-Friendly ${T} Builder | CV TOSHA`, desc = `Build a ${c.name} ${term} that follows local conventions: length, photo, dates, personal details and section order. One free CV. Pay by M-PESA.`;
  const body = `<p class="lead">Your CV. Your Country. Your Opportunity.</p><p>Employers in ${esc(c.name)} expect a ${term} that follows local conventions. CV TOSHA applies them for you and checks your ${term} for ATS keywords and mistakes.</p>${cta}<h2>${esc(c.name)} ${term} at a glance</h2><div class="tw card"><table><tbody><tr><th>Document name</th><td>${esc(ru.terminology)}</td></tr><tr><th>Length</th><td>${esc(ru.length)}</td></tr><tr><th>Photo</th><td>${esc(photo)}</td></tr><tr><th>Date format</th><td>${esc(ru.dateFormat)}</td></tr><tr><th>Personal details</th><td>${esc(personal)}</td></tr><tr><th>References</th><td>${esc(refs)}</td></tr>${ru.consent ? '<tr><th>Data consent clause</th><td>Customary. You can edit or remove it.</td></tr>' : ''}</tbody></table></div><h2>Sections, in the order we use</h2><ol>${order.map(k => `<li>${esc(titles[k])}</li>`).join('')}</ol>${(ru.notes || []).length ? `<h2>Tips</h2><ul>${ru.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}<h2>Questions about the ${esc(c.name)} ${term}</h2>${faqHtml(faq)}<p class="muted">These are general guidelines. Employers and industries vary, so always follow the instructions in a job advert. CV TOSHA does not guarantee interviews or employment.</p>${cta}<p><a href="/countries">All countries and regions</a></p>`;
  const schema = [faqLd(faq), { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: b + '/' }, { '@type': 'ListItem', position: 2, name: 'Countries', item: b + '/countries' }, { '@type': 'ListItem', position: 3, name: `${c.name} ${T} Maker`, item: `${b}/cv-maker/${c.slug}` }] }];
  res.type('html').send(layout(req, { p: '/cv-maker/' + c.slug, title, desc, h1: `${c.name} ${T} Maker`, body, schema }));
}));

// Home page: the app shell with real content, meta tags and structured data injected so crawlers see more than "Loading"
let indexHtml = null;
const rawIndex = () => indexHtml || (indexHtml = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'index.html'), 'utf8'));
const versioned = html => html.replace(/(src|href)="(app\.js|wizard\.js|admin\.js|styles\.css)"/g, `$1="/$2?v=${BUILD}"`).replace(/href="(manifest\.json|icon\.svg)"/g, 'href="/$1"');
async function serveHome(req, res) {
  const P = await prices(), b = base(req), F = FAQ(P), cs = (await allCountries()).filter(c => c.active);
  const title = 'CV TOSHA: Country-Tailored, ATS-Friendly CV Builder', desc = 'Create a CV that fits your destination. Country-specific formatting, ATS keyword matching, skill suggestions, AI writing and cover letters. One free CV. Pay by M-PESA.';
  const org = { '@context': 'https://schema.org', '@type': 'Organization', name: 'CV TOSHA', url: b, logo: `${b}/icon.svg` };
  const site = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'CV TOSHA', url: b };
  const app = { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'CV TOSHA', url: b, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', description: desc, offers: offers(P, b + '/pricing') };
  const head = `<link rel="canonical" href="${esc(b)}/"><meta property="og:type" content="website"><meta property="og:site_name" content="CV TOSHA"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(b)}/"><meta property="og:image" content="${b}/og.png"><meta name="twitter:card" content="summary_large_image">${[org, site, app, faqLd(F)].map(ld).join('')}`;
  const body = `<section class="wrap"><h1>Create a CV that fits your destination</h1><p class="lead">Build a professional, ATS-friendly CV tailored to the country or region where you want to work. Get skill suggestions from your education and past jobs, match your CV to a job advert, and download a clean PDF.</p><p><a class="btn gold" href="#/create">CREATE MY CV</a></p><h2>How it works</h2>${stepsHtml}<h2>CV formats by country</h2><p>${cs.map(c => `<a href="/cv-maker/${c.slug}">${esc(c.name)}</a>`).join(' | ')}</p><h2>Pricing</h2><p>Basic is free for one CV. Bronze is ${esc(P.cur)} ${P.starter} for ${P.credits} CVs. Gold is ${esc(P.cur)} ${P.gold} for unlimited CVs. <a href="/pricing">See pricing</a>.</p><h2>FAQ</h2>${faqHtml(F)}</section>`;
  const html = versioned(rawIndex()).replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`).replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}">`).replace('</head>', head + '</head>').replace(/<p class="wrap muted">Loading CV TOSHA\.\.\.<\/p>/, body);
  res.set('Cache-Control', 'no-cache').type('html').send(html);
}
r.get(['/', '/index.html'], h(serveHome));

const allUrls = async req => { const b = base(req); return [...STATIC_URLS.map(u => b + u), ...(await allCountries()).filter(c => c.active).map(c => `${b}/cv-maker/${c.slug}`)]; };
r.get('/sitemap.xml', h(async (req, res) => { const d = new Date().toISOString().slice(0, 10); res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${(await allUrls(req)).map(u => `<url><loc>${esc(u)}</loc><lastmod>${d}</lastmod></url>`).join('')}</urlset>`); }));
r.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${base(req)}/sitemap.xml\n`));
r.get('/.well-known/security.txt', (req, res) => res.type('text').send(`Contact: mailto:${process.env.SUPPORT_EMAIL || 'info@cv-tosha.com'}\nExpires: ${new Date(Date.now() + 365 * 864e5).toISOString()}\nPreferred-Languages: en\nCanonical: ${base(req)}/.well-known/security.txt\n`));
r.get('/:key.txt', (req, res, next) => process.env.INDEXNOW_KEY && req.params.key === process.env.INDEXNOW_KEY ? res.type('text').send(process.env.INDEXNOW_KEY) : next());
r.pingIndexNow = async req => indexnow.submit(await allUrls(req));
r.allUrls = allUrls;
r.notFound = (req, res) => res.status(404).type('html').send(layout(req, { p: req.path, title: 'Page not found | CV TOSHA', desc: 'This page does not exist.', h1: 'Page not found', body: '<p><a class="btn" href="/">Go to the home page</a></p>', noindex: true }));
module.exports = r;
