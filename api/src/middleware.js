const jwt = require('jsonwebtoken');
const db = require('./db');

function auth(req, res, next) {
  const token = req.cookies?.[process.env.COOKIE_NAME || 'donxdev_session'];
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try { req.user = jwt.verify(token, process.env.JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'Session expired' }); }
}
function requireRole(...roles) {
  return (req, res, next) => roles.includes(req.user?.role)
    ? next() : res.status(403).json({ error: 'Insufficient permissions' });
}
function bridgeOnly(req, res, next) {
  const supplied = req.get('x-donxdev-bridge-key') || '';
  const expected = process.env.BRIDGE_API_KEY || '';
  if (!expected || supplied.length !== expected.length ||
      !require('crypto').timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return res.status(401).json({ error: 'Invalid bridge credentials' });
  }
  next();
}
async function audit(userId, action, target, details = {}) {
  await db.execute('INSERT INTO audit_logs (actor_user_id, action, target, details) VALUES (?,?,?,?)',
    [userId || null, action, target || null, JSON.stringify(details)]);
}
module.exports = { auth, requireRole, bridgeOnly, audit };
