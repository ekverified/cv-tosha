function tokens(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9+#.\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
}
const STOP = new Set('the and for with from that this are was were been being have has had not but you your our their they them will can may should about into over under than then also only very just more most other some such any all each few both same'.split(' '));
function cvProfile(cv, country) {
  const skills = (cv.skills || []).map(s => s.name).filter(Boolean);
  const titles = (cv.experience || []).map(e => e.title).filter(Boolean);
  const job = (cv.target && cv.target.job) || '';
  const industry = (cv.target && cv.target.industry) || '';
  const bag = tokens([job, industry, skills.join(' '), titles.join(' '), (cv.summary || '').slice(0, 400)].join(' '));
  return { job, industry, skills, titles, country: country || cv.targetCountry || (cv.personal && cv.personal.country) || '', bag: new Set(bag) };
}
function scoreJob(profile, job) {
  const hay = tokens([job.title, job.organization, job.location, job.sector, job.level, job.description, job.requirements].join(' '));
  let hits = 0; const matched = [];
  for (const w of hay) { if (profile.bag.has(w)) { hits++; if (matched.length < 12 && !matched.includes(w)) matched.push(w); } }
  for (const sk of profile.skills) {
    const k = String(sk).toLowerCase();
    if (k.length > 2 && String(job.description || '').toLowerCase().includes(k)) hits += 2;
    if (k.length > 2 && String(job.requirements || '').toLowerCase().includes(k)) hits += 3;
  }
  if (profile.job) {
    const j = profile.job.toLowerCase();
    if (String(job.title || '').toLowerCase().includes(j.split(' ')[0])) hits += 4;
  }
  let countryBoost = 0;
  const jc = String(job.country || job.location || '').toLowerCase();
  const pc = String(profile.country || '').toLowerCase();
  if (pc && jc && (jc.includes(pc) || pc.includes(jc.split(',')[0].trim()))) countryBoost = 5;
  return { score: hits + countryBoost, matched };
}
function rankJobs(profile, jobs, limit = 20) {
  return jobs.map(j => {
    const r = scoreJob(profile, j);
    return { ...j, matchScore: r.score, matchedKeywords: r.matched };
  }).filter(j => j.matchScore > 0).sort((a, b) => b.matchScore - a.matchScore).slice(0, limit);
}
const SEED = [
  { title: 'Programme Associate', organization: 'UN agency (sample)', location: 'Nairobi, Kenya', country: 'kenya', sector: 'Programme', level: 'G-6 / Junior', description: 'Support programme coordination, reporting and partner follow-up.', requirements: 'Bachelor degree, 2 years experience, English, MS Office, stakeholder coordination', url: 'https://careers.un.org', source: 'sample' },
  { title: 'Monitoring & Evaluation Officer', organization: 'International NGO (sample)', location: 'Kampala, Uganda', country: 'uganda', sector: 'M&E', level: 'NO-B / Medior', description: 'Design indicators, manage data quality and evidence for decisions.', requirements: 'Degree social sciences, 3-5 years M&E, Excel, survey tools, English', url: '', source: 'sample' },
  { title: 'Humanitarian Affairs Officer', organization: 'OCHA-style role (sample)', location: 'Geneva / Remote', country: 'switzerland', sector: 'Humanitarian', level: 'P-3 / Medior', description: 'Coordinate inter-agency response and briefings.', requirements: 'Advanced degree, 5 years humanitarian coordination, English French preferred', url: 'https://careers.un.org', source: 'sample' },
  { title: 'Senior Project Manager', organization: 'Development partner (sample)', location: 'Nairobi, Kenya', country: 'kenya', sector: 'Project management', level: 'P-4 / Senior', description: 'Lead multi-year portfolio, budgets and donor reporting.', requirements: '7+ years project management, budget oversight, English', url: '', source: 'sample' },
  { title: 'ICT Support Assistant', organization: 'UN field mission (sample)', location: 'Multiple duty stations', country: 'international', sector: 'ICT', level: 'G-5 / Junior', description: 'User support, hardware inventory and troubleshooting.', requirements: 'IT diploma, 2 years support, ticketing systems', url: '', source: 'sample' },
  { title: 'Finance Officer', organization: 'NGO regional office (sample)', location: 'Dar es Salaam, Tanzania', country: 'tanzania', sector: 'Finance', level: 'NO-A', description: 'Accounts payable, reconciliations and grant compliance.', requirements: 'Accounting degree, 2-4 years, Excel', url: '', source: 'sample' },
  { title: 'Communications Specialist', organization: 'Multilateral organization (sample)', location: 'Addis Ababa, Ethiopia', country: 'ethiopia', sector: 'Communications', level: 'P-3', description: 'Content, media relations and advocacy products.', requirements: '5 years communications, English, digital media', url: '', source: 'sample' },
  { title: 'Data Analyst', organization: 'Research unit (sample)', location: 'Remote / Kenya', country: 'kenya', sector: 'Data', level: 'Medior', description: 'Datasets, dashboards and analytical briefs.', requirements: 'Statistics or CS, Python or R, SQL, visualisation', url: '', source: 'sample' }
];
module.exports = { cvProfile, scoreJob, rankJobs, SEED, tokens };
