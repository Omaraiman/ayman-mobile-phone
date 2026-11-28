import { getPortalSession } from '@/lib/portal/session';
import { isLessonId, lessons } from '@/lib/lesson-catalog';
import assets from '@/lib/lesson-launch-assets.json';

export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: { params: Promise<{ role: string; slug: string }> }) {
  const { role, slug } = await context.params;
  const headers = { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'Referrer-Policy': 'same-origin' };
  if ((role !== 'student' && role !== 'teacher') || !isLessonId(slug) || !Object.hasOwn(assets.lessons, slug)) {
    return new Response('الدرس غير موجود', { status: 404, headers });
  }
  const session = await getPortalSession(request);
  if (session.role !== role) return new Response(null, { status: 303, headers: { ...headers, Location: '/' } });
  const lesson = assets.lessons[slug];
  const launch = {
    role, lessonId: slug, title: lessons[slug].title, quizVersion: lesson.quizVersion,
    accountId: session.role === 'student' ? session.student.id : 'teacher',
    name: session.role === 'student' ? session.student.name : '',
    asset: '/lesson-assets/' + lesson[role] + '.' + assets.adapterVersion + '.bin',
  };
  const config = JSON.stringify(launch).replace(/</g, '\\u003c');
  return new Response(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${lessons[slug].title}</title><link rel="stylesheet" href="/account-bridge/launch.css"></head><body><main><a href="/">← مكتبة الدروس</a><h1>${lessons[slug].title}</h1><p id="launch-status" role="status">جارٍ فتح الدرس…</p><button id="retry" hidden>إعادة المحاولة</button></main><script id="lesson-config" type="application/json">${config}</script><script type="module" src="/account-bridge/launch.js"></script></body></html>`, {
    headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
  });
}

