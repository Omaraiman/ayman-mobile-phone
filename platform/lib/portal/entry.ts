import { dashboardDestination } from './routes';
import { getPortalSession } from './session';

function redirect(location: string) {
  return new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
}

export async function portalEntry(request: Request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const report = path === '/reports' || path === '/teacher/reports';
  const role = report || path === '/teacher' ? 'teacher' : path === '/student' ? 'student' : null;
  if (path !== '/' && !role) return null;
  try {
    const session = await getPortalSession(request);
    if (path === '/') return session.role ? redirect(dashboardDestination(session.role, url.searchParams)) : null;
    if (session.role === role) {
      return path === '/reports' ? redirect('/teacher/reports' + url.search) : null;
    }
    if (session.role) return redirect('/' + session.role);
    url.searchParams.set('role', role!);
    if (report) url.searchParams.set('destination', 'reports');
    return redirect('/?' + url.searchParams);
  } catch {
    return new Response('تعذّر فتح البوابة الآن. أعد المحاولة بعد قليل.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}
