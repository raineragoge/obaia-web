import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const derive = promisify(scrypt);
const lifetime = 8 * 60 * 60 * 1000;
const windowMs = 10 * 60 * 1000;
export const hash = value => createHash('sha256').update(value).digest('hex');
export const failure = (status, message) => Object.assign(new Error(message), {status});
export const token = () => randomBytes(32).toString('base64url');

export function authenticator(db, origin, privateIp) {
 const secure = origin.startsWith('https:');
 const cookie = (value,age) => 'obaia_session='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(secure?'; Secure':'');
 const checkOrigin = req => {
  if(req.headers.get('Origin')!==origin)throw failure(403,'Origen no permitido.');
 };
 async function session(req) {
  const value = /(?:^|;\s*)obaia_session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.get('Cookie')||'')?.[1];
  if(!value)return null;
  return db.prepare('SELECT s.token_hash,s.csrf,u.username FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=? AND s.expires>?').bind(hash(value),Date.now()).first();
 }
 async function login(req, input) {
  checkOrigin(req);
  if(typeof input?.username!=='string'||typeof input?.password!=='string'||input.password.length>200)
   throw failure(401,'Usuario o contraseña incorrectos.');
  const now=Date.now(), key=hash(privateIp || 'unknown');
  const results=await db.batch([
   db.prepare('DELETE FROM login_attempts WHERE expires<=?').bind(now),
   db.prepare('INSERT INTO login_attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<9 RETURNING count').bind(key,now+windowMs)
  ]);
  if(!results[1].results[0]||results[1].results[0].count>8)
   throw failure(429,'Demasiados intentos. Espera diez minutos.');
  const user = await db.prepare('SELECT id,salt,password_hash FROM users WHERE username=?').bind(input.username).first();
  const actual = await derive(input.password,user?.salt||'obaia-login-check',64);
  const expected = Buffer.from(user?.password_hash||'00'.repeat(64),'hex');
  if(!user||expected.length!==64||!timingSafeEqual(actual,expected))
   throw failure(401,'Usuario o contraseña incorrectos.');
  const value=token(), csrf=token();
  await db.batch([
   db.prepare('DELETE FROM login_attempts WHERE key=?').bind(key),
   db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
   db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').bind(hash(value),user.id,csrf,now+lifetime)
  ]);
  return {csrf,cookie:cookie(value,lifetime/1000)};
 }
 async function logout(current) {
  await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(current.token_hash).run();
  return cookie('',0);
 }
 function checkWrite(req,current) {
  checkOrigin(req);
  const actual=Buffer.from(req.headers.get('X-CSRF-Token')||''), expected=Buffer.from(current.csrf);
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))
   throw failure(403,'La sesión del formulario ha caducado. Recarga la página.');
 }
 return {session,login,logout,checkOrigin,checkWrite};
}
