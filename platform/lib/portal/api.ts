import { requireTeacherPin, teacherPinRoute } from '../teacher-pin';
import { changeAccount, library, listAccounts, provision } from './accounts';
import { clearStudent, getPortalSession, getStudent, studentLogin } from './session';
import { lessonId, reject, reply, type Payload } from './service';
import { submit } from './submissions';

export async function portalApi(request: Request, path: string, read: (request: Request) => Promise<Payload>) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if ((origin && origin !== url.origin) || (url.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(url.hostname)))
    reject(403, 'افتح البوابة من رابطها الآمن.');
  const get = request.method === 'GET', post = request.method === 'POST';
  if (get && path === 'portal/session') return reply(await getPortalSession(request));
  if (post && path === 'portal/login') return studentLogin(request, await read(request));
  if (post && path === 'portal/logout') {
    const logout = await teacherPinRoute(request, 'teacher-logout', read);
    if (!logout) reject(500, 'تعذر تسجيل الخروج.');
    return clearStudent(request, logout);
  }

  if (path === 'portal/library' || path === 'portal/sync') {
    const student = await getStudent(request);
    if (!student) reject(401, 'سجّل الدخول ببطاقة الطالب.');
    if (get && path === 'portal/library') return library(student);
    if (post && path === 'portal/sync') return submit(request,student,await read(request));
    reject(405, 'الطريقة غير مدعومة.');
  }

  await requireTeacherPin(request);
  if (path === 'portal/accounts' && get) return listAccounts(lessonId(url.searchParams.get('lessonId')));
  if (path === 'portal/accounts' && post) return provision(await read(request));
  const match = /^portal\/accounts\/([0-9a-f]{32})\/(archive|reset|link)$/.exec(path);
  if (match && post) return changeAccount(match[1],match[2],await read(request));
  return reply({ error:'المسار غير متاح.' },404);
}

