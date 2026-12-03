export const defaultLesson = 'mobile-phone-remedial';
export const lessons = {
 [defaultLesson]: {title:'الهاتف المحمول', studentPath:'/student/', teacherPath:'/teacher/'},
 satellites: {title:'الأقمار الصناعية', studentPath:'/student/satellites/', teacherPath:'/teacher/satellites/'},
} as const;
export type LessonId = keyof typeof lessons;
export function isLessonId(value:unknown):value is LessonId {
 return typeof value==='string'&&Object.hasOwn(lessons,value);
}
