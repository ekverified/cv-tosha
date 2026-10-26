// Real-time push (Server-Sent Events). Users get billing updates instantly; admins get new-payment alerts.
const users = new Map(), admins = new Set();
function open(res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 4000\n\n');
}
function subscribeUser(uid, req, res) {
  open(res); if (!users.has(uid)) users.set(uid, new Set());
  const set = users.get(uid); while (set.size >= 5) { const old = set.values().next().value; set.delete(old); try { old.end(); } catch {} }
  set.add(res);
  req.on('close', () => { const s = users.get(uid); if (s) { s.delete(res); if (!s.size) users.delete(uid); } });
}
function subscribeAdmin(req, res) { open(res); while (admins.size >= 20) { const old = admins.values().next().value; admins.delete(old); try { old.end(); } catch {} } admins.add(res); req.on('close', () => admins.delete(res)); }
const send = (res, event, data) => { try { res.write(`event: ${event}\ndata: ${JSON.stringify(data || {})}\n\n`); } catch {} };
const emitUser = (uid, event, data) => { if (uid && users.has(uid)) users.get(uid).forEach(r => send(r, event, data)); };
const emitAdmins = (event, data) => admins.forEach(r => send(r, event, data));
setInterval(() => { users.forEach(s => s.forEach(r => { try { r.write(': ping\n\n'); } catch {} })); admins.forEach(r => { try { r.write(': ping\n\n'); } catch {} }); }, 25000).unref();
module.exports = { subscribeUser, subscribeAdmin, emitUser, emitAdmins };
