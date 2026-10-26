// Country CV rules engine: code-defined defaults are seeded into the DB, then admins can edit them (Admin > Countries).
const { q } = require('./db');
const ORDER = ['summary', 'objective', 'experience', 'education', 'certifications', 'skills', 'languages', 'achievements', 'memberships', 'publications', 'references', 'consent'];
const BASE = { terminology: 'CV', length: '1-2 pages', photo: 'no', dateFormat: 'MMM YYYY', personal: [], titles: {}, sectionOrder: ORDER, references: 'request', consent: null, showAddress: false, notes: [] };
const GDPR = 'I hereby consent to the processing of my personal data for the purpose of recruitment in accordance with applicable data protection regulations (GDPR).';
const F = {};
F.us = { terminology: 'Resume', length: '1-2 pages', references: 'omit', sectionOrder: ['summary', 'skills', 'experience', 'education', 'certifications', 'achievements', 'languages', 'memberships'], notes: ['Called a Resume. No photo, age, marital status or religion.', 'Lead with measurable achievements and keywords from the job ad.', 'References are normally supplied later, not listed.'] };
F.canada = { ...F.us, notes: ['Called a Resume. No photo, age or marital status.', 'Achievement-focused bullets and a strong skills section.', 'Bilingual (English/French) skills are valuable; list them under Languages.'] };
F.uk = { terminology: 'CV', length: '2 pages', titles: { summary: 'Professional Profile', experience: 'Employment History' }, sectionOrder: ['summary', 'experience', 'education', 'certifications', 'skills', 'languages', 'achievements', 'memberships', 'references'], notes: ['Two pages is the norm.', 'No photo, date of birth or marital status.'] };
F.oceania = { terminology: 'CV', length: '2-3 pages', titles: { references: 'Referees', summary: 'Career Summary' }, sectionOrder: ['summary', 'skills', 'experience', 'education', 'certifications', 'achievements', 'languages', 'memberships', 'references'], notes: ['No photo or personal details.', 'Two referees are often expected; list them or state availability on request.'] };
F.germany = { terminology: 'CV (Lebenslauf)', length: '1-2 pages', photo: 'optional', dateFormat: 'MM/YYYY', personal: ['dob', 'nationality'], showAddress: true, sectionOrder: ['summary', 'experience', 'education', 'skills', 'languages', 'certifications', 'achievements', 'memberships', 'references'], titles: { summary: 'Professional Profile' }, notes: ['Tabular, chronological format with exact months.', 'A photo is optional. Date of birth and nationality are customary but optional.'] };
F.poland = { terminology: 'CV', length: '1-2 pages', photo: 'optional', dateFormat: 'MM/YYYY', titles: { summary: 'Personal Profile' }, consent: GDPR, notes: ['A recruitment data-processing consent clause is customary. You can edit or remove it.', 'A photo is optional.'] };
F.europe = { terminology: 'CV', length: '2 pages', photo: 'optional', dateFormat: 'MM/YYYY', personal: ['nationality'], showAddress: true, consent: null, notes: ['Europass-style structure with clear dates.', 'A photo is optional and varies by country.'] };
F.kenya = { terminology: 'CV', length: '2-3 pages', photo: 'optional', personal: ['nationality', 'drivingLicence', 'dob'], references: 'show', titles: { references: 'Referees' }, sectionOrder: ['summary', 'objective', 'experience', 'education', 'certifications', 'skills', 'languages', 'memberships', 'achievements', 'references'], notes: ['Referees (usually 2 to 3) are expected.', 'Photo, nationality and driving licence are optional. Only add what you are comfortable sharing.'] };
F.africa = { ...F.kenya, length: '2-3 pages', personal: ['nationality', 'drivingLicence'], notes: ['Referees are commonly expected.', 'Photo and nationality are optional.'] };
F.gulf = { terminology: 'CV', length: '2 pages', photo: 'optional', personal: ['nationality', 'dob', 'drivingLicence'], references: 'request', notes: ['Nationality and driving licence are commonly requested.', 'Include current location and notice period in your cover note.'] };
F.asia = { terminology: 'CV', length: '2 pages', photo: 'optional', personal: ['nationality'], notes: ['Conventions vary by country and industry; keep it factual and concise.'] };
F.international = { terminology: 'CV', length: '2 pages', titles: { skills: 'Core Competencies' }, sectionOrder: ['summary', 'skills', 'experience', 'achievements', 'education', 'certifications', 'languages', 'memberships'], notes: ['Internationally acceptable, ATS-friendly layout. No photo or sensitive personal data.'] };
F.remote = { ...F.international, titles: { skills: 'Core Competencies' }, notes: ['Highlight remote tools, time-zone overlap and portfolio links.'] };
F.academic = { terminology: 'Academic CV', length: '2-5 pages', references: 'show', sectionOrder: ['summary', 'education', 'experience', 'publications', 'achievements', 'certifications', 'skills', 'languages', 'memberships', 'references'], titles: { experience: 'Academic and Professional Experience', achievements: 'Awards and Grants' }, notes: ['Longer format. Add publications under Achievements with type Publication.'] };

const LIST = [
  ['kenya', 'Kenya', 'Africa', 'kenya'], ['uganda', 'Uganda', 'Africa', 'kenya'], ['tanzania', 'Tanzania', 'Africa', 'kenya'], ['rwanda', 'Rwanda', 'Africa', 'kenya'], ['ethiopia', 'Ethiopia', 'Africa', 'kenya'],
  ['east-africa', 'East Africa', 'Africa', 'kenya'], ['africa', 'Africa (general)', 'Africa', 'africa'],
  ['south-africa', 'South Africa', 'Africa', 'africa'], ['nigeria', 'Nigeria', 'Africa', 'africa'], ['ghana', 'Ghana', 'Africa', 'africa'], ['zambia', 'Zambia', 'Africa', 'africa'], ['botswana', 'Botswana', 'Africa', 'africa'], ['namibia', 'Namibia', 'Africa', 'africa'],
  ['usa', 'USA', 'North America', 'us'], ['canada', 'Canada', 'North America', 'canada'],
  ['uk', 'United Kingdom', 'Europe', 'uk'], ['ireland', 'Ireland', 'Europe', 'uk'], ['germany', 'Germany', 'Europe', 'germany'], ['austria', 'Austria', 'Europe', 'germany'], ['switzerland', 'Switzerland', 'Europe', 'germany'],
  ['poland', 'Poland', 'Europe', 'poland'], ['netherlands', 'Netherlands', 'Europe', 'europe'], ['france', 'France', 'Europe', 'europe'], ['belgium', 'Belgium', 'Europe', 'europe'], ['sweden', 'Sweden', 'Europe', 'europe'], ['norway', 'Norway', 'Europe', 'europe'], ['denmark', 'Denmark', 'Europe', 'europe'], ['finland', 'Finland', 'Europe', 'europe'], ['italy', 'Italy', 'Europe', 'europe'], ['spain', 'Spain', 'Europe', 'europe'], ['portugal', 'Portugal', 'Europe', 'europe'], ['europe', 'Europe (general)', 'Europe', 'europe'],
  ['india', 'India', 'Asia', 'asia'], ['china', 'China', 'Asia', 'asia'], ['japan', 'Japan', 'Asia', 'asia'], ['south-korea', 'South Korea', 'Asia', 'asia'], ['singapore', 'Singapore', 'Asia', 'asia'], ['malaysia', 'Malaysia', 'Asia', 'asia'], ['philippines', 'Philippines', 'Asia', 'asia'], ['asia', 'Asia (general)', 'Asia', 'asia'],
  ['uae', 'UAE', 'Asia', 'gulf'], ['saudi-arabia', 'Saudi Arabia', 'Asia', 'gulf'], ['qatar', 'Qatar', 'Asia', 'gulf'], ['middle-east', 'Middle East / Gulf (general)', 'Asia', 'gulf'],
  ['australia', 'Australia', 'Oceania', 'oceania'], ['new-zealand', 'New Zealand', 'Oceania', 'oceania'],
  ['international', 'International CV', 'Global', 'international'], ['remote', 'Remote Jobs', 'Global', 'remote'], ['academic', 'Academic CV', 'Global', 'academic']
];
const defaults = () => LIST.map(([slug, name, region, fam]) => ({ slug, name, region, rules_json: { ...BASE, ...F[fam] } }));
async function seedCountries() {
  for (const c of defaults())
    await q('insert into countries(slug,name,region,rules_json) values($1,$2,$3,$4) on conflict(slug) do nothing', [c.slug, c.name, c.region, c.rules_json]);
}
let cache = null, at = 0;
async function allCountries(force) {
  if (!force && cache && Date.now() - at < 30000) return cache;
  cache = (await q('select slug,name,region,rules_json,active from countries order by region,name')).rows.map(r => ({ ...r, rules: { ...BASE, ...r.rules_json } }));
  at = Date.now(); return cache;
}
function clearRulesCache() { cache = null; }
async function getCountry(slug) {
  const all = await allCountries();
  return all.find(c => c.slug === slug) || all.find(c => c.slug === 'international') || { slug: 'international', name: 'International CV', region: 'Global', rules: { ...BASE, ...F.international } };
}
module.exports = { BASE, defaults, seedCountries, allCountries, getCountry, clearRulesCache };
