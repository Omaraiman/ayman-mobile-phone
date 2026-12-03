// Per-attempt entries survive a lesson reset, navigation, or a lost server acknowledgement.
export const lessonPrefix = (accountId, lessonId) => 'ayman:portal:v1:' + accountId + ':' + lessonId + ':';
const emptySummary = { worksheetAnswered: 0, bookAnswered: 0, practiceDone: 0, quizChecked: 0 };

export function recordWork(storage, prefix, state) {
  const summary = state ? {
    worksheetAnswered: state.worksheet.filter(value => value.trim()).length,
    bookAnswered: Object.values(state.activities).filter(value => value.trim()).length,
    practiceDone: Object.values(state.practice).filter(value => value.submitted).length,
    quizChecked: state.quiz.checked.filter(Boolean).length,
  } : emptySummary;
  storage.setItem(prefix + 'summary', JSON.stringify(summary));
  if (!state) return;
  const discovered = Date.now();
  for (const [position, attempt] of [...state.attempts, state.quiz].entries()) {
    if (!attempt.finished) continue;
    const key = prefix + 'attempt:' + attempt.id;
    if (storage.getItem(key) === null) storage.setItem(key, JSON.stringify({ discovered, position, attempt }));
  }
}

function pendingAttempts(storage, prefix) {
  const pending = [];
  const start = prefix + 'attempt:';
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(start)) continue;
    const value = storage.getItem(key);
    if (value && value !== 'received') pending.push({ key, ...JSON.parse(value) });
  }
  // Local storage key order isn't chronological. Original completed attempts retain
  // their submission order within the persisted lesson state.
  return pending.sort((a, b) => a.discovered - b.discovered || a.position - b.position);
}

const inFlight = new Map();
export async function flushWork(accountId, lessonId, storage = localStorage, send = fetch) {
  const prefix = lessonPrefix(accountId, lessonId);
  if (inFlight.has(prefix)) return inFlight.get(prefix);
  const flush = async () => {
    let delivered = false;
    for (;;) {
      const summary = storage.getItem(prefix + 'summary');
      if (!summary) return delivered;
      const pending = pendingAttempts(storage, prefix).slice(0, 20);
      if (!pending.length && summary === storage.getItem(prefix + 'received-summary')) return delivered;
      const response = await send('/api/portal/sync', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ accountId, lessonId, summary: JSON.parse(summary), attempts: pending.map(entry => entry.attempt) }),
      });
      if (!response.ok) throw Object.assign(new Error('تعذّر تسليم العمل'), { status: response.status });
      const receipt = await response.json();
      if (receipt.saved !== true || receipt.lessonId !== lessonId || receipt.submittedAttempts !== pending.length) {
        throw new Error('تعذّر تأكيد استلام العمل');
      }
      for (const { key } of pending) storage.setItem(key, 'received');
      storage.setItem(prefix + 'received-summary', summary);
      delivered = true;
    }
  };
  const task = globalThis.navigator?.locks
    ? navigator.locks.request(prefix + 'sync', flush)
    : flush();
  inFlight.set(prefix, task);
  try { return await task; } finally { inFlight.delete(prefix); }
}

export function accountLessons(storage, accountId) {
  const start = 'ayman:portal:v1:' + accountId + ':';
  const lessons = new Set();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(start) && key.endsWith(':summary')) lessons.add(key.slice(start.length, -':summary'.length));
  }
  return lessons;
}

