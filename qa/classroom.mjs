import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { verifyLessonMedia } from './lesson-media.mjs';

const base = new URL(process.env.CLASSROOM_ORIGIN ?? 'http://127.0.0.1:8789');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Use a local classroom database');
const url = path => new URL(path, base).href;
const pin = (await readFile(new URL('../platform/.sites-runtime/local-teacher-pin.txt', import.meta.url), 'utf8')).trim();
const artifacts = new URL('./test-results/', import.meta.url);
await mkdir(artifacts, { recursive: true });
const questions = JSON.parse(await readFile(new URL('../platform/lib/satellites-questions.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CLASSROOM_CHROMIUM });
const desktop = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const teacher = await desktop.newPage();
const student = await phone.newPage();
const errors = [];
for (const page of [teacher, student]) page.on('pageerror', error => errors.push(error.message));
teacher.on('dialog', dialog => dialog.accept());
const mobileLesson = 'mobile-phone-remedial';
const satelliteLesson = 'satellites';
const inArabic = number => number.toLocaleString('ar-EG');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const teacherSection = (name) => teacher.getByRole('navigation', { name: 'أقسام لوحة الفصل' })
  .getByRole('link', { name, exact: true });
async function api(context, path) {
  const response = await context.request.get(url('/api/' + path));
  assert.equal(response.status(), 200, path);
  return response.json();
}
async function screenshot(page, name) {
  await page.screenshot({ path: fileURLToPath(new URL(name + '.png', artifacts)), fullPage: true });
}
async function signInStudent(card) {
  await student.goto(url('/'));
  await button(student, 'أنا طالب').click();
  await student.getByLabel('اسم الدخول').fill(card.username);
  await student.getByLabel('رمز الدخول').fill(card.code);
  await button(student, 'دخول').click();
}
async function quiz(page, correct) {
  await page.evaluate(() => { location.hash = 'quiz'; });
  for (const [index, question] of questions.entries()) {
    await button(page, 'السؤال ' + inArabic(index + 1)).click();
    await page.locator('.choices button').nth(index < correct ? question.answer : (question.answer + 1) % 4).click();
    await button(page, 'تحقق من الإجابة').click();
  }
  await button(page, 'إنهاء الاختبار وإظهار النتيجة').click();
}
function row(card) { return teacher.locator('.roster-list article').filter({ hasText: card.username }); }
async function cardAt(index) {
  const item = teacher.locator('.credentials article').nth(index);
  await item.waitFor();
  const [username, code] = await item.locator('dd').allTextContents();
  return { username, code };
}
async function noOverflow(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

try {
  assert.equal((await phone.request.get(url('/api/portal/accounts'))).status(), 401);
  for (const role of ['student', 'teacher']) {
    const response = await phone.request.get(url('/' + role), { maxRedirects: 0 });
    assert.equal(response.status(), 303);
    assert.equal(response.headers().location, '/?role=' + role);
  }
  assert.equal((await phone.request.get(url('/lessons/teacher/satellites'), { maxRedirects: 0 })).status(), 303);
  await student.setViewportSize({ width: 320, height: 844 });
  await student.goto(url('/'));
  await heading(student, 'تسجيل الدخول').waitFor();
  await noOverflow(student);
  await student.keyboard.press('Tab');
  assert.equal(await student.evaluate(() => document.activeElement?.textContent), 'تخطَّ إلى المحتوى');
  await student.evaluate(() => document.activeElement?.blur());
  await student.setViewportSize({ width: 390, height: 844 });
  await screenshot(student, 'login-mobile');

  await teacher.goto(url('/'));
  await button(teacher, 'أنا المعلم').click();
  await teacher.getByLabel('الرقم السري للأستاذ').fill(pin);
  await button(teacher, 'دخول').click();
  await heading(teacher, 'لوحة الفصل').waitFor();
  assert.equal(new URL(teacher.url()).pathname, '/teacher');
  const cookie = (await desktop.cookies()).find(item => /ayman_teacher/.test(item.name));
  assert.ok(cookie?.httpOnly);
  assert.equal(cookie.sameSite, 'Strict');
  assert.ok(cookie.expires - Date.now() / 1000 > 29 * 86400);
  await teacher.reload();
  await heading(teacher, 'نتائج الاختبار').waitFor();
  assert.equal(await teacherSection('النتائج').getAttribute('aria-current'), 'page');
  assert.equal(await teacher.getByLabel('أسماء الطلاب').count(), 0);
  await teacherSection('الطلاب').click();
  await heading(teacher, 'حسابات الطلاب').waitFor();
  assert.equal(await teacherSection('الطلاب').getAttribute('aria-current'), 'page');
  assert.equal(await teacher.getByLabel('نتائج الدرس').count(), 0);
  assert.equal(await teacher.getByLabel('أسماء الطلاب').isVisible(), false);
  await button(teacher, 'إضافة طلاب').click();
  const sampleName = 'طالب اختبار الواجهة ' + Date.now().toString().slice(-7);
  await teacher.getByLabel('أسماء الطلاب').fill(sampleName + '\n' + sampleName);
  await button(teacher, 'إنشاء بطاقات الدخول').click();
  const first = await cardAt(0);
  const second = await cardAt(1);
  assert.notEqual(first.username, second.username);
  assert.notEqual(first.code, second.code);
  await teacher.emulateMedia({ media: 'print' });
  assert.equal(await teacher.locator('.credentials article:visible').count(), 2);
  assert.equal(await heading(teacher, 'لوحة الفصل').isVisible(), false);
  assert.equal((await teacher.pdf({ format: 'A4', preferCSSPageSize: true })).subarray(0, 4).toString(), '%PDF');
  await teacher.emulateMedia({ media: 'screen' });
  await button(teacher, 'إخفاء البطاقات').click();
  await teacher.getByLabel('ابحث عن طالب').fill(sampleName);
  await noOverflow(teacher);
  await screenshot(teacher, 'teacher-students-desktop');

  await signInStudent(first);
  await heading(student, 'مكتبة الدروس').waitFor();
  assert.equal(new URL(student.url()).pathname, '/student');
  const teacherGuard = await phone.request.get(url('/teacher/reports'), { maxRedirects: 0 });
  assert.equal(teacherGuard.headers().location, '/student');
  await noOverflow(student);
  await student.getByText('لم تبدأ بعد', { exact: true }).last().waitFor();
  for (const cover of await student.locator('.lesson-art img').all()) {
    await cover.evaluate(image => image.decode());
    assert.ok((await cover.boundingBox())?.height > 60, 'Lesson art must remain visible on phones');
  }
  const startButtons = await student.getByRole('link', { name: /^ابدأ الدرس ·/ }).all();
  assert.equal(startButtons.length, 2);
  for (const start of startButtons) {
    const box = await start.boundingBox();
    assert.ok(box && box.y + box.height < 844, 'Keep both lesson actions within the first phone screen');
  }
  await screenshot(student, 'library-mobile');
  await student.getByRole('link', { name: /ابدأ الدرس · الهاتف المحمول/ }).click();
  await student.locator('#root').locator('h1').first().waitFor();
  await student.getByRole('link', { name: /مكتبة الدروس/ }).click();
  await student.getByRole('link', { name: /ابدأ الدرس · الأقمار الصناعية/ }).click();
  await student.locator('#root').locator('h1').first().waitFor();
  await verifyLessonMedia(student);
  await quiz(student, 15);
  await student.locator('#account-save-status').getByText(/تم تسليم اختبار الأقمار الصناعية/).waitFor();
  let entry = (await api(phone, 'portal/library')).lessons.find(item => item.lessonId === satelliteLesson);
  assert.equal(entry.latestScore, 15);
  assert.equal(entry.attemptCount, 1);
  assert.equal(await student.getByText(/أحسنت، اجتزت الاختبار/).count(), 0);

  await button(student, 'محاولة جديدة').click();
  await button(student, 'ابدأ المحاولة الجديدة').click();
  await phone.setOffline(true);
  await quiz(student, 16);
  await heading(student, 'أحسنت، اجتزت الاختبار!').waitFor();
  await student.locator('#account-save-status').getByText(/بانتظار الاتصال|بانتظار إرسال/).waitFor();
  await phone.setOffline(false);
  await student.locator('#account-save-status').getByText(/تم تسليم اختبار الأقمار الصناعية/).waitFor();
  entry = (await api(phone, 'portal/library')).lessons.find(item => item.lessonId === satelliteLesson);
  assert.equal(entry.latestScore, 16);
  assert.equal(entry.attemptCount, 2);
  await student.reload();
  await student.locator('#account-save-status').getByText(/تم تسليم اختبار الأقمار الصناعية/).waitFor();
  assert.equal((await api(phone, 'portal/library')).lessons.find(item => item.lessonId === satelliteLesson).attemptCount, 2);

  await teacherSection('النتائج').click();
  await teacher.getByLabel('نتائج الدرس').selectOption(satelliteLesson);
  await row(first).getByText('١٦ من ٢٠', { exact: true }).waitFor();
  await row(first).getByText('٢ محاولة', { exact: true }).waitFor();
  await teacher.getByLabel('ابحث عن طالب').fill(sampleName);
  await screenshot(teacher, 'teacher-results-desktop');
  await teacher.getByRole('link', { name: /التقارير والتنزيل/ }).click();
  await heading(teacher, 'تقارير الاختبار').waitFor();
  assert.equal(new URL(teacher.url()).pathname, '/teacher/reports');
  const result = teacher.getByRole('row').filter({ hasText: sampleName }).filter({ hasText: '١٦ من ٢٠' });
  await teacher.setViewportSize({ width: 320, height: 844 });
  await result.waitFor();
  await noOverflow(teacher);
  await screenshot(teacher, 'teacher-reports-mobile');
  await teacher.setViewportSize({ width: 1366, height: 900 });
  await result.getByRole('button', { name: 'المحاولات' }).click();
  await heading(teacher, questions[0].q).waitFor();
  const downloadPromise = teacher.waitForEvent('download');
  await button(teacher, 'تنزيل الدرجات').click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), 'نتائج الأقمار الصناعية.csv');
  const csv = await readFile(await download.path(), 'utf8');
  assert.ok(csv.split(/\r?\n/).some(line => line.includes(sampleName) && line.includes('"16","16","2"')));
  await teacher.getByRole('link', { name: /العودة إلى نتائج الاختبار/ }).click();
  await row(first).getByText('١٦ من ٢٠', { exact: true }).waitFor();
  await teacher.getByLabel('نتائج الدرس').selectOption(mobileLesson);
  await row(first).getByText('٠ محاولة', { exact: true }).waitFor();
  await teacherSection('الدروس').click();
  await heading(teacher, 'دروس الحصة').waitFor();
  await teacher.getByRole('link', { name: /فتح نسخة المعلم · الأقمار الصناعية/ }).click();
  await teacher.locator('#root').locator('h1').first().waitFor();
  await teacher.evaluate(() => { location.hash = 'quiz'; });
  await button(teacher, 'عرض حل المعلم').click();
  await teacher.getByText(/عُرض حل المعلم؛ هذا السؤال للمناقشة ولا يمنح درجة/).waitFor();
  assert.equal(await button(teacher, 'تحقق من الإجابة').isEnabled(), false);
  await teacher.getByRole('link', { name: /العودة إلى دروس الحصة/ }).click();
  await heading(teacher, 'دروس الحصة').waitFor();
  assert.equal(await teacherSection('الدروس').getAttribute('aria-current'), 'page');
  assert.equal(new URL(teacher.url()).searchParams.get('lessonId'), satelliteLesson);
  await teacherSection('الطلاب').click();

  await student.getByRole('link', { name: /مكتبة الدروس/ }).click();
  await button(student, 'تسجيل الخروج').click();
  await heading(student, 'تسجيل الدخول').waitFor();
  await signInStudent(second);
  await heading(student, 'مكتبة الدروس').waitFor();
  assert.ok((await api(phone, 'portal/library')).lessons.every(item => item.attemptCount === 0));
  await student.getByRole('link', { name: /ابدأ الدرس · الأقمار الصناعية/ }).click();
  await student.locator('#root').locator('h1').first().waitFor();
  await student.evaluate(() => { location.hash = 'quiz'; });
  await button(student, 'السؤال ١').waitFor();
  assert.equal(await heading(student, 'أحسنت، اجتزت الاختبار!').count(), 0);

  await row(second).getByRole('button', { name: 'أرشفة', exact: true }).click();
  await teacher.getByText('تمت أرشفة الحساب.', { exact: true }).waitFor();
  assert.equal((await api(phone, 'portal/session')).role, null);
  await teacher.getByLabel('الحسابات المعروضة').selectOption('archived');
  await row(second).getByRole('button', { name: 'إعادة إلى الفصل' }).click();
  await teacher.getByLabel('الحسابات المعروضة').selectOption('active');
  const resetPending = teacher.waitForResponse(response => new URL(response.url()).pathname.endsWith('/reset'));
  await row(second).getByRole('button', { name: 'تجديد الرمز' }).click();
  const reset = await resetPending;
  if (!reset.ok()) assert.fail('Reset failed with HTTP ' + reset.status() + ': ' + await reset.text());
  const renewed = await cardAt(0);
  assert.equal(renewed.username, second.username);
  assert.notEqual(renewed.code, second.code);
  await signInStudent(second);
  await student.getByRole('alert').waitFor();
  await signInStudent(renewed);
  await heading(student, 'مكتبة الدروس').waitFor();

  await button(teacher, 'تسجيل الخروج').click();
  await heading(teacher, 'تسجيل الدخول').waitFor();
  assert.equal((await desktop.request.get(url('/api/portal/accounts'))).status(), 401);
  await teacher.goto(url('/reports?lessonId=' + satelliteLesson));
  await heading(teacher, 'تسجيل الدخول').waitFor();
  await teacher.getByLabel('الرقم السري للأستاذ').fill(pin);
  await button(teacher, 'دخول').click();
  await heading(teacher, 'سجل الأقمار الصناعية').waitFor();
  assert.deepEqual(errors, []);
  console.log('Passed: browser role access, A4 cards, dual lessons, 15 and 16 scores, reveal, offline retry, shared device, archive/reset and sign-out.');
} finally {
  await browser.close();
}
