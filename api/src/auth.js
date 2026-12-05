const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');
const router = express.Router();
const cookieName = () => process.env.COOKIE_NAME || 'donxdev_session';

function setSession(res, user) {
  const token = jwt.sign({ id: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET, { expiresIn: '12h', issuer: 'donxdev-api' });
  res.cookie(cookieName(), token, { httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', maxAge: 12 * 60 * 60 * 1000, path: '/' });
}
router.post('/register', async (req,res) => {
  try {
    const { email, password, username } = req.body || {};
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
        typeof password !== 'string' || password.length < 10 ||
        typeof username !== 'string' || username.trim().length < 2)
      return res.status(400).json({ error: 'Provide a valid email, username and password (10+ characters)' });
    const hash = await bcrypt.hash(password, 12);
    const [r] = await db.execute('INSERT INTO users(email,password_hash,username) VALUES(?,?,?)',
      [email.toLowerCase(), hash, username.trim().slice(0,80)]);
    setSession(res, { id:r.insertId, username:username.trim(), role:'user' });
    res.status(201).json({ ok:true });
  } catch(e) { res.status(e.code === 'ER_DUP_ENTRY' ? 409 : 500).json({ error:e.code === 'ER_DUP_ENTRY' ? 'Email already registered' : 'Registration failed' }); }
});
router.post('/login', async (req,res) => {
  const { email, password } = req.body || {};
  const [rows] = await db.execute('SELECT * FROM users WHERE email=? LIMIT 1', [String(email||'').toLowerCase()]);
  if (!rows.length || !rows[0].password_hash || !await bcrypt.compare(String(password||''), rows[0].password_hash))
    return res.status(401).json({ error:'Invalid email or password' });
  setSession(res, rows[0]); res.json({ ok:true });
});
router.post('/logout', (req,res) => { res.clearCookie(cookieName(), { path:'/' }); res.json({ok:true}); });
router.get('/me', async (req,res) => {
  const token = req.cookies?.[cookieName()];
  if (!token) return res.json({ user:null });
  try {
    const p = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await db.execute('SELECT id,email,username,discord_id,avatar,role FROM users WHERE id=?',[p.id]);
    res.json({user:rows[0] || null});
  } catch { res.clearCookie(cookieName(), {path:'/'}); res.json({user:null}); }
});

// Discord OAuth2: state cookie prevents login CSRF. No Discord bot token is exposed to the browser.
router.get('/discord', (req,res) => {
  const crypto = require('crypto'), state = crypto.randomBytes(24).toString('hex');
  res.cookie('discord_oauth_state', state, {httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',maxAge:300000});
  const q = new URLSearchParams({client_id:process.env.DISCORD_CLIENT_ID,redirect_uri:process.env.DISCORD_REDIRECT_URI,
    response_type:'code',scope:'identify email',state});
  res.redirect('https://discord.com/oauth2/authorize?'+q.toString());
});
router.get('/discord/callback', async (req,res) => {
  try {
    const stateCookie=req.cookies?.discord_oauth_state;
    res.clearCookie('discord_oauth_state');
    if (!stateCookie || stateCookie !== req.query.state || !req.query.code) return res.status(400).send('Invalid OAuth state');
    const form = new URLSearchParams({client_id:process.env.DISCORD_CLIENT_ID,client_secret:process.env.DISCORD_CLIENT_SECRET,
      grant_type:'authorization_code',code:req.query.code,redirect_uri:process.env.DISCORD_REDIRECT_URI});
    const tr=await fetch('https://discord.com/api/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
    if(!tr.ok) throw new Error('Discord token exchange failed');
    const tok=await tr.json();
    const ur=await fetch('https://discord.com/api/users/@me',{headers:{Authorization:`Bearer ${tok.access_token}`}});
    if(!ur.ok) throw new Error('Discord profile request failed');
    const d=await ur.json();
    const email=d.verified && d.email ? d.email : null;
    let [rows]=await db.execute('SELECT * FROM users WHERE discord_id=? LIMIT 1',[d.id]);
    let user=rows[0];
    if(!user && email) {
      [rows]=await db.execute('SELECT * FROM users WHERE email=? LIMIT 1',[email]);
      if(rows[0]) { user=rows[0]; await db.execute('UPDATE users SET discord_id=?,avatar=? WHERE id=?',[d.id,d.avatar,user.id]); }
    }
    if(!user) {
      const [r]=await db.execute('INSERT INTO users(email,username,discord_id,avatar) VALUES(?,?,?,?)',
        [email, String(d.username).slice(0,80), d.id, d.avatar]);
      user={id:r.insertId,username:d.username,role:'user'};
    }
    setSession(res,user);
    res.redirect(process.env.WEB_ORIGIN);
  } catch(e) { console.error('Discord OAuth error:',e.message); res.status(500).send('Discord login failed'); }
});
module.exports=router;
