// Package the existing self-contained lessons without changing the public Pages files.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import catalog from '../lib/lesson-launch-assets.json' with { type: 'json' };

const root = new URL('../../', import.meta.url);
const output = new URL('../public/lesson-assets/', import.meta.url);
const style = `<style>#account-lesson-bar{position:relative;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;background:#133b40;color:white;padding:8px clamp(12px,3vw,40px);font:600 14px/1.5 Tahoma,sans-serif}#account-lesson-bar a{display:inline-flex;align-items:center;min-height:38px;color:white;text-decoration:underline;text-underline-offset:4px}#account-lesson-bar a:focus-visible{outline:2px solid #ffeab7}#account-lesson-bar span{font-weight:400}@media print{#account-lesson-bar{display:none}}</style>`;

function adapt(html, role, lessonId) {
  const back = role === 'teacher' ? '/?section=lessons&amp;lessonId=' + lessonId : '/';
  const label = role === 'teacher' ? 'العودة إلى دروس الحصة' : 'العودة إلى مكتبة الدروس';
  const bar = `<nav id="account-lesson-bar" aria-label="بوابة الدروس"><a href="${back}">→ ${label}</a><span id="account-save-status" role="status"></span></nav>`;
  const sourceHeader = /<nav class="lesson-picker"[\s\S]*?<\/nav><script>window\.__LESSON_CLOUD__=[^<]*;<\/script>/;
  if (!sourceHeader.test(html) || !html.includes('localStorage.getItem(') || !html.includes('</head>')) {
    throw new Error('Published lesson layout changed; inspect its persistence and enrollment hooks before packaging.');
  }
  return html.replace(sourceHeader, bar)
    .replace(/connect-src https:\/\/ayman-sharif-lessons\.beaminggame8\.chatgpt\.site/, "connect-src 'self'")
    .replace('</head>', style + '</head>')
    .replace(/\blocalStorage\.(getItem|setItem|removeItem)\(/g, 'window.lessonAccountStorage.$1(');
}
async function readSource(relative) {
  try {
    return await readFile(new URL(relative, root));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // Sites checkouts carry the service on its own. Pin the remote fallback to the same release.
    for (const repository of catalog.sourceRepositories) {
      const response = await fetch('https://raw.githubusercontent.com/' + repository + '/' + catalog.commit + '/' + relative);
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      if (response.status !== 404) throw new Error('Pinned lesson download failed for ' + relative + ': ' + response.status);
    }
    throw new Error('Pinned lesson is missing from both repository paths: ' + relative);
  }
}

await mkdir(output, { recursive: true });
for (const [lessonId, lesson] of Object.entries(catalog.lessons)) {
  for (const role of ['student', 'teacher']) {
    const relative = role + '/' + lesson.path + 'index.html';
    // Git for Windows may check published LF blobs out as CRLF.
    const original = (await readSource(relative)).toString('utf8').replace(/\r\n/g, '\n');
    const hash = createHash('sha256').update(original).digest('hex');
    if (hash !== lesson[role]) throw new Error('Unexpected content in ' + relative + '. Review the new release and update the manifest.');
    const compressed = gzipSync(adapt(original, role, lessonId), { level: 6 });
    if (compressed.length > 25 * 1024 * 1024) throw new Error(relative + ' exceeds the hosting asset limit.');
    await writeFile(new URL(hash + '.' + catalog.adapterVersion + '.bin', output), compressed);
    console.log('Prepared', relative, '→', compressed.length, 'bytes');
  }
}

