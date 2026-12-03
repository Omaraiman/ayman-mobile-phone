import { isLessonId, lessons, type LessonId } from './lesson-catalog';
import assets from './lesson-launch-assets.json';
import { getPortalSession } from './portal/session';

type Role = 'student' | 'teacher';
const headers = {
  'Cache-Control': 'private, no-store',
  'Vary': 'Cookie',
  'Referrer-Policy': 'same-origin',
};

function dashboard(role: Role, lesson: LessonId) {
  return role === 'student' ? '/student' : '/teacher?section=lessons&amp;lessonId=' + lesson;
}

export async function lessonPage(request: Request, role: string, slug: string) {
  if ((role !== 'student' && role !== 'teacher') || !isLessonId(slug)) {
    return new Response('الدرس غير موجود', { status: 404, headers });
  }
  const session = await getPortalSession(request);
  if (session.role !== role) {
    const requested = new URLSearchParams({ role, next: '/lessons/' + role + '/' + slug });
    const location = session.role ? '/' + session.role : '/?' + requested;
    return new Response(null, { status: 303, headers: { ...headers, Location: location } });
  }

  const lesson = assets.lessons[slug];
  const title = lessons[slug].title;
  const prefix = '/lesson-assets/' + lesson[role] + '.' + assets.adapterVersion;
  const config = JSON.stringify({
    role, lessonId: slug, title, quizVersion: lesson.quizVersion,
    accountId: session.role === 'student' ? session.student.id : 'teacher',
    name: session.role === 'student' ? session.student.name : '',
    script: prefix + '.js',
  }).replace(/</g, '\\u003c');
  const returnLabel = role === 'teacher' ? 'العودة إلى دروس الحصة' : 'العودة إلى مكتبة الدروس';
  const body = `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title} | دفتر لغتي</title>
<link rel="stylesheet" href="${prefix}.css">
<link rel="stylesheet" href="/account-bridge/launch.css"></head>
<body>
<nav id="account-lesson-bar" aria-label="بوابة دفتر لغتي">
  <a href="${dashboard(role, slug)}">${returnLabel}</a>
  <span id="account-save-status" role="status"></span>
</nav>
<div id="lesson-loading"><p id="launch-status" role="status">جارٍ فتح ${title}…</p><button id="retry" hidden>إعادة المحاولة</button></div>
<div id="root"></div>
<script id="lesson-config" type="application/json">${config}</script>
<script type="module" src="/account-bridge/launch.js"></script>
</body></html>`;
  return new Response(body, { headers: {
    ...headers,
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  } });
}
