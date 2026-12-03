import { defaultLesson, isLessonId, type LessonId } from '../../lib/lesson-catalog';

export type TeacherSection = 'results' | 'students' | 'lessons';

type TeacherLocation = {
  section: TeacherSection;
  lesson: LessonId;
  teacherLogin: boolean;
};

export function teacherLocation(params: URLSearchParams): TeacherLocation {
  const page = params.get('section');
  const section: TeacherSection = page === 'students' || page === 'lessons' ? page : 'results';
  const rawLesson = params.get('lessonId');
  const lesson: LessonId = isLessonId(rawLesson) ? rawLesson : defaultLesson;
  return {
    section, lesson,
    teacherLogin: params.get('role') === 'teacher' || !!rawLesson || !!page,
  };
}

export function teacherUrl(section: TeacherSection, lesson: LessonId) {
  return '/teacher?section=' + section + '&lessonId=' + lesson;
}
