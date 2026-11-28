import { env } from 'cloudflare:workers';
import { PinError } from '../teacher-pin';
import { isLessonId, type LessonId } from '../lesson-catalog';

export const roomId = 'ayman-mobile-phone-primary';
export const database = () => env.DB ?? reject(503, 'خدمة النتائج غير متاحة الآن.');
export function reject(status: number, message: string): never {
  throw new PinError(status, message);
}
export function lessonId(value: unknown): LessonId {
  if (!isLessonId(value)) reject(400, 'اختر درسًا من المكتبة.');
  return value;
}
export type Payload = Record<string, unknown>;
export function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
export async function primaryRoom() {
  const code = env.LESSON_DEFAULT_CLASS_CODE;
  if (!code || !/^[A-Z2-9]{8}$/.test(code)) reject(503, 'يجري تجهيز سجل الأستاذ.');
  const db = database();
  await db.prepare('INSERT OR IGNORE INTO classrooms (id,owner_id,label,code,created_at) VALUES (?,?,?,?,?)')
    .bind(roomId, '__awaiting_ayman_activation__', 'طلاب الأستاذ أيمن السعيد شريف', code, Date.now()).run();
  return await db.prepare('SELECT * FROM classrooms WHERE id = ? AND code = ?').bind(roomId, code)
    .first<Payload>() ?? reject(409, 'إعداد سجل الأستاذ يحتاج إلى مراجعة.');
}
export async function digest(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}
export function hex(bytes: Uint8Array) {
  return [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
}
export function randomToken(bytes: number) {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}
