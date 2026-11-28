'use client';

import { useEffect, useState } from 'react';
import { defaultLesson, isLessonId, lessons, type LessonId } from '../../lib/lesson-catalog';
import { Library } from './library';
import { Roster } from './roster';
import { api, errorText, type Session } from './api';
import './portal.css';

function announceSessionChange() {
  try { localStorage.setItem('portal-session-change', crypto.randomUUID()); } catch { /* Storage unavailable on this device. */ }
}

function Brand() {
  return <div className="brand"><span className="book-symbol" aria-hidden="true"><i/><i/></span><div><b>دفتر لغتي</b><small>الأستاذ أيمن السعيد شريف</small></div></div>;
}

function Login({ onLogin, initialTeacher }: { onLogin: (session: Session) => void; initialTeacher: boolean }) {
  const [teacher, setTeacher] = useState(initialTeacher);
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const select = (next: boolean) => { setTeacher(next); setCode(''); setError(''); };
  async function login() {
    setBusy(true); setError('');
    try {
      if (teacher) await api('teacher-login', {pin: code.trim()});
      else await api('portal/login', {username: username.trim(), code: code.trim()});
      const session = await api<Session>('portal/session');
      if (!session.role) throw new Error('تعذّر تذكّر الدخول على هذا الجهاز. تأكد من السماح بملفات الارتباط.');
      setCode(''); announceSessionChange(); onLogin(session);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <main id="main" className="login-layout">
    <figure className="classroom-photo"><img src="/library/classroom.jpg" alt="فصل دراسي مضاء بالشمس"/><figcaption><span>الصف الثالث الابتدائي</span><strong>لغتي</strong></figcaption></figure>
    <section className="login-panel"><p className="overline">بوابة الفصل</p><h1>تسجيل الدخول</h1>
      <p className="intro">{teacher ? 'افتح لوحة فصلك لمتابعة الطلاب وإدارة الدروس.' : 'استخدم بطاقة الدخول التي أعطاك إياها الأستاذ.'}</p>
      <div className="segmented" role="group" aria-label="نوع الحساب"><button type="button" aria-pressed={!teacher} disabled={busy} onClick={() => select(false)}>أنا طالب</button><button type="button" aria-pressed={teacher} disabled={busy} onClick={() => select(true)}>أنا المعلم</button></div>
      <form onSubmit={event => { event.preventDefault(); void login(); }}>
        {!teacher && <label>اسم الدخول<input key="student" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" maxLength={64} required value={username} onChange={e => setUsername(e.target.value)}/></label>}
        <label>{teacher ? 'الرقم السري للأستاذ' : 'رمز الدخول'}<input key={teacher ? 'teacher-code' : 'student-code'} name="password" type="password" inputMode={teacher ? 'numeric' : 'text'} autoComplete="current-password" dir="ltr" maxLength={64} required value={code} onChange={e => setCode(e.target.value)}/></label>
        {error && <p className="feedback" role="alert">{error}</p>}
        <button className="action primary enter" type="submit" disabled={busy}>{busy ? 'جارٍ الدخول…' : 'دخول'} <span aria-hidden="true">←</span></button>
      </form>
      {teacher && <p className="form-hint">يتذكّر جهازك دخول الأستاذ لمدة ٣٠ يومًا.</p>}
    </section></main>;
}

function TeacherHome({ initialLesson }: { initialLesson: LessonId }) {
  const [view, setView] = useState<'roster' | 'library'>('roster');
  const [lesson, setLesson] = useState<LessonId>(initialLesson);
  function choose(id: LessonId) {
    setLesson(id);
    const url = new URL(window.location.href);
    url.searchParams.set('lessonId', id); history.replaceState(null, '', url);
  }
  return <main id="main" className="workspace"><div className="workspace-header"><div><p className="overline">الأستاذ أيمن السعيد شريف</p><h1>لوحة الفصل</h1></div>
    <div className="segmented" role="group" aria-label="أقسام لوحة الفصل"><button aria-pressed={view === 'roster'} onClick={() => setView('roster')}>الطلاب والنتائج</button><button aria-pressed={view === 'library'} onClick={() => setView('library')}>الدروس</button></div></div>
    {view === 'library' ? <Library teacher/> : <><div className="lesson-picker"><label>نتائج الدرس<select value={lesson} onChange={event => { const id = event.currentTarget.value; if (isLessonId(id)) choose(id); }}>{Object.entries(lessons).map(([id, item]) => <option key={id} value={id}>{item.title}</option>)}</select></label>
      <a className="text-action" href={'/lessons/teacher/' + lesson + '/'}>فتح الدرس للحصة ←</a></div><Roster key={lesson} lesson={lesson}/></>}
  </main>;
}

export default function Portal() {
  const [session, setSession] = useState<Session | null>(null);
  const [initialLesson, setInitialLesson] = useState<LessonId>(defaultLesson);
  const [initialTeacher, setInitialTeacher] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams(location.search);
    const incoming = params.get('lessonId');
    if (isLessonId(incoming)) setInitialLesson(incoming);
    setInitialTeacher(isLessonId(incoming) || params.get('role') === 'teacher');
    const clear = () => { setError('انتهت الجلسة. سجّل الدخول من جديد.'); setSession({role: null}); };
    const recheck = () => {
      api<Session>('portal/session', undefined, abort.signal).then(value => { setError(''); setSession(value); })
        .catch(err => { if (!abort.signal.aborted) setError(errorText(err)); });
    };
    const changed = (event: StorageEvent) => { if (event.key === 'portal-session-change') { setSession(null); recheck(); } };
    window.addEventListener('storage', changed);
    const restore = (event: PageTransitionEvent) => { if (event.persisted) { setSession(null); recheck(); } };
    window.addEventListener('portal-session-ended', clear);
    window.addEventListener('pageshow', restore);
    recheck();
    return () => { abort.abort(); window.removeEventListener('portal-session-ended', clear); window.removeEventListener('pageshow', restore); window.removeEventListener('storage', changed); };
  }, [reload]);
  async function logout() {
    setBusy(true); setError('');
    try { await api('portal/logout', {}); announceSessionChange(); setInitialTeacher(session?.role === 'teacher'); setSession({role: null}); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <div className="portal"><a className="skip" href="#main">تخطَّ إلى المحتوى</a>
    <header className="mast"><div className="mast-inner"><Brand/>{session?.role && <button className="action logout" onClick={() => void logout()} disabled={busy}>تسجيل الخروج</button>}</div></header>
    {error && <div className="top-message feedback" role="alert">{error} {!session && <button className="text-action" onClick={() => setReload(n => n + 1)}>إعادة المحاولة</button>}</div>}
    {!session ? <main id="main" className="loading" role="status">{error ? 'تعذّر فتح البوابة.' : 'جارٍ فتح دفتر لغتي…'}</main> :
      session.role === 'teacher' ? <TeacherHome initialLesson={initialLesson}/> :
      session.role === 'student' ? <main id="main" className="workspace"><div className="welcome"><p>دفتر الطالب</p><h1>أهلًا، {session.student?.name}</h1></div><Library/></main> :
      <Login initialTeacher={initialTeacher} onLogin={next => { setError(''); setSession(next); }}/>}
    <footer className="portal-footer"><span>دفتر لغتي</span><span>إعداد وإشراف الأستاذ أيمن السعيد شريف</span></footer>
  </div>;
}
