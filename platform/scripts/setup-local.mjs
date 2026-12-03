import { createHash, randomBytes, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import './sites-env.mjs';

// Wrangler uses the same local binding and persistence directory as npm start.
const configuration = '.sites-runtime/classroom-local.json';
writeFileSync(configuration, JSON.stringify({
  name: 'classroom-local',
  compatibility_date: '2026-05-15',
  d1_databases: [{
    binding: 'DB',
    database_name: 'site-creator-d1',
    database_id: '00000000-0000-4000-8000-000000000000',
    migrations_dir: '../drizzle',
  }],
}));
const migration = spawnSync(process.execPath, [
  'node_modules/wrangler/bin/wrangler.js', 'd1', 'migrations', 'apply', 'DB',
  '--local', '--persist-to', '.wrangler/state', '--config', configuration,
], { stdio: 'inherit' });
if (migration.error) throw migration.error;
if (migration.status !== 0) process.exit(migration.status || 1);

if (!existsSync('.dev.vars')) {
  const pin = randomInt(0, 100000000).toString().padStart(8, '0');
  const pepper = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(pepper + ':' + pin).digest('hex');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const classroom = Array.from(randomBytes(8), byte => alphabet[byte % alphabet.length]).join('');
  const settings = [
    'LESSON_TEACHER_PIN_PEPPER=' + pepper,
    'LESSON_TEACHER_PIN_HASH=' + hash,
    'LESSON_DEFAULT_CLASS_CODE=' + classroom,
  ];
  writeFileSync('.dev.vars', settings.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  mkdirSync('.sites-runtime', { recursive: true });
  writeFileSync('.sites-runtime/local-teacher-pin.txt', pin + '\n', { mode: 0o600 });
  console.log('Local teacher PIN is in .sites-runtime/local-teacher-pin.txt');
}
