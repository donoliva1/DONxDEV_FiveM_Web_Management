const express = require('express');
const db = require('./db');
const {auth, requireRole, bridgeOnly, audit} = require('./middleware');
const router = express.Router();

router.get('/status', async (req,res) => {
  const base=(process.env.FIVEM_PUBLIC_BASE_URL||'').replace(/\/$/,'');
  if(!base) return res.json({online:false,players:0,maxPlayers:0});
  try {
    const [info,players]=await Promise.all([
      fetch(base+'/info.json',{signal:AbortSignal.timeout(2500)}),
      fetch(base+'/players.json',{signal:AbortSignal.timeout(2500)})
    ]);
    if(!info.ok || !players.ok) throw new Error('server unavailable');
    const i=await info.json(), p=await players.json();
    res.json({online:true,players:p.length,maxPlayers:Number(i.vars?.sv_maxClients||0),hostname:i.vars?.sv_projectName||i.hostname||'FiveM Server'});
  } catch { res.json({online:false,players:0,maxPlayers:0}); }
});
router.get('/players',auth,requireRole('admin','moderator'),async(req,res)=>{
  const q=`%${String(req.query.q||'').slice(0,60)}%`;
  const [rows]=await db.execute(`SELECT id,license,display_name,discord_id,total_playtime_seconds,last_seen FROM players WHERE display_name LIKE ? OR license LIKE ? ORDER BY last_seen DESC LIMIT 100`,[q,q]);
  res.json({players:rows});
});
router.get('/players/me',auth,async(req,res)=>{
  const [rows]=await db.execute(`SELECT p.display_name,p.total_playtime_seconds,p.last_seen,p.first_seen FROM players p JOIN player_identifiers i ON i.player_id=p.id WHERE i.identifier_type='discord' AND i.identifier_value=(SELECT discord_id FROM users WHERE id=?) LIMIT 1`,[req.user.id]);
  res.json({player:rows[0]||null});
});
router.post('/whitelist',auth,async(req,res)=>{
  const {characterName,age,experience}=req.body||{};
  if(typeof characterName!=='string'||characterName.trim().length<2) return res.status(400).json({error:'Character name is required'});
  const [r]=await db.execute('INSERT INTO whitelist_applications(user_id,character_name,age,experience) VALUES(?,?,?,?)',
    [req.user.id,characterName.trim().slice(0,100),Number.isInteger(age)?age:null,String(experience||'').slice(0,3000)]);
  await audit(req.user.id,'whitelist.submit',String(r.insertId));
  res.status(201).json({ok:true,id:r.insertId});
});
router.get('/whitelist',auth,requireRole('admin','moderator'),async(req,res)=>{
  const [rows]=await db.execute(`SELECT a.*,u.username,u.discord_id FROM whitelist_applications a JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 200`);
  res.json({applications:rows});
});
router.post('/whitelist/:id/review',auth,requireRole('admin','moderator'),async(req,res)=>{
  const status=req.body?.status;
  if(!['approved','rejected'].includes(status)) return res.status(400).json({error:'Invalid status'});
  await db.execute('UPDATE whitelist_applications SET status=?,reviewed_by=?,review_note=?,reviewed_at=NOW() WHERE id=?',
    [status,req.user.id,String(req.body?.note||'').slice(0,1000),req.params.id]);
  await audit(req.user.id,'whitelist.review',req.params.id,{status});
  res.json({ok:true});
});
router.get('/bans',auth,requireRole('admin','moderator'),async(req,res)=>{
  const [rows]=await db.execute('SELECT * FROM bans ORDER BY created_at DESC LIMIT 200'); res.json({bans:rows});
});
router.post('/bans',auth,requireRole('admin','moderator'),async(req,res)=>{
  const {license,playerName,reason,expiresAt}=req.body||{};
  if(!license||!playerName||!reason) return res.status(400).json({error:'license, playerName and reason are required'});
  const [r]=await db.execute('INSERT INTO bans(license,player_name,reason,banned_by,expires_at) VALUES(?,?,?,?,?)',
    [String(license).slice(0,80),String(playerName).slice(0,100),String(reason).slice(0,2000),req.user.id,expiresAt||null]);
  await audit(req.user.id,'ban.create',String(r.insertId),{license});
  res.status(201).json({ok:true,id:r.insertId});
});
router.post('/bans/:id/revoke',auth,requireRole('admin'),async(req,res)=>{
  await db.execute('UPDATE bans SET active=0 WHERE id=?',[req.params.id]);
  await audit(req.user.id,'ban.revoke',req.params.id); res.json({ok:true});
});
router.get('/admin/overview',auth,requireRole('admin','moderator'),async(req,res)=>{
  const [[p]]=await db.query('SELECT COUNT(*) total FROM players');
  const [[b]]=await db.query('SELECT COUNT(*) total FROM bans WHERE active=1');
  const [[w]]=await db.query("SELECT COUNT(*) total FROM whitelist_applications WHERE status='pending'");
  res.json({players:p.total,bans:b.total,pendingWhitelist:w.total});
});

// Authenticated game bridge endpoints.
router.post('/bridge/player-join',bridgeOnly,async(req,res)=>{
  const {license,name,identifiers=[]}=req.body||{};
  if(!license||!name) return res.status(400).json({error:'Missing player identity'});
  const conn=await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute(`INSERT INTO players(license,display_name,last_seen,last_session_started_at) VALUES(?,?,NOW(),NOW())
      ON DUPLICATE KEY UPDATE display_name=VALUES(display_name),last_seen=NOW(),last_session_started_at=NOW()`,[license,String(name).slice(0,100)]);
    const [[p]]=await conn.execute('SELECT id FROM players WHERE license=?',[license]);
    for(const item of identifiers) {
      if(!item.type||!item.value) continue;
      await conn.execute(`INSERT INTO player_identifiers(player_id,identifier_type,identifier_value) VALUES(?,?,?)
        ON DUPLICATE KEY UPDATE player_id=VALUES(player_id)`,[String(item.type).slice(0,32),String(item.value).slice(0,128),p.id]);
    }
    await conn.execute('INSERT INTO play_sessions(license,player_name) VALUES(?,?)',[license,String(name).slice(0,100)]);
    await conn.commit(); res.json({ok:true});
  } catch(e){await conn.rollback();throw e;} finally{conn.release();}
});
router.post('/bridge/player-leave',bridgeOnly,async(req,res)=>{
  const {license}=req.body||{}; if(!license) return res.status(400).json({error:'Missing license'});
  const conn=await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[s]]=await conn.execute('SELECT id,TIMESTAMPDIFF(SECOND,started_at,NOW()) seconds FROM play_sessions WHERE license=? AND ended_at IS NULL ORDER BY id DESC LIMIT 1',[license]);
    if(s) {
      await conn.execute('UPDATE play_sessions SET ended_at=NOW(),duration_seconds=? WHERE id=?',[Math.max(0,s.seconds),s.id]);
      await conn.execute('UPDATE players SET total_playtime_seconds=total_playtime_seconds+?,last_seen=NOW(),last_session_started_at=NULL WHERE license=?',[Math.max(0,s.seconds),license]);
    }
    await conn.commit();res.json({ok:true});
  }catch(e){await conn.rollback();throw e;}finally{conn.release();}
});
router.get('/bridge/check-ban/:license',bridgeOnly,async(req,res)=>{
  const [rows]=await db.execute(`SELECT reason,expires_at FROM bans WHERE license=? AND active=1 AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY id DESC LIMIT 1`,[req.params.license]);
  res.json({banned:!!rows.length,ban:rows[0]||null});
});
router.get('/bridge/check-whitelist/:license',bridgeOnly,async(req,res)=>{
  // An approved application is matched through the player's Discord identifier.
  const license=String(req.params.license||'').slice(0,80);
  const [rows]=await db.execute(`SELECT 1 FROM player_identifiers pi
    JOIN users u ON u.discord_id=pi.identifier_value
    JOIN whitelist_applications wa ON wa.user_id=u.id
    WHERE pi.identifier_type='discord' AND pi.player_id IN
      (SELECT id FROM players WHERE license=?) AND wa.status='approved' LIMIT 1`,[license]);
  const enabled=process.env.ENFORCE_WHITELIST==='1';
  res.json({enabled,allowed:!enabled || rows.length>0});
});
module.exports=router;
