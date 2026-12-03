import { isLessonId } from '../lesson-catalog';

export type Role = 'student' | 'teacher';

export function lessonDestination(value: string | null, role: Role) {
  if (!value) return null;
  const parts = value.split('/');
  const [empty, lessons, audience, slug] = parts;
  return parts.length === 4 && empty === '' && lessons === 'lessons' && audience === role && isLessonId(slug)
    ? '/lessons/' + role + '/' + slug : null;
}

export function dashboardDestination(role: Role, params: URLSearchParams) {
  const lesson = lessonDestination(params.get('next'), role);
  if (lesson) return lesson;
  if (role === 'student') return '/student';
  const query = new URLSearchParams();
  const rawLesson = params.get('lessonId');
  const section = params.get('section');
  if (isLessonId(rawLesson)) query.set('lessonId', rawLesson);
  if (section === 'students' || section === 'lessons' || section === 'results') query.set('section', section);
  const destination = params.get('destination') === 'reports' ? '/teacher/reports' : '/teacher';
  return query.size ? destination + '?' + query : destination;
}
