import type { LessonId } from '../../lib/lesson-catalog';

export type Session = { role: 'teacher' | 'student' | null; student?: { id: string; name: string; username: string } };
export type Progress = { attemptCount: number; latestScore: number | null; bestScore: number | null; started: boolean };
export type Account = Progress & { id: string; name: string; username: string; archived: boolean };
export type Card = Pick<Account, 'id' | 'name' | 'username'> & { code: string };
export type Legacy = { id: string; name: string; group_label: string; attempt_count: number };
export type LibraryEntry = Progress & { lessonId: LessonId };
export const number = (n: number) => n.toLocaleString('ar-EG');
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'تعذّر الاتصال. حاول مرة أخرى.';

export class RequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export function announceSessionChange() {
  try {
    localStorage.setItem('portal-session-change', crypto.randomUUID());
  } catch { /* Storage unavailable on this device. */ }
}

export async function api<T>(path: string, data?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: data === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', signal,
    headers: data === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result: unknown = await response.json().catch(error => {
    if (signal?.aborted) throw error;
    if (response.ok) throw new RequestError('تعذّر قراءة الرد. حاول مرة أخرى.', response.status);
    return null;
  });
  if (!response.ok) {
    if (response.status === 401 && !['portal/login', 'teacher-login'].includes(path)) {
      window.dispatchEvent(new Event('portal-session-ended'));
    }
    const message = result && typeof result === 'object' && 'error' in result ? String(result.error) : 'تعذّر تنفيذ الطلب. حاول مرة أخرى.';
    throw new RequestError(message, response.status);
  }
  return result as T;
}
