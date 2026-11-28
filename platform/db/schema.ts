import {sqliteTable,text,integer,uniqueIndex,index} from 'drizzle-orm/sqlite-core';
export const classrooms=sqliteTable('classrooms',{
 id:text('id').primaryKey(),ownerId:text('owner_id').notNull(),label:text('label').notNull(),code:text('code').notNull(),createdAt:integer('created_at').notNull()
},t=>[uniqueIndex('classrooms_code_unique').on(t.code),index('classrooms_owner').on(t.ownerId)]);
export const learnerAccounts = sqliteTable('learner_accounts', {
 id:text('id').primaryKey(), username:text('username').notNull(), name:text('name').notNull(),
 codeHash:text('code_hash').notNull(), archived:integer('archived').notNull().default(0),
 createdAt:integer('created_at').notNull()
}, t=>[uniqueIndex('learner_username').on(t.username)]);
export const studentSessions = sqliteTable('student_sessions', {
 tokenHash:text('token_hash').primaryKey(), accountId:text('account_id').notNull().references(()=>learnerAccounts.id),
 expiresAt:integer('expires_at').notNull()
}, t=>[index('student_sessions_account').on(t.accountId), index('student_sessions_expiry').on(t.expiresAt)]);
export const studentLoginLimits = sqliteTable('student_login_limits', {
 key:text('key').primaryKey(), attempts:integer('attempts').notNull(), windowStartedAt:integer('window_started_at').notNull()
}, t=>[index('student_limits_window').on(t.windowStartedAt)]);
export const students=sqliteTable('students',{
 accountId:text('account_id').references(()=>learnerAccounts.id),
 id:text('id').primaryKey(),classroomId:text('classroom_id').notNull().references(()=>classrooms.id),lessonId:text('lesson_id').notNull().default('mobile-phone-remedial'),name:text('name').notNull(),groupLabel:text('group_label').notNull(),tokenHash:text('token_hash').notNull(),summary:text('summary').notNull().default('{}'),createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull()
},t=>[index('students_classroom').on(t.classroomId),index('students_classroom_lesson').on(t.classroomId,t.lessonId,t.updatedAt),index('students_account_lesson').on(t.accountId,t.lessonId)]);
export const attempts=sqliteTable('attempts',{
 id:text('id').primaryKey(),studentId:text('student_id').notNull().references(()=>students.id),clientId:text('client_id').notNull(),score:integer('score').notNull(),answers:text('answers').notNull(),assisted:text('assisted').notNull(),completedAt:integer('completed_at').notNull()
},t=>[uniqueIndex('attempts_student_client').on(t.studentId,t.clientId),index('attempts_student_date').on(t.studentId,t.completedAt)]);
export const teacherSessions=sqliteTable('teacher_sessions',{
 tokenHash:text('token_hash').primaryKey(),credentialVersion:text('credential_version').notNull(),createdAt:integer('created_at').notNull(),expiresAt:integer('expires_at').notNull()
},t=>[index('teacher_sessions_expiry').on(t.expiresAt)]);
export const teacherLoginLimits=sqliteTable('teacher_login_limits',{
 key:text('key').primaryKey(),attempts:integer('attempts').notNull(),windowStartedAt:integer('window_started_at').notNull()
});
