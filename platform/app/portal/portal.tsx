'use client';

import { useEffect, useState } from 'react';
import { Library } from './library';
import { Login } from './login';
import { teacherLocation } from './navigation';
import { PortalHeader } from './portal-header';
import { TeacherWorkspace } from './teacher-workspace';
import { announceSessionChange, api, errorText, type Session } from './api';
import { dashboardDestination, type Role } from '../../lib/portal/routes';
import './portal.css';

export default function Portal({ area }: { area?: Role }) {
  const [session, setSession] = useState<Session | null>(null);
  const [entry, setEntry] = useState(() => teacherLocation(new URLSearchParams()));
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setEntry(teacherLocation(new URLSearchParams(location.search)));
    const clear = () => {
      setError('انتهت الجلسة. سجّل الدخول من جديد.');
      setSession({role: null});
    };
    const recheck = () => {
      api<Session>('portal/session', undefined, controller.signal)
        .then(value => {
          if (value.role && value.role !== area) {
            location.replace(dashboardDestination(value.role, new URLSearchParams(location.search)));
            return;
          }
          if (!value.role && area) { location.replace('/?role=' + area); return; }
          setError('');
          setSession(value);
        })
        .catch(err => { if (!controller.signal.aborted) setError(errorText(err)); });
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) { setSession(null); recheck(); }
    };
    const changed = (event: StorageEvent) => {
      if (event.key === 'portal-session-change') { setSession(null); recheck(); }
    };
    window.addEventListener('storage', changed);
    window.addEventListener('pageshow', restore);
    window.addEventListener('portal-session-ended', clear);
    recheck();
    return () => {
      controller.abort();
      window.removeEventListener('storage', changed);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('portal-session-ended', clear);
    };
  }, [reload, area]);

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api('portal/logout', {});
      announceSessionChange();
      if (area) { location.assign('/?role=' + area); return; }
      const currentLocation = teacherLocation(new URLSearchParams(location.search));
      setEntry({ ...currentLocation, teacherLogin: session?.role === 'teacher' });
      setSession({ role: null });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return <div className="portal">
    <a className="skip" href="#main">تخطَّ إلى المحتوى</a>
    <PortalHeader>{session?.role && <button className="action logout" onClick={() => void logout()} disabled={busy}>تسجيل الخروج</button>}</PortalHeader>
    {error && <div className="top-message feedback" role="alert">{error}
      {!session && <button className="text-action" onClick={() => setReload(n => n + 1)}>إعادة المحاولة</button>}
    </div>}
    {!session ? <main id="main" className="loading" role="status">{error ? 'تعذّر فتح البوابة.' : 'جارٍ فتح دفتر لغتي…'}</main>
      : session.role === 'teacher' ? <TeacherWorkspace section={entry.section} initialLesson={entry.lesson}/>
      : session.role === 'student' ? <main id="main" className="workspace student-workspace">
        <div className="student-intro"><p>أهلًا، <b>{session.student?.name}</b></p><h1 id="library-heading">مكتبة الدروس</h1></div>
        <Library/>
      </main>
      : <Login initialTeacher={entry.teacherLogin} onLogin={next => {
        announceSessionChange();
        setError('');
        if (next.role) location.assign(dashboardDestination(next.role, new URLSearchParams(location.search)));
      }}/>}
  </div>;
}
