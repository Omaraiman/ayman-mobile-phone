import { defaultLesson, isLessonId, type LessonId } from '../../lib/lesson-catalog';

export type TeacherSection = 'results' | 'students' | 'lessons';

type TeacherLocation = {
  section: TeacherSection;
  lesson: LessonId;
  teacherLogin: boolean;
  returnToReports: boolean;
};

export function teacherLocation(params: URLSearchParams): TeacherLocation {
  const page = params.get('section');
  const section: TeacherSection = page === 'students' || page === 'lessons' ? page : 'results';
  const rawLesson = params.get('lessonId');
  const lesson: LessonId = isLessonId(rawLesson) ? rawLesson : defaultLesson;
  return {
    section, lesson,
    teacherLogin: params.get('role') === 'teacher' || !!rawLesson || !!page,
    returnToReports: params.get('destination') === 'reports',
  };
}

export function teacherUrl(section: TeacherSection, lesson: LessonId) {
  return '/?section=' + section + '&lessonId=' + lesson;
}
