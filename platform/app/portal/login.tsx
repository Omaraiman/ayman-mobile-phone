import { useState } from 'react';
import { api, errorText, type Session } from './api';

export function Login({ onLogin, initialTeacher }: { onLogin: (session: Session) => void; initialTeacher: boolean }) {
  const [teacher, setTeacher] = useState(initialTeacher);
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function select(next: boolean) {
    setTeacher(next);
    setCode('');
    setError('');
  }

  async function login() {
    setBusy(true);
    setError('');
    try {
      if (teacher) await api('teacher-login', { pin: code.trim() });
      else await api('portal/login', { username: username.trim(), code: code.trim() });
      const session = await api<Session>('portal/session');
      if (!session.role) throw new Error('تعذّر تذكّر الدخول. تأكد من السماح بملفات الارتباط في المتصفح.');
      setCode('');
      onLogin(session);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return <main id="main" className="login-layout">
    <section className="login-panel" aria-labelledby="login-title">
      <h1 id="login-title">تسجيل الدخول</h1>
      <div className="role-options" role="group" aria-label="نوع الحساب">
        <button type="button" aria-pressed={!teacher} disabled={busy} onClick={() => select(false)}>أنا طالب</button>
        <button type="button" aria-pressed={teacher} disabled={busy} onClick={() => select(true)}>أنا المعلم</button>
      </div>
      <p className="intro" id="login-help">{teacher ? 'أدخل الرقم السري لفتح لوحة الفصل.' : 'استخدم اسم الدخول والرمز من بطاقة الأستاذ.'}</p>
      <form aria-describedby="login-help" onSubmit={event => { event.preventDefault(); void login(); }}>
        {!teacher && <label>اسم الدخول
          <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr"
            maxLength={64} required value={username} onChange={event => setUsername(event.target.value)}/>
        </label>}
        <label>{teacher ? 'الرقم السري للأستاذ' : 'رمز الدخول'}
          <input key={teacher ? 'teacher-code' : 'student-code'} name="password" type="password"
            inputMode={teacher ? 'numeric' : 'text'} autoComplete="current-password" dir="ltr"
            maxLength={64} required value={code} onChange={event => setCode(event.target.value)}/>
        </label>
        {error && <p className="feedback" role="alert">{error}</p>}
        <button className="action primary enter" type="submit" disabled={busy}>{busy ? 'جارٍ الدخول…' : 'دخول'}</button>
      </form>
      <p className="form-hint">{teacher ? 'يتذكّر هذا الجهاز دخول الأستاذ لمدة ٣٠ يومًا.' : 'اطلب بطاقة الدخول من الأستاذ إذا احتجت إليها.'}</p>
    </section>
    <figure className="classroom-photo">
      <img src="/library/classroom.jpg" alt=""/>
      <figcaption>لغتي · الصف الثالث الابتدائي</figcaption>
    </figure>
  </main>;
}
