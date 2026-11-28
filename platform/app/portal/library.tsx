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
  return <section aria-labelledby="library-heading">
    <div className="section-title"><div><p className="overline">لغتي · الصف الثالث الابتدائي</p><h2 id="library-heading">مكتبة الدروس</h2></div></div>
    {error && <p className="feedback" role="alert">{error} <button className="text-action" onClick={() => setReload(n => n + 1)}>إعادة المحاولة</button></p>}
    <div className="lesson-shelf">{(Object.keys(lessons) as LessonId[]).map(id => {
      const entry = entries?.find(item => item.lessonId === id);
      const cover = covers[id], score = entry?.latestScore;
      const label = teacher ? 'فتح نسخة المعلم' : score != null ? 'مراجعة الدرس' : entry?.started ? 'أكمل الدرس' : 'ابدأ الدرس';
      return <article key={id} className={'lesson-card ' + (id === 'satellites' ? 'sky' : 'aqua')}>
        <div className="lesson-art" aria-hidden="true"><div className="image-mat"><img src={'/library/' + cover.image} alt=""/></div></div>
        <div className="lesson-content"><p className="page-line">صفحات الكتاب {cover.pages}</p><h3>{lessons[id].title}</h3><p>{cover.description}</p>
          {!teacher && <div className="lesson-status">{score != null ? 'آخر تسليم · ' + number(score) + ' / ٢٠' : !entries ? (error ? 'تعذّر تحميل التقدم' : 'جارٍ تحميل التقدم…') : entry?.started ? 'قيد التعلّم' : 'لم تبدأ بعد'}</div>}
          <a className="action primary" aria-label={label + ' · ' + lessons[id].title} href={'/lessons/' + (teacher ? 'teacher' : 'student') + '/' + id + '/'}>{label}<span aria-hidden="true">←</span></a>
        </div></article>;
    })}</div></section>;
}
