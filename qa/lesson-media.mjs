import assert from 'node:assert/strict';

async function station(page, name) {
  await page.evaluate(hash => { location.hash = hash; }, name);
}

async function verifyVideo(page, panel) {
  const video = page.locator(panel + ' video');
  await video.waitFor();
  await page.waitForFunction(selector => {
    const item = document.querySelector(selector + ' video');
    return item?.readyState >= 1 && item.duration > 60;
  }, panel, { timeout: 30000 });
  assert.equal(await video.evaluate(item => new URL(item.currentSrc).origin), new URL(page.url()).origin);
  assert.match(await video.getAttribute('src'), /^\/lesson-assets\/.*\.mp4$/);
  await page.locator(panel).getByRole('button', { name: 'تشغيل الفيديو', exact: true }).click();
  await page.waitForFunction(selector => {
    const element = document.querySelector(selector + ' video');
    return element?.currentTime > .1 && !element.paused;
  }, panel, { timeout: 20000 });
}

export async function verifyLessonMedia(page) {
  await station(page, 'story');
  const image = page.locator('.story-picture img');
  await image.waitFor();
  await image.evaluate(item => item.decode());
  assert.equal(await image.evaluate(item => new URL(item.src).origin), new URL(page.url()).origin);

  await station(page, 'watch');
  await verifyVideo(page, '#lesson-video-panel');
  await page.getByRole('tab', { name: 'قراءة النص', exact: true }).click();
  await verifyVideo(page, '#story-video-panel');

  await station(page, 'game');
  const pair = page.locator('.match-columns > div');
  await pair.first().getByRole('button').first().click();
  await page.getByText('الآن اختر المعنى المناسب.', { exact: true }).waitFor();
  await pair.last().getByRole('button').nth(1).click();
  await page.getByText('أحسنت، طابقت الكلمة بمعناها.', { exact: true }).waitFor();
}
