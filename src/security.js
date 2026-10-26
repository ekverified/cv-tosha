const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const prod = process.env.NODE_ENV === 'production';
const SECRET = process.env.AUTH_SECRET || (() => {
  if (prod) throw new Error('AUTH_SECRET is required in production');
  return 'dev-only-secret-change-me';
})();
const hash = v => crypto.createHmac('sha256', SECRET).update(String(v || '')).digest('hex');
const cookieOpts = days => ({ httpOnly: true, sameSite: 'lax', secure: prod, maxAge: days * 864e5, path: '/' });
const httpErr = (status, message, extra) => Object.assign(new Error(message), { status, extra });
const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function signUser(id) { return jwt.sign({ k: 'u', id }, SECRET, { expiresIn: '30d' }); }
function signAdmin(a) { return jwt.sign({ k: 'a', id: a.id, role: a.role, email: a.email }, SECRET, { expiresIn: '1d' }); }

function userAuth(req, res, next) {
  try { const d = jwt.verify(req.cookies.tok, SECRET); if (d.k !== 'u') throw 0; req.uid = d.id; next(); }
  catch { res.status(401).json({ error: 'Please log in to continue.' }); }
}
function adminAuth(...roles) {
  return (req, res, next) => {
    try {
      const d = jwt.verify(req.cookies.atok, SECRET); if (d.k !== 'a') throw 0;
      if (roles.length && d.role !== 'super' && !roles.includes(d.role))
        return res.status(403).json({ error: 'You do not have permission for this action.' });
      req.admin = d; next();
    } catch { res.status(401).json({ error: 'Admin login required.' }); }
  };
}
// CSRF: SameSite=Lax cookies + a custom header that browsers will not send cross-site without CORS approval
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'cvtosha') return res.status(403).json({ error: 'Invalid request.' });
  next();
}
// Abuse-prevention signals: hashed IP, device cookie hash, light browser fingerprint hash
function clientInfo(req, res) {
  let dvc = req.cookies.dvc;
  if (!dvc || !/^[a-f0-9]{32}$/.test(dvc)) {
    dvc = crypto.randomBytes(16).toString('hex');
    res.cookie('dvc', dvc, { ...cookieOpts(730) });
  }
  return { ipHash: hash('ip:' + req.ip), deviceHash: hash('dvc:' + dvc), fpHash: req.get('x-fp') ? hash('fp:' + req.get('x-fp')) : null };
}
module.exports = { SECRET, hash, cookieOpts, httpErr, h, signUser, signAdmin, userAuth, adminAuth, csrf, clientInfo };
