import { env } from 'cloudflare:workers';
import { isTeacherSignedIn, teacherPinRoute } from '../teacher-pin';
import { database, digest, randomToken, reject, reply, type Payload } from './service';

export type Identity = { id: string; name: string; username: string };
type PortalSession = { role: 'teacher' } | { role: 'student'; student: Identity } | { role: null };
const sessionMs = 7 * 24 * 60 * 60 * 1000;
const windowMs = 15 * 60 * 1000;
const studentCookie = (request: Request) =>
  new URL(request.url).protocol === 'https:' ? '__Host-ayman_student' : 'ayman_student_local';

function tokenIn(request: Request) {
  const name = studentCookie(request) + '=';
  return request.headers.get('Cookie')?.split(';').map(value => value.trim())
    .find(value => value.startsWith(name))?.slice(name.length) ?? '';
}

function setCookie(request: Request, token: string, age: number) {
  return `${studentCookie(request)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}` +
    (new URL(request.url).protocol === 'https:' ? '; Secure' : '');
}

async function revokeStudent(request: Request) {
  const token = tokenIn(request);
  if (/^[0-9a-f]{64}$/.test(token)) {
    await database().prepare('DELETE FROM student_sessions WHERE token_hash=?').bind(await digest(token)).run();
  }
}

export const activeSessionHash = (request: Request) => digest(tokenIn(request));

export async function clearStudent(request: Request, response: Response) {
  await revokeStudent(request);
  response.headers.append('Set-Cookie', setCookie(request, '', 0));
  return response;
}

export async function getStudent(request: Request) {
  const token = tokenIn(request);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return database().prepare(`SELECT a.id,a.name,a.username FROM student_sessions s
    JOIN learner_accounts a ON a.id=s.account_id
    WHERE s.token_hash=? AND s.expires_at>? AND a.archived=0`)
    .bind(await digest(token), Date.now()).first<Identity>();
}

export async function getPortalSession(request: Request): Promise<PortalSession> {
  if (await isTeacherSignedIn(request)) return { role: 'teacher' };
  const student = await getStudent(request);
  return student ? { role: 'student', student } : { role: null };
}

export function credentialCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(10))].map(n => alphabet[n % alphabet.length]).join('');
}

export async function credentialHash(id: string, code: string) {
  // A generated code has 50 bits of entropy. The server's private pepper is domain-separated from teacher login.
  if (!env.LESSON_TEACHER_PIN_PEPPER) reject(503, 'يجري تجهيز تسجيل الدخول.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.LESSON_TEACHER_PIN_PEPPER),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('learner-v1:' + id + ':' + code));
  return [...new Uint8Array(signature)].map(n => n.toString(16).padStart(2, '0')).join('');
}

async function checkLimit(request: Request, username: string) {
  const db = database(), now = Date.now();
  const ip = await digest('address:' + (env.LESSON_TEACHER_PIN_PEPPER ?? '') + ':' +
    (request.headers.get('CF-Connecting-IP') ?? 'local'));
  const keys = ['ip:' + ip, 'user:' + username];
  const statements = keys.map(key => db.prepare(`INSERT INTO student_login_limits (key,attempts,window_started_at)
    VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET
    attempts=CASE WHEN window_started_at<=? THEN 1 ELSE attempts+1 END,
    window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END
    RETURNING attempts`).bind(key, now, now-windowMs, now-windowMs));
  const counts = await db.batch<{ attempts: number }>([
    db.prepare('DELETE FROM student_login_limits WHERE window_started_at <= ?').bind(now-windowMs), ...statements
  ]);
  if (counts[1].results[0].attempts > 180 || counts[2].results[0].attempts > 12)
    reject(429, 'محاولات كثيرة. حاول بعد ربع ساعة.');
}

export async function studentLogin(request: Request, data: Payload) {
  const username = typeof data.username === 'string' ? data.username.trim().toLowerCase() : '';
  const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
  const denied = () => reject(401, 'تحقّق من اسم الدخول والرمز في بطاقتك.');
  if (!/^s-[0-9a-f]{10}$/.test(username) || !/^[A-Z2-9]{10}$/.test(code)) return denied();
  await checkLimit(request, username);
  const db = database();
  const account = await db.prepare('SELECT id,name,username,code_hash FROM learner_accounts WHERE username=? AND archived=0')
    .bind(username).first<Identity & {code_hash:string}>();
  const expected = await credentialHash(account?.id ?? 'missing-account', code);
  if (!account) return denied();
  const token = randomToken(32), now = Date.now();
  const statements = [
    db.prepare('DELETE FROM student_sessions WHERE expires_at<=?').bind(now),
    db.prepare(`INSERT INTO student_sessions(token_hash,account_id,expires_at)
      SELECT ?,id,? FROM learner_accounts WHERE id=? AND code_hash=? AND archived=0`)
      .bind(await digest(token), now+sessionMs, account.id, expected)
  ];
  const results = await db.batch(statements);
  if (results[1].meta.changes !== 1) return denied();
  await db.prepare('DELETE FROM student_login_limits WHERE key=?').bind('user:' + username).run();
  const { id, name } = account;
  const response = reply({ role: 'student', student: { id, name, username } });
  // Signing in on a shared device always switches identity.
  const clearTeacher = await teacherPinRoute(request, 'teacher-logout', async () => ({}));
  if (clearTeacher) response.headers.append('Set-Cookie', clearTeacher.headers.get('Set-Cookie')!);
  await revokeStudent(request);
  response.headers.append('Set-Cookie', setCookie(request, token, sessionMs/1000));
  return response;
}

