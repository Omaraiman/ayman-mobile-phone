import { useEffect, useState } from 'react';
import { lessons, type LessonId } from '../../lib/lesson-catalog';
import { api, errorText, number, type LibraryEntry } from './api';

const covers: Record<LessonId, { image: string; pages: string; description: string }> = {
  'mobile-phone-remedial': { image: 'phone.jpg', pages: '١٤٠ – ١٥٠', description: 'نرافق فوازًا في زيارة ونتعلّم متى نضع الهاتف جانبًا.' },
  satellites: { image: 'satellite.jpg', pages: '١٥١ – ١٦١', description: 'نكتشف مع دانية كيف تصل صور التلفاز من مكان إلى آخر.' },
};
export function Library({ teacher = false }: { teacher?: boolean }) {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (teacher) return;
    const updated = () => setReload(n => n + 1);
    window.addEventListener('portal-library-updated', updated);
    window.dispatchEvent(new Event('portal-student-ready'));
    return () => window.removeEventListener('portal-library-updated', updated);
  }, [teacher]);
  useEffect(() => {
    if (teacher) return;
    const abort = new AbortController();
    setError('');
    api<{lessons: LibraryEntry[]}>('portal/library', undefined, abort.signal)
      .then(data => setEntries(data.lessons))
      .catch(err => { if (!abort.signal.aborted) setError(errorText(err)); });
    return () => abort.abort();
  }, [teacher, reload]);
  return <section aria-labelledby={teacher ? 'teacher-library-heading' : 'library-heading'} className="library">
    {teacher && <div className="section-head"><h2 id="teacher-library-heading">دروس الحصة</h2><p>اختر الدرس الذي تريد عرضه للطلاب.</p></div>}
    {error && <p className="feedback" role="alert">{error} <button className="text-action" onClick={() => setReload(n => n + 1)}>إعادة المحاولة</button></p>}
    <div className="lesson-shelf">{(Object.keys(lessons) as LessonId[]).map(id => {
      const entry = entries?.find(item => item.lessonId === id);
      const cover = covers[id], score = entry?.latestScore;
      const label = teacher ? 'فتح نسخة المعلم' : score != null ? 'مراجعة الدرس' : entry?.started ? 'أكمل الدرس' : 'ابدأ الدرس';
      const status = score != null ? 'نتيجتك ' + number(score) + ' من ٢٠'
        : entry?.started ? 'قيد التعلّم' : entries ? 'لم تبدأ بعد' : error ? 'تعذّر تحميل التقدم' : 'جارٍ تحميل التقدم…';
      return <article key={id} className={'lesson-card ' + (id === 'satellites' ? 'sky' : 'aqua')}>
        <div className="lesson-art"><img src={'/library/' + cover.image} alt=""/></div>
        <div className="lesson-content">
          <p className="page-line">ص {cover.pages}</p>
          {teacher ? <h3>{lessons[id].title}</h3> : <h2>{lessons[id].title}</h2>}
          <p className="lesson-description">{cover.description}</p>
        </div>
        <div className="lesson-actions">
          {!teacher && <span className={score != null ? 'status done' : entry?.started ? 'status working' : 'status neutral'}>{status}</span>}
          <a className="action primary" aria-label={label + ' · ' + lessons[id].title}
            href={'/lessons/' + (teacher ? 'teacher' : 'student') + '/' + id}>{label}<span aria-hidden="true">←</span></a>
        </div>
      </article>;
    })}</div></section>;
}
