import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { localD1 } from './support/local-d1.mjs';

register('./support/worker-loader.mjs', import.meta.url);
const { sql, binding } = localD1();
const pin = String(randomInt(10000000,100000000)), pepper = randomBytes(32).toString('hex');
globalThis.portalTestEnv = { DB: binding, LESSON_TEACHER_PIN_PEPPER:pepper,
  LESSON_TEACHER_PIN_HASH:createHash('sha256').update(pepper+':'+pin).digest('hex'), LESSON_DEFAULT_CLASS_CODE:'ABCDEFGH' };
const { lessonApi } = await import('../lib/lesson-api.ts');
const { questionBanks } = await import('../lib/portal/submissions.ts');
const root = new URL('../drizzle/', import.meta.url);
const migrations = (await readdir(root)).filter(name=>name.endsWith('.sql')).sort();
const mobile = 'mobile-phone-remedial', satellites = 'satellites';
const room = 'ayman-mobile-phone-primary';
const url = 'https://class.example';
class Browser {
  cookies = new Map();
  async request(path, data, expectedStatus=200, origin=url) {
    const response = await lessonApi(new Request(url+'/api/'+path, {
      method:data ? 'POST' : 'GET',
      headers:{ 'Content-Type':'application/json', Origin:origin,
        Cookie:[...this.cookies].map(([k,v])=>k+'='+v).join('; ') },
      body:data ? JSON.stringify(data) : undefined
    }));
    const value=await response.json();
    assert.equal(response.status,expectedStatus, path+' '+JSON.stringify(value.error ?? ''));
    for (const cookie of response.headers.getSetCookie()) {
      assert.match(cookie,/HttpOnly/); assert.match(cookie,/Secure/); assert.match(cookie,/SameSite=Strict/);
      const [key,token]=cookie.split(';')[0].split('=');
      if (token) this.cookies.set(key,token); else this.cookies.delete(key);
    }
    return value;
  }
}
const quiz = (id, lesson, correct, assistedIndex=-1) => ({
  id, finished:true, checked:Array(20).fill(true), assisted:Array.from({length:20},(_,i)=>i===assistedIndex),
  answers:questionBanks[lesson].map((q,i)=>i<correct ? q.answer : (q.answer+1)%4)
});

test('Accounts, authenticated submissions, migrations and classroom history', async t => {
  const teacher=new Browser(), student=new Browser(), visitor=new Browser();
  for (const migration of migrations.slice(0,3)) sql.exec(await readFile(new URL(migration,root),'utf8'));
  sql.prepare('INSERT INTO classrooms (id,owner_id,label,code,created_at) VALUES (?,?,?,?,1)')
    .run(room,'fixture-owner','فصل تجريبي','ABCDEFGH');
  sql.prepare(`INSERT INTO students (id,classroom_id,name,group_label,token_hash,created_at,updated_at)
    VALUES ('old',?,'طالب تجريبي','','private-fixture',1,1)`).run(room);
  sql.exec("INSERT INTO attempts VALUES ('old-a','old','before-migration',12,'[]','[]',1)");
  sql.exec(await readFile(new URL('0003_learner_accounts.sql',root),'utf8'));

  let first, second;
  await t.test('preserves prior rows, restricts dashboard and blocks unsigned writes',async()=>{
    const old=sql.prepare('SELECT account_id,lesson_id FROM students WHERE id=?').get('old');
    assert.equal(old.account_id,null); assert.equal(old.lesson_id,mobile);
    assert.equal(sql.prepare("SELECT score FROM attempts WHERE id='old-a'").get().score,12);
    assert.deepEqual(await visitor.request('portal/session'),{role:null});
    await visitor.request('portal/accounts?lessonId='+mobile,null,401);
    await visitor.request('portal/sync',{},401); await visitor.request('student/sync',{},401);
    await visitor.request('lesson/enroll',{},401);
    await teacher.request('teacher-login',{pin});
    assert.deepEqual(await teacher.request('portal/session'),{role:'teacher'});
    await teacher.request('portal/accounts?lessonId='+mobile,null,403,'https://omaraiman.github.io');
    assert.equal((await teacher.request('portal/accounts?lessonId='+mobile)).legacy[0].id,'old');
  });

  await t.test('bulk issues independent credentials, including identical names and retries',async()=>{
    const body={names:['طالب تجريبي','طالب تجريبي'],requestId:crypto.randomUUID()};
    ({ cards:[first,second] }=await teacher.request('portal/accounts',body,201));
    assert.notEqual(first.username,second.username); assert.notEqual(first.id,second.id);
    await teacher.request('portal/accounts',body,409);
    await teacher.request('portal/accounts',{names:['طالب تجريبي','']},400);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM learner_accounts').get().n,2);
    const account=sql.prepare('SELECT code_hash FROM learner_accounts WHERE id=?').get(first.id);
    assert.notEqual(account.code_hash,first.code);
    await student.request('portal/login',{username:first.username,code:first.code});
    assert.equal((await student.request('portal/session')).student.id,first.id);
    await student.request('portal/accounts?lessonId='+mobile,null,401);
    const library=await student.request('portal/library');
    assert.ok(library.lessons.every(l=>!l.started && l.attemptCount===0));
  });

  await t.test('grades from the selected bank, honours reveal, and isolates accounts and lesson retries',async()=>{
    const attempt=quiz('stable-1',satellites,17,0);
    const payload={accountId:first.id,lessonId:satellites,summary:{quizChecked:20,bookAnswered:5},attempts:[attempt]};
    await student.request('portal/sync',{...payload,accountId:second.id},409);
    await student.request('portal/sync',{...payload,lessonId:'absent'},400);
    await student.request('portal/sync',{...payload,attempts:[{...attempt,checked:[]}]},400);
    await student.request('portal/sync',payload);
    await student.request('portal/sync',payload);
    await student.request('portal/sync',{...payload,summary:{},attempts:[]});
    const row=sql.prepare('SELECT summary FROM students WHERE account_id=? AND lesson_id=?').get(first.id,satellites);
    assert.equal(JSON.parse(row.summary).bookAnswered,5);
    await student.request('portal/sync',{...payload,lessonId:mobile,attempts:[quiz('stable-1',mobile,15)]});
    const statuses=(await student.request('portal/library')).lessons;
    assert.equal(statuses.find(l=>l.lessonId===satellites).latestScore,16);
    assert.equal(statuses.find(l=>l.lessonId===mobile).latestScore,15);
    const {accounts}=await teacher.request('portal/accounts?lessonId='+satellites);
    assert.equal(accounts.find(a=>a.id===first.id).attemptCount,1);
    assert.equal(accounts.find(a=>a.id===second.id).attemptCount,0);
  });

  await t.test('teacher explicitly links old histories and cannot reassign them accidentally',async()=>{
    await teacher.request('portal/accounts/'+first.id+'/link',{studentId:'old'});
    await teacher.request('portal/accounts/'+first.id+'/link',{studentId:'old'});
    await teacher.request('portal/accounts/'+second.id+'/link',{studentId:'old'},409);
    const mobileRoster=await teacher.request('portal/accounts?lessonId='+mobile);
    assert.equal(mobileRoster.accounts.find(a=>a.id===first.id).attemptCount,2);
    assert.equal(mobileRoster.legacy.length,0);
    assert.equal((await teacher.request('portal/accounts?lessonId='+satellites)).accounts.find(a=>a.id===first.id).attemptCount,1);
  });

  await t.test('archive, reset, logout and identity switches revoke sessions',async()=>{
    await teacher.request('portal/accounts/'+first.id+'/archive',{archived:true});
    await student.request('portal/library',null,401);
    await student.request('portal/login',{username:first.username,code:first.code},401);
    await teacher.request('portal/accounts/'+first.id+'/archive',{archived:false});
    await student.request('portal/login',{username:first.username,code:first.code});
    const {cards:[reset]}=await teacher.request('portal/accounts/'+first.id+'/reset',{});
    await student.request('portal/library',null,401);
    await student.request('portal/login',{username:first.username,code:first.code},401);
    await student.request('portal/login',{username:first.username,code:reset.code});
    assert.equal((await student.request('portal/library')).lessons.find(l=>l.lessonId===mobile).attemptCount,2);
    await student.request('teacher-login',{pin}); assert.equal((await student.request('portal/session')).role,'teacher');
    await student.request('portal/library',null,401);
    await student.request('portal/login',{username:first.username,code:reset.code});
    assert.equal((await student.request('portal/session')).role,'student');
    await student.request('portal/accounts?lessonId='+mobile,null,401);
    const oldCookies=new Map(student.cookies); await student.request('portal/logout',{});
    student.cookies=oldCookies; assert.equal((await student.request('portal/session')).role,null);
    for(let i=0;i<12;i++) await visitor.request('portal/login',{username:first.username,code:'AAAAAAAAAA'},401);
    await visitor.request('portal/login',{username:first.username,code:reset.code},429);
  });
});

