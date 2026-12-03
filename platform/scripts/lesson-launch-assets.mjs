// Generate ordinary web assets from the verified standalone releases.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import catalog from '../lib/lesson-launch-assets.json' with { type: 'json' };

const root = new URL('../../', import.meta.url);
const output = new URL('../public/lesson-assets/', import.meta.url);
const limit = 25 * 1024 * 1024;
const extensions = { 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png', 'font/woff2': 'woff2' };
const mimePattern = /data:(video\/mp4|image\/jpeg|image\/png|font\/woff2);base64,/g;
const endOfBase64 = /[^A-Za-z0-9+/=]/g;
const hashOf = bytes => createHash('sha256').update(bytes).digest('hex');

async function readSource(relative) {
  try {
    return await readFile(new URL(relative, root), 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    for (const repository of catalog.sourceRepositories) {
      const path = 'https://raw.githubusercontent.com/' + repository + '/' + catalog.commit + '/' + relative;
      const response = await fetch(path, { signal: AbortSignal.timeout(90000) });
      if (response.ok) return response.text();
      if (response.status !== 404) throw new Error('Pinned lesson download failed for ' + relative + ': ' + response.status);
    }
    throw new Error('Pinned lesson is missing: ' + relative);
  }
}

function extract(html, relative) {
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)];
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (styles.length !== 2 || scripts.length !== 2 || !scripts[0][1].startsWith('window.__LESSON_CLOUD__=')
    || !html.includes('<div id="root"></div>') || !scripts[1][1].includes('localStorage.getItem(')) {
    throw new Error('The verified lesson structure changed: ' + relative);
  }
  const javascript = scripts[1][1]
    .replace(/\blocalStorage\.(getItem|setItem|removeItem)\(/g, 'window.lessonAccountStorage.$1(')
    .replaceAll('الفيديو محفوظ داخل الدرس · بدون إنترنت', 'فيديو شرح الدرس')
    .replaceAll('تعذر تحميل الشرح المضمّن. أعد فتح الملف في متصفح حديث، أو اختر قراءة النص.', 'تعذّر تحميل الشرح. تحقق من الاتصال ثم حاول مرة أخرى، أو اختر قراءة النص.')
    .replaceAll('تعذر تحميل الفيديو المضمّن. أعد فتح ملف الدرس في متصفح حديث، أو تابع من محطة قراءة القصة.', 'تعذّر تحميل الفيديو. تحقق من الاتصال ثم حاول مرة أخرى، أو تابع من محطة القراءة.');
  return { javascript, css: styles[0][1] };
}

async function save(name, bytes) {
  if (bytes.length > limit) throw new Error('Asset exceeds the hosting limit: ' + name);
  await writeFile(new URL(name, output), bytes);
}

const media = new Map();
function externalize(value) {
  const parts = [];
  let cursor = 0;
  for (const match of value.matchAll(mimePattern)) {
    const start = match.index + match[0].length;
    endOfBase64.lastIndex = start;
    const end = endOfBase64.exec(value)?.index ?? value.length;
    if (end - start < 16 || end % 4 !== start % 4) continue;
    const bytes = Buffer.from(value.slice(start, end), 'base64');
    const mime = match[1];
    const name = hashOf(bytes) + '.' + extensions[mime];
    if (!media.has(name)) media.set(name, bytes);
    parts.push(value.slice(cursor, match.index), '/lesson-assets/' + name);
    cursor = end;
  }
  return parts.join('') + value.slice(cursor);
}

await mkdir(output, { recursive: true });
for (const lesson of Object.values(catalog.lessons)) {
  for (const role of ['student', 'teacher']) {
    const relative = role + '/' + lesson.path + 'index.html';
    const original = (await readSource(relative)).replace(/\r\n/g, '\n');
    const hash = hashOf(original);
    if (hash !== lesson[role]) throw new Error('Checksum mismatch: ' + relative);
    const { javascript, css } = extract(original, relative);
    const name = hash + '.' + catalog.adapterVersion;
    const script = Buffer.from(externalize(javascript));
    const style = Buffer.from(externalize(css));
    await save(name + '.js', script);
    await save(name + '.css', style);
    console.log('Prepared', relative, '→', script.length + style.length, 'bytes of code and styles');
  }
}
for (const [name, bytes] of media) await save(name, bytes);
console.log('Prepared', media.size, 'shared images, fonts and videos');
