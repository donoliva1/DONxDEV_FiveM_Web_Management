require('dotenv').config();
const bcrypt=require('bcryptjs'),db=require('./db'),readline=require('readline');
const rl=readline.createInterface({input:process.stdin,output:process.stdout});
const ask=q=>new Promise(r=>rl.question(q,r));
(async()=>{try{
 const username=await ask('Admin username: '),email=await ask('Admin email: '),password=await ask('Admin password (10+ chars): ');
 if(password.length<10) throw new Error('Password must be at least 10 characters');
 const hash=await bcrypt.hash(password,12);
 await db.execute("INSERT INTO users(email,password_hash,username,role) VALUES(?,?,?,'admin')",[email.toLowerCase(),hash,username]);
 console.log('Admin created.'); 
}catch(e){console.error(e.message);process.exitCode=1;}finally{rl.close();await db.end();}})();
