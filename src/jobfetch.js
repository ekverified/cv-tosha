// Safe job-advert importer: blocks private/internal addresses (SSRF), limits size/time/redirects, extracts JobPosting data or readable text.
const http = require('http'), https = require('https'), dns = require('dns'), net = require('net');
const { httpErr } = require('./security');
function isPrivate(ip) {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224; }
  if (net.isIPv6(ip)) { const x = ip.toLowerCase(); return x === '::' || x === '::1' || x.startsWith('::ffff:') || /^(fc|fd|fe[89ab]|ff)/.test(x); }
  return true;
}
function safeLookup(host, opts, cb) {
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some(a => isPrivate(a.address))) return cb(httpErr(400, 'That address is not allowed.'));
    if (opts && opts.all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}
function get(url, depth = 0) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(url); } catch { return reject(httpErr(400, 'Please enter a valid link starting with https://')); }
    if (!['http:', 'https:'].includes(u.protocol)) return reject(httpErr(400, 'Only http and https links are supported.'));
    if (u.username || u.password || (u.port && !['80', '443'].includes(u.port))) return reject(httpErr(400, 'That address is not allowed.'));
    const bare = u.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(bare) && isPrivate(bare)) return reject(httpErr(400, 'That address is not allowed.'));
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, { method: 'GET', timeout: 10000, lookup: safeLookup, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CVTOSHA/1.0)', Accept: 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity' } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume(); if (depth >= 3) return reject(httpErr(422, 'That link redirects too many times.'));
        let next; try { next = new URL(res.headers.location, u).toString(); } catch { return reject(httpErr(422, 'That link could not be followed.')); }
        return resolve(get(next, depth + 1));
      }
      if (res.statusCode >= 400) { res.resume(); return reject(httpErr(422, `The job site did not allow access (status ${res.statusCode}). Please paste the job description text instead.`)); }
      if (!/text\/(html|plain)|xhtml/i.test(res.headers['content-type'] || '')) { res.resume(); return reject(httpErr(422, 'That link is not a web page. Please paste the job description text instead.')); }
      const chunks = []; let size = 0;
      res.on('data', d => { size += d.length; if (size > 1.5e6) { req.destroy(); reject(httpErr(422, 'That page is too large to read.')); } else chunks.push(d); });
      res.on('end', () => resolve({ html: Buffer.concat(chunks).toString('utf8'), url: u.toString() }));
      res.on('error', () => reject(httpErr(422, 'We could not read that page.')));
    });
    req.on('timeout', () => { req.destroy(); reject(httpErr(422, 'The job site took too long to respond.')); });
    req.on('error', e => reject(e.status ? e : httpErr(422, 'We could not open that link. Please paste the job description text instead.')));
    req.end();
  });
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ndash: '-', mdash: '-', bull: '-' };
const decode = s => s.replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff))).replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
function strip(h) {
  return decode(String(h || '').replace(/<(script|style|noscript|svg|nav|header|footer|form|aside)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<\/(p|div|li|h[1-6]|tr|ul|ol|section)>|<br\s*\/?>/gi, '\n').replace(/<li[^>]*>/gi, '- ').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function jobPostings(html) {
  const found = [], re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi; let m;
  const walk = n => { if (!n) return; if (Array.isArray(n)) return n.forEach(walk); if (typeof n !== 'object') return; const t = [].concat(n['@type'] || []); if (t.includes('JobPosting')) found.push(n); if (n['@graph']) walk(n['@graph']); };
  while ((m = re.exec(html))) { try { walk(JSON.parse(m[1].trim())); } catch {} }
  return found;
}
function extractJob(html) {
  const jp = jobPostings(html)[0];
  const meta = n => { const r = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + n + '["\'][^>]+content=["\']([^"\']*)["\']', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + n + '["\']', 'i')); return r ? decode(r[1]) : ''; };
  if (jp) {
    const org = jp.hiringOrganization; const parts = [jp.description, jp.responsibilities && 'Responsibilities: ' + jp.responsibilities, jp.qualifications && 'Qualifications: ' + jp.qualifications, jp.skills && 'Skills: ' + (Array.isArray(jp.skills) ? jp.skills.join(', ') : jp.skills), jp.experienceRequirements && 'Experience: ' + (typeof jp.experienceRequirements === 'string' ? jp.experienceRequirements : ''), jp.educationRequirements && 'Education: ' + (typeof jp.educationRequirements === 'string' ? jp.educationRequirements : '')].filter(Boolean);
    const text = strip(parts.join('\n\n'));
    if (text.length > 150) return { title: decode(String(jp.title || '')), company: decode(String((org && (org.name || org)) || '')), text: text.slice(0, 12000) };
  }
  const main = (html.match(/<main[\s\S]*?<\/main>/i) || html.match(/<article[\s\S]*?<\/article>/i) || [html])[0];
  const text = strip(main), title = meta('og:title') || decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ''])[1]).trim();
  return { title: title.slice(0, 150), company: meta('og:site_name').slice(0, 100), text: text.slice(0, 12000) };
}
async function fetchJob(url) {
  const { html } = await get(url);
  const j = extractJob(html);
  if (j.text.length < 200) throw httpErr(422, 'We could not read the job details from that page. Many job sites need a login or load content with JavaScript. Please copy the job description and paste it instead.');
  return j;
}
module.exports = { fetchJob, extractJob, isPrivate, strip };
