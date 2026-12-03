import { useState } from 'react';
import type { LessonId } from '../../lib/lesson-catalog';
import { Library } from './library';
import { teacherUrl, type TeacherSection } from './navigation';
import { Classroom } from './roster';

const sections = [
  { id: 'results', title: 'النتائج' },
  { id: 'students', title: 'الطلاب' },
  { id: 'lessons', title: 'الدروس' },
] as const;

export function TeacherWorkspace({ section, initialLesson }: { section: TeacherSection; initialLesson: LessonId }) {
  const [lesson, setLesson] = useState<LessonId>(initialLesson);
  function choose(id: LessonId) {
    setLesson(id);
    history.replaceState(null, '', teacherUrl(section, id));
  }
  return <main id="main" className="workspace">
    <div className="workspace-header">
      <h1>لوحة الفصل</h1>
    </div>
    <nav className="classroom-nav" aria-label="أقسام لوحة الفصل">
      {sections.map(item => <a key={item.id} href={teacherUrl(item.id, lesson)}
        aria-current={section === item.id ? 'page' : undefined}>{item.title}</a>)}
    </nav>
    {section === 'lessons'
      ? <Library teacher/>
      : <Classroom key={section} section={section} lesson={lesson} chooseLesson={choose}/>}
  </main>;
}
