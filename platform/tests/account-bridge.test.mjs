import test from 'node:test';
import assert from 'node:assert/strict';
import { accountLessons, flushWork, lessonPrefix, recordWork } from '../public/account-bridge/queue.js';

class MemoryStorage {
  #values = new Map();
  get length() { return this.#values.size; }
  key(i) { return [...this.#values.keys()][i] ?? null; }
  getItem(key) { return this.#values.get(key) ?? null; }
  setItem(key, value) { this.#values.set(key, value); }
}
function state(id) {
  return {
    worksheet: ['جواب', ''], activities: {}, practice: {}, attempts: [],
    quiz: { checked: Array(20).fill(Boolean(id)), finished: Boolean(id), id },
  };
}
const receipt = body => Response.json({ saved: true, lessonId: body.lessonId, submittedAttempts: body.attempts.length });

test('retain attempts through reset, lost acknowledgement and a different login', async () => {
  const storage = new MemoryStorage();
  const prefix = lessonPrefix('student-a', 'satellites');
  recordWork(storage, prefix, state('attempt-1'));
  recordWork(storage, prefix, state('attempt-2'));
  recordWork(storage, prefix, state(''));
  const delivered = new Set();
  let posts = 0;
  const send = async (_, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.accountId, 'student-a');
    assert.equal(body.lessonId, 'satellites');
    assert.deepEqual(body.attempts.map(a => a.id), ['attempt-1', 'attempt-2']);
    for (const attempt of body.attempts) delivered.add(attempt.id);
    if (++posts === 1) throw Error('network disconnected');
    return receipt(body);
  };
  await assert.rejects(flushWork('student-a', 'satellites', storage, send));
  assert.deepEqual([...accountLessons(storage, 'student-b')], []);
  assert.equal(await flushWork('student-b', 'satellites', storage, send), false);
  assert.equal(await flushWork('student-a', 'mobile-phone-remedial', storage, send), false);
  assert.equal(await flushWork('student-a', 'satellites', storage, send), true);
  assert.equal(await flushWork('student-a', 'satellites', storage, send), false);
  assert.equal(delivered.size, 2);
});

test('a receipt for another lesson does not clear the outbox', async () => {
  const storage = new MemoryStorage();
  recordWork(storage, lessonPrefix('a', 'satellites'), state('attempt-3'));
  await assert.rejects(flushWork('a', 'satellites', storage, async () => receipt({ lessonId: 'other', attempts: [1] })));
  let count = 0;
  await flushWork('a', 'satellites', storage, async (_, init) => { const body = JSON.parse(init.body); count += body.attempts.length; return receipt(body); });
  assert.equal(count, 1);
});

test('flushes progress changes during flight and serializes callers', async () => {
  const storage = new MemoryStorage();
  const prefix = lessonPrefix('a', 'satellites');
  recordWork(storage, prefix, state(''));
  let sends = 0;
  const send = async (_, init) => {
    const body = JSON.parse(init.body);
    if (++sends === 1) recordWork(storage, prefix, state('finished-while-sending'));
    return receipt(body);
  };
  await Promise.all([flushWork('a', 'satellites', storage, send), flushWork('a', 'satellites', storage, send)]);
  assert.equal(sends, 2);
});

