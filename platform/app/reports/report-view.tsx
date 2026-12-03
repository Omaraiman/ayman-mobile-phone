'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { lessons, type LessonId } from '../../lib/lesson-catalog';
import { announceSessionChange, api, errorText, number, type Session } from '../portal/api';
import { LessonSelect } from '../portal/lesson-select';
import { teacherLocation, teacherUrl } from '../portal/navigation';
import { PortalHeader } from '../portal/portal-header';
import '../portal/portal.css';
import './report.css';

type Learner = {
  id: string; name: string; group_label: string; latest_score: number | null;
  best_score: number | null; attempt_count: number; updated_at: number;
  summary: { worksheetAnswered?: number; practiceDone?: number; quizChecked?: number };
};
type Attempt = { client_id: string; score: number; answers: (number | null)[]; assisted: boolean[]; completed_at: number };
type Question = { q: string; options: string[]; answer: number; why: string };
type AttemptDetail = { attempts: Attempt[]; questions: Question[]; learner: Learner };
const date = (value: number) => new Date(value).toLocaleString('ar-EG');
const score = (value: number) => number(value) + ' من ٢٠';

function ReportRows({ students, busy, inspect }: {
  students: Learner[]; busy: boolean; inspect: (learner: Learner) => void;
}) {
  return <div className="report-table"><table role="table">
    <thead role="rowgroup"><tr role="row"><th role="columnheader">الطالب</th><th role="columnheader">آخر درجة</th>
      <th role="columnheader">المحاولات والتقدم</th><th role="columnheader" className="no-print">التفاصيل</th></tr></thead>
    <tbody role="rowgroup">{students.map(student => <tr role="row" key={student.id}>
      <td role="cell" className="report-name"><strong>{student.name}</strong>{student.group_label && <small>{student.group_label}</small>}</td>
      <td role="cell" className="report-score">
        <span className="mobile-label">آخر درجة</span>
        {student.latest_score === null ? <span className="status neutral">لم يسلّم</span> :
          <><strong>{score(student.latest_score)}</strong>
            <span className={'status ' + (student.latest_score >= 16 ? 'done' : 'working')}>{student.latest_score >= 16 ? 'اجتاز' : 'يحتاج تدريبًا'}</span></>}
        {student.best_score !== null && student.best_score !== student.latest_score && <small>أفضل درجة {score(student.best_score)}</small>}
      </td>
      <td role="cell" className="report-progress">
        <strong>{number(student.attempt_count)} محاولة</strong>
        <details><summary>التقدم في الدرس</summary><dl>
          <div><dt>ورقة العمل</dt><dd>{number(student.summary.worksheetAnswered || 0)} من ١٠</dd></div>
          <div><dt>التدريبات</dt><dd>{number(student.summary.practiceDone || 0)}</dd></div>
          <div><dt>أسئلة الاختبار</dt><dd>{score(student.summary.quizChecked || 0)}</dd></div>
          <div><dt>آخر تحديث</dt><dd>{date(student.updated_at)}</dd></div>
        </dl></details>
      </td>
      <td role="cell" className="no-print">
        {student.attempt_count > 0 && <button className="action" disabled={busy} onClick={() => inspect(student)}>المحاولات</button>}
      </td>
    </tr>)}</tbody>
  </table></div>;
}

function Details({ detail, close }: { detail: AttemptDetail; close: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, [detail]);
  return <section className="panel attempt-details" aria-labelledby="attempt-title">
    <div className="row"><h2 id="attempt-title" tabIndex={-1} ref={title}>محاولات {detail.learner.name}</h2>
      <button className="action no-print" onClick={close}>إغلاق التفاصيل</button></div>
    {detail.attempts.map((attempt, index) => <details key={attempt.client_id} open={index === 0}>
      <summary>{score(attempt.score)} · {date(attempt.completed_at)}</summary>
      <ol>{detail.questions.map((question, i) => <li key={i}>
        <h3>{question.q}</h3>
        <p>{attempt.assisted[i] ? 'عُرض الحل قبل التحقق. لم تُحتسب درجة لهذا السؤال.' : 'إجابة الطالب: ' + (question.options[attempt.answers[i] ?? -1] || '—')}</p>
        <p>الإجابة الصحيحة: {question.options[question.answer]}</p>
        <p className="report-muted">{question.why}</p>
      </li>)}</ol>
    </details>)}
  </section>;
}

function ReportData({ lesson }: { lesson: LessonId }) {
  const [classroom, setClassroom] = useState('');
  const [students, setStudents] = useState<Learner[] | null>(null);
  const [detail, setDetail] = useState<AttemptDetail | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const detailRequest = useRef<AbortController | null>(null);
  const query = (id: string) => 'classroomId=' + encodeURIComponent(id) + '&lessonId=' + lesson;
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const { classes } = await api<{ classes: { id: string }[] }>('teacher/classes', undefined, controller.signal);
        const id = classes[0]?.id;
        if (!id) throw new Error('تعذّر العثور على سجل الفصل.');
        const result = await api<{ students: Learner[] }>('teacher/results?classroomId=' + encodeURIComponent(id) + '&lessonId=' + lesson, undefined, controller.signal);
        if (controller.signal.aborted) return;
        setClassroom(id);
        setStudents(result.students);
        setError('');
      } catch (err) {
        if (!controller.signal.aborted) setError(errorText(err));
      }
    };
    void load();
    const interval = window.setInterval(() => { if (!document.hidden) void load(); }, 30000);
    return () => {
      controller.abort();
      detailRequest.current?.abort();
      clearInterval(interval);
    };
  }, [lesson, revision]);

  async function inspect(learner: Learner) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setBusy(true);
    setError('');
    const query = 'studentId=' + encodeURIComponent(learner.id) + '&lessonId=' + lesson;
    try {
      const result = await api<Omit<AttemptDetail, 'learner'>>('teacher/attempts?' + query, undefined, controller.signal);
      if (!controller.signal.aborted) setDetail({ ...result, learner });
    } catch (err) {
      if (!controller.signal.aborted) setError(errorText(err));
    } finally {
      if (detailRequest.current === controller) setBusy(false);
    }
  }

  async function download() {
    setError('');
    try {
      const response = await fetch('/api/teacher/export?' + query(classroom), { credentials: 'same-origin', cache: 'no-store' });
      if (response.status === 401) window.dispatchEvent(new Event('portal-session-ended'));
      if (!response.ok) throw new Error('تعذّر تنزيل النتائج. حاول مرة أخرى.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'نتائج ' + lessons[lesson].title + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (err) {
      setError(errorText(err));
    }
  }

  const visible = students?.filter(student => (student.name + ' ' + student.group_label).includes(filter.trim())) ?? [];
  return <>
    <section className="panel" aria-labelledby="report-list-title">
      <div className="row list-heading"><h2 id="report-list-title">سجل {lessons[lesson].title}</h2>
        <div className="tools no-print">
          <button className="action primary" disabled={!classroom} onClick={() => void download()}>تنزيل الدرجات</button>
          <button className="action" disabled={!classroom} onClick={() => window.print()}>طباعة السجل</button>
        </div>
      </div>
      <div className="filters no-print"><label>ابحث باسم الطالب أو الشعبة
        <input type="search" value={filter} onChange={event => setFilter(event.target.value)} />
      </label><button className="text-action" onClick={() => setRevision(n => n + 1)}>تحديث النتائج</button></div>
      {error && <p className="feedback" role="alert">{error}</p>}
      {visible.length ? <ReportRows students={visible} busy={busy} inspect={learner => void inspect(learner)}/> :
        <p className="empty">{!students ? (error ? 'أعد محاولة تحميل السجل.' : 'جارٍ تحميل النتائج…')
          : filter ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد تسليمات أو سجلات لهذا الدرس حتى الآن.'}</p>}
    </section>
    {detail && <Details detail={detail} close={() => setDetail(null)}/>}
  </>;
}

export default function ResultsApp() {
  const [lesson, setLesson] = useState<LessonId>(() => teacherLocation(new URLSearchParams()).lesson);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const clear = useCallback(() => setSignedIn(false), []);
  useEffect(() => {
    const controller = new AbortController();
    setLesson(teacherLocation(new URLSearchParams(location.search)).lesson);
    if (location.hash.startsWith('#teacher-invite=')) history.replaceState(null, '', location.pathname + location.search);
    function check() {
      setSignedIn(null);
      api<Session>('portal/session', undefined, controller.signal).then(result => {
        setError('');
        setSignedIn(result.role === 'teacher');
      }).catch(err => { if (!controller.signal.aborted) setError(errorText(err)); });
    }
    function restore(event: PageTransitionEvent) { if (event.persisted) check(); }
    function changed(event: StorageEvent) { if (event.key === 'portal-session-change') check(); }
    addEventListener('portal-session-ended', clear);
    addEventListener('pageshow', restore);
    addEventListener('storage', changed);
    check();
    return () => {
      controller.abort();
      removeEventListener('portal-session-ended', clear);
      removeEventListener('pageshow', restore);
      removeEventListener('storage', changed);
    };
  }, [clear, revision]);

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api('portal/logout', {});
      announceSessionChange();
      location.assign('/?role=teacher');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return <div className="portal reports-page">
    <a className="skip" href="#main">تخطَّ إلى المحتوى</a>
    <PortalHeader>{signedIn && <button className="action logout" disabled={busy} onClick={() => void logout()}>تسجيل الخروج</button>}</PortalHeader>
    <main id="main" className="workspace">
      <a className="text-action no-print" href={teacherUrl('results', lesson)}>→ العودة إلى نتائج الاختبار</a>
      <div className="row section-head">
        <div><h1>تقارير الاختبار</h1><p>راجع المحاولات أو نزّل سجل الدرس.</p></div>
        {signedIn && <div className="no-print"><LessonSelect label="اختر الدرس" lesson={lesson} onChange={next => {
          setLesson(next);
          history.replaceState(null, '', '/teacher/reports?lessonId=' + next);
        }}/></div>}
      </div>
      {error && <div className="feedback" role="alert">{error}
        {signedIn === null && <button className="text-action" onClick={() => setRevision(n => n + 1)}>إعادة المحاولة</button>}
      </div>}
      {signedIn === null ? (!error && <p role="status">جارٍ فتح التقارير…</p>) : signedIn ? <ReportData key={lesson} lesson={lesson}/> :
        <section className="panel"><h2>تسجيل دخول المعلم</h2><p>سجّل الدخول لعرض تقارير الفصل.</p>
          <a className="action primary" href={'/?role=teacher&destination=reports&lessonId=' + lesson}>دخول المعلم</a>
        </section>}
    </main>
  </div>;
}
