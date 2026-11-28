import { flushWork, lessonPrefix, recordWork } from './queue.js';

const config = JSON.parse(document.getElementById('lesson-config').textContent);
const retry = document.getElementById('retry');
retry.addEventListener('click', () => location.reload());
const prefix = lessonPrefix(config.accountId, config.lessonId);
const student = config.role === 'student';
const key = config.lessonId + (student ? '-student-v1' : '-v1');
const progressKey = prefix + 'work';
let scheduled;
const status = text => {
  const label = document.getElementById('account-save-status');
  if (label && label.textContent !== text) label.textContent = text;
};

function freshState() {
  return {
    schemaVersion: 1, lessonId: config.lessonId + '-student', name: config.name, group: '',
    worksheet: Array(10).fill(''), activities: {}, practice: {}, attempts: [],
    quiz: { version: config.quizVersion, answers: Array(20).fill(null), checked: Array(20).fill(false),
      assisted: Array(20).fill(false), finished: false, student: '', date: '', id: '' },
  };
}
function readWork() {
  const value = localStorage.getItem(progressKey);
  if (!student) return value;
  const state = value ? JSON.parse(value) : freshState();
  return JSON.stringify({ ...state, name: config.name });
}
function queueSync() {
  clearTimeout(scheduled);
  status('بانتظار إرسال التقدم إلى الأستاذ');
  scheduled = setTimeout(sendWork, 650);
}
async function sendWork() {
  if (!student) return;
  if (!navigator.onLine) { status('العمل محفوظ على هذا الجهاز وبانتظار الاتصال'); return; }
  try {
    await flushWork(config.accountId, config.lessonId);
    const state = JSON.parse(readWork());
    status(state.quiz.finished ? 'تم تسليم اختبار ' + config.title + ' للأستاذ' : 'وصل تقدمك إلى الأستاذ');
  } catch (error) {
    if ([401, 403, 409].includes(error.status)) {
      status('العمل محفوظ. افتح المكتبة وسجّل الدخول بحسابك لإتمام التسليم.');
    } else {
      status('بانتظار تأكيد الاستلام. سنعيد الإرسال تلقائيًا.');
      clearTimeout(scheduled);
      scheduled = setTimeout(sendWork, 15000);
    }
  }
}
const lessonStorage = {
  getItem(requested) { return requested === key ? readWork() : null; },
  setItem(requested, value) {
    if (requested !== key) return;
    try {
      if (student) {
        const state = JSON.parse(value);
        state.name = config.name;
        localStorage.setItem(progressKey, JSON.stringify(state));
        recordWork(localStorage, prefix, state);
        queueSync();
      } else {
        localStorage.setItem(progressKey, value);
      }
    } catch (error) {
      status('تعذّر حفظ العمل في هذا المتصفح. نزّل نسخة من عملك من داخل الدرس.');
      throw error;
    }
  },
  removeItem(requested) { if (requested === key) localStorage.removeItem(progressKey); },
};
async function recheckSession() {
  if (!navigator.onLine) return;
  try {
    const response = await fetch('/api/portal/session', { cache: 'no-store' });
    if (!response.ok) return;
    const session = await response.json();
    if (session.role !== config.role || (student && session.student.id !== config.accountId)) location.replace('/');
  } catch { /* The current lesson remains usable during a disconnection. */ }
}
async function openLesson() {
  const response = await fetch(config.asset, { credentials: 'same-origin' });
  if (!response.ok || !response.body) throw new Error('تعذّر تحميل ملف الدرس. تحقق من الاتصال وأعد المحاولة.');
  const bytes = response.body.pipeThrough(new DecompressionStream('gzip'));
  const html = await new Response(bytes).text();
  if (!html.includes('id="account-lesson-bar"')) throw new Error('ملف الدرس غير مكتمل.');
  // These build-time hash-verified, public book files have their original cloud
  // client removed. Only their own persistence calls are redirected to this adapter.
  document.open();
  window.lessonAccountStorage = lessonStorage;
  document.write(html);
  document.close();
  addEventListener('pageshow', recheckSession);
  addEventListener('focus', recheckSession);
  addEventListener('storage', event => {
    if (event.key === 'portal-session-change') void recheckSession();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void recheckSession(); });
  if (!student) return;
  addEventListener('online', sendWork);
  addEventListener('offline', () => status('العمل محفوظ على هذا الجهاز وبانتظار الاتصال'));
  try {
    recordWork(localStorage, prefix, JSON.parse(readWork()));
    queueSync();
  } catch {
    status('تعذّر الحفظ في هذا المتصفح. احتفظ بنسخة من عملك.');
  }
}

openLesson().catch(error => {
  const label = document.getElementById('launch-status');
  if (label) label.textContent = error.message.startsWith('تعذّر') ? error.message : 'تعذّر فتح الدرس. أعد المحاولة من متصفح حديث.';
  retry.hidden = false;
});

