import mobileQuestions from '../lesson-questions.json';
import satelliteQuestions from '../satellites-questions.json';
import { defaultLesson, type LessonId } from '../lesson-catalog';
import { database, lessonId, primaryRoom, reject, reply, roomId, type Payload } from './service';
import { activeSessionHash, type Identity } from './session';

export const questionBanks = {
  [defaultLesson]: mobileQuestions, satellites: satelliteQuestions
} satisfies Record<LessonId, typeof mobileQuestions>;

function grade(value: unknown, lesson: LessonId) {
  const invalid = () => reject(400, 'أكمل أسئلة الاختبار والتحقق منها قبل إرسال النتيجة.');
  if (!value || typeof value !== 'object') return invalid();
  const { id, finished, answers, checked, assisted } = value as Payload;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,90}$/.test(id) || finished !== true ||
      !Array.isArray(answers) || !Array.isArray(checked) || !Array.isArray(assisted)) return invalid();
  const questions = questionBanks[lesson];
  if ([answers,checked,assisted].some(list => list.length !== questions.length) ||
      !checked.every(check => check === true) || !assisted.every(hint => typeof hint === 'boolean')) return invalid();
  if (!answers.every((answer,i) => (Number.isInteger(answer) && answer >= 0 && answer < 4) ||
      (answer === null && assisted[i]))) return invalid();
  const score = questions.reduce((sum, q, i) => sum + (!assisted[i] && answers[i] === q.answer ? 1 : 0), 0);
  return { id: crypto.randomUUID(), clientId: id, score, answers, assisted };
}

function count(value: unknown, max: number) {
  return Number.isInteger(value) && Number(value) >= 0 ? Math.min(Number(value), max) : 0;
}

export async function submit(request: Request, student: Identity, data: Payload) {
  if (data.accountId !== student.id) reject(409, 'هذا العمل محفوظ لحساب آخر. سجّل الدخول بحسابه لإرساله.');
  const lesson = lessonId(data.lessonId);
  if (!Array.isArray(data.attempts) || data.attempts.length > 101) reject(400, 'عدد المحاولات غير مدعوم.');
  const attempts = data.attempts.map(attempt => grade(attempt, lesson));
  const source = (data.summary ?? {}) as Payload;
  const summary = {
    worksheetAnswered: count(source.worksheetAnswered,10), bookAnswered: count(source.bookAnswered,300),
    practiceDone: count(source.practiceDone,300), quizChecked: count(source.quizChecked,20)
  };
  await primaryRoom();
  const now = Date.now(), profile = 'account:' + student.id + ':' + lesson, db = database();
  const sessionHash = await activeSessionHash(request);
  // The session is checked inside the transaction as well, so a concurrent reset or archive wins.
  const active = `EXISTS (SELECT 1 FROM student_sessions t JOIN learner_accounts l ON l.id=t.account_id
    WHERE t.token_hash=? AND t.account_id=? AND t.expires_at>? AND l.archived=0)`;
  const proof = [sessionHash, student.id, now];
  const profileUpdate = db.prepare(`INSERT INTO students
    (id,account_id,classroom_id,lesson_id,name,group_label,token_hash,summary,created_at,updated_at)
    SELECT ?,?,?,?,?,'','',?,?,? WHERE ${active}
    ON CONFLICT(id) DO UPDATE SET summary=json_object(
      'worksheetAnswered',max(coalesce(students.summary->>'worksheetAnswered',0),excluded.summary->>'worksheetAnswered'),
      'bookAnswered',max(coalesce(students.summary->>'bookAnswered',0),excluded.summary->>'bookAnswered'),
      'practiceDone',max(coalesce(students.summary->>'practiceDone',0),excluded.summary->>'practiceDone'),
      'quizChecked',max(coalesce(students.summary->>'quizChecked',0),excluded.summary->>'quizChecked')
    ),updated_at=excluded.updated_at`)
    .bind(profile, student.id, roomId, lesson, student.name, JSON.stringify(summary), now, now, ...proof);
  const insertAttempts = db.prepare(`INSERT INTO attempts (id,student_id,client_id,score,answers,assisted,completed_at)
    SELECT j.value->>'id',?,j.value->>'clientId',j.value->>'score',j.value->'answers',j.value->'assisted',?+j.key
    FROM json_each(?) AS j WHERE ${active}
    ON CONFLICT(student_id,client_id) DO NOTHING`)
    .bind(profile, now-attempts.length, JSON.stringify(attempts), ...proof);
  const result = await db.batch([profileUpdate, insertAttempts]);
  if (!result[0].meta.changes) reject(401, 'انتهى تسجيل الدخول. سجّل الدخول لإرسال عملك.');
  return reply({ saved: true, lessonId: lesson, syncedAt: now, submittedAttempts: attempts.length });
}

