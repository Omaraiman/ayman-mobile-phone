import { accountLessons, flushWork } from './queue.js';

let timer;
export async function syncLibrary() {
  clearTimeout(timer);
  if (!navigator.onLine) return;
  try {
    const response = await fetch('/api/portal/session', { cache: 'no-store' });
    if (!response.ok) throw new Error('session unavailable');
    const session = await response.json();
    if (session.role !== 'student') return;
    let delivered = false;
    for (const lesson of accountLessons(localStorage, session.student.id)) {
      delivered = await flushWork(session.student.id, lesson) || delivered;
    }
    if (delivered) window.dispatchEvent(new Event('portal-library-updated'));
  } catch {
    timer = setTimeout(syncLibrary, 30000);
  }
}
addEventListener('online', syncLibrary);
addEventListener('portal-student-ready', syncLibrary);
void syncLibrary();

