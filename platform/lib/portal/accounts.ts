import { lessons, type LessonId } from '../lesson-catalog';
import { credentialCode, credentialHash, type Identity } from './session';
import { database, digest, reject, reply, roomId, randomToken, type Payload } from './service';

type AccountStatus = Identity & { archived: number; started: number; latestScore: number | null;
  bestScore: number | null; attemptCount: number };

async function accountStatus(lesson: LessonId, accountId?: string) {
  const query = database().prepare(`SELECT ac.id,ac.name,ac.username,ac.archived,
    EXISTS(SELECT 1 FROM students s WHERE s.account_id=ac.id AND s.lesson_id=?) AS started,
    (SELECT at.score FROM students s JOIN attempts at ON at.student_id=s.id
      WHERE s.account_id=ac.id AND s.lesson_id=? ORDER BY at.completed_at DESC,at.id DESC LIMIT 1) AS latestScore,
    MAX(a.score) AS bestScore,COUNT(a.id) AS attemptCount
    FROM learner_accounts ac
    LEFT JOIN students st ON st.account_id=ac.id AND st.lesson_id=?
    LEFT JOIN attempts a ON a.student_id=st.id
    ${accountId ? 'WHERE ac.id=?' : ''}
    GROUP BY ac.id ORDER BY ac.archived, ac.name, ac.username`);
  const args = accountId ? [lesson,lesson,lesson,accountId] : [lesson,lesson,lesson];
  const { results } = await query.bind(...args).all<AccountStatus>();
  return results.map(row => ({ ...row, archived: !!row.archived, started: !!row.started }));
}

export async function library(student: Identity) {
  const entries = await Promise.all((Object.keys(lessons) as LessonId[]).map(async lessonId => {
    const [status] = await accountStatus(lessonId, student.id);
    if (!status || status.archived) reject(401, 'أعد تسجيل الدخول.');
    const { started, latestScore, bestScore, attemptCount } = status;
    return { lessonId, started, latestScore, bestScore, attemptCount };
  }));
  return reply({ lessons: entries });
}

export async function listAccounts(lesson: LessonId) {
  const accounts = await accountStatus(lesson);
  const { results: legacy } = await database().prepare(`SELECT s.id,s.name,s.group_label,
    COUNT(a.id) AS attempt_count FROM students s LEFT JOIN attempts a ON a.student_id=s.id
    WHERE s.account_id IS NULL AND s.classroom_id=? AND s.lesson_id=?
    GROUP BY s.id ORDER BY s.name,s.id`).bind(roomId, lesson).all();
  return reply({ accounts, legacy });
}

export async function provision(data: Payload) {
  if (!Array.isArray(data.names) || !data.names.length || data.names.length > 50)
    reject(400, 'أضف من اسم واحد إلى خمسين اسمًا في المرة الواحدة.');
  const names = data.names.map((value: unknown) => {
    if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) reject(400, 'راجع الأسماء في القائمة.');
    const name = value.trim();
    if (name.length < 2 || name.length > 100) reject(400, 'اكتب كل اسم في سطر من حرفين إلى مئة حرف.');
    return name;
  });
  const requestId = data.requestId ?? crypto.randomUUID();
  if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(requestId)) reject(400, 'تعذر قراءة طلب الإضافة.');
  const db = database();
  const cards = await Promise.all(names.map(async (name: string, i: number) => ({
    id: (await digest('bulk:' + requestId + ':' + i)).slice(0,32),
    name, username: 's-' + randomToken(5), code: credentialCode()
  })));
  // One atomic INSERT keeps bulk provisioning within D1 query limits and avoids partial class lists.
  const rows = await Promise.all(cards.map(async ({ id,name,username,code }) =>
    ({ id, name, username, hash: await credentialHash(id, code) })));
  const insert = db.prepare(`INSERT INTO learner_accounts (id,name,username,code_hash,created_at)
    SELECT value->>'id',value->>'name',value->>'username',value->>'hash',? FROM json_each(?)`)
    .bind(Date.now(), JSON.stringify(rows));
  try { await insert.run(); }
  catch (error) {
    if (String(error).includes('UNIQUE constraint failed')) reject(409, 'راجع قائمة الطلاب. إذا تم إنشاء البطاقة يمكنك تجديد رمزها.');
    throw error;
  }
  return reply({ cards }, 201);
}

export async function changeAccount(id: string, action: string, data: Payload) {
  const db = database();
  const account = await db.prepare('SELECT id,name,username,archived FROM learner_accounts WHERE id=?')
    .bind(id).first<Identity & { archived: number }>();
  if (!account) reject(404, 'الحساب غير موجود.');
  if (action === 'link') {
    if (typeof data.studentId !== 'string') reject(400, 'اختر السجل القديم.');
    const result = await db.prepare(`UPDATE students SET account_id=? WHERE id=? AND classroom_id=?
      AND (account_id IS NULL OR account_id=?)`).bind(id, data.studentId, roomId, id).run();
    if (!result.meta.changes) reject(409, 'السجل غير متاح للربط بهذا الطالب.');
    return reply({ saved: true });
  }
  const revoke = db.prepare('DELETE FROM student_sessions WHERE account_id=?').bind(id);
  if (action === 'archive') {
    if (typeof data.archived !== 'boolean') reject(400, 'حدد حالة الحساب.');
    await db.batch([db.prepare('UPDATE learner_accounts SET archived=? WHERE id=?')
      .bind(data.archived ? 1 : 0, id), revoke]);
    return reply({ saved: true });
  }
  if (action === 'reset') {
    const code = credentialCode();
    const result = await db.batch([db.prepare('UPDATE learner_accounts SET code_hash=? WHERE id=? AND archived=0')
      .bind(await credentialHash(id, code), id), revoke]);
    if (!result[0].meta.changes) reject(409, 'استعد الحساب من الأرشيف أولًا.');
    return reply({ cards: [{ id, name: account.name, username: account.username, code }] });
  }
  reject(404, 'المسار غير متاح.');
}

