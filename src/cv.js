const KEYS = ['personal', 'target', 'summary', 'objective', 'experience', 'education', 'skills', 'certifications', 'achievements', 'languages', 'references', 'options', 'template', 'targetCountry', 'coverLetter'];
function clean(v, d = 0) {
  if (typeof v === 'string') return v.slice(0, 12000);
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return d > 2 ? [] : v.slice(0, 40).map(x => clean(x, d + 1));
  if (v && typeof v === 'object') {
    if (d > 3) return {};
    const o = {};
    for (const k of Object.keys(v).slice(0, 60)) if (/^\w+$/.test(k)) o[k] = clean(v[k], d + 1);
    return o;
  }
  return '';
}
function sanitizeCv(raw, maxPhotoKB = 800) {
  const o = {};
  for (const k of KEYS) if (raw && raw[k] !== undefined) o[k] = clean(raw[k]);
  if (raw && typeof raw.photo === 'string' && raw.photo.length < maxPhotoKB * 1400) {
    const m = raw.photo.match(/^data:image\/(jpeg|png);base64,/);
    if (m && /^[A-Za-z0-9+/]+={0,2}$/.test(raw.photo.slice(m[0].length))) {
      const b = Buffer.from(raw.photo.slice(m[0].length), 'base64');
      const jpg = b[0] === 0xff && b[1] === 0xd8, png = b[0] === 0x89 && b[1] === 0x50;
      if ((m[1] === 'jpeg' && jpg) || (m[1] === 'png' && png)) o.photo = raw.photo;
    }
  }
  return o;
}
function blankCv(user, country) {
  const parts = String(user.name || '').trim().split(/\s+/);
  return {
    personal: { firstName: parts[0] || '', middleName: '', lastName: parts.slice(1).join(' '), professionalName: '', email: user.email || '', phone: user.phone || '', country: '', city: '', address: '', linkedin: '', portfolio: '', github: '', website: '', title: '', dob: '', nationality: '', gender: '', drivingLicence: '' },
    target: { job: '', industry: '', company: '', years: '', jobDescription: '' },
    summary: '', objective: '', experience: [], education: [], skills: [], certifications: [], achievements: [], languages: [], references: [],
    options: { referencesMode: '', includePhoto: false, consent: true, consentText: '' },
    photo: '', template: 'ats-classic', targetCountry: country
  };
}
function fileName(cv, rules, country, ext) {
  const p = cv.personal || {};
  const safe = s => String(s || '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const base = [safe(p.firstName), safe(p.lastName)].filter(Boolean).join('_') || 'My';
  const global = ['international', 'remote', 'academic'].includes(country.slug);
  const word = /resume/i.test(rules.terminology || '') ? 'Resume' : 'CV';
  return `${base}${global ? '' : '_' + safe(country.name)}_${word}.${ext}`;
}
module.exports = { sanitizeCv, blankCv, fileName };
