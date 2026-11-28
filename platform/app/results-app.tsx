'use client';
import {useEffect,useRef,useState} from 'react';
import './results.css';
import {defaultLesson,isLessonId,lessons,type LessonId} from '../lib/lesson-catalog';

type Classroom={id:string;label:string;code:string;created_at:number};
type Learner={id:string;name:string;group_label:string;latest_score:number|null;best_score:number|null;attempt_count:number;updated_at:number;summary:{worksheetAnswered?:number;bookAnswered?:number;practiceDone?:number;quizChecked?:number}};
type Attempt={client_id:string;score:number;answers:(number|null)[];assisted:boolean[];completed_at:number};
type Question={q:string;options:string[];answer:number;why:string;skill:string};
class RequestError extends Error{constructor(message:string,public status:number){super(message)}}
async function api<T>(path:string,data?:unknown):Promise<T>{
 const response=await fetch('/api/'+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
 const result=await response.json();if(!response.ok){const message=result&&typeof result==='object'&&'error' in result?String(result.error):'تعذر الاتصال. حاول مرة أخرى.';throw new RequestError(message,response.status);}return result as T;
}
const ar=(value:number)=>value.toLocaleString('ar-EG');
const date=(value:number)=>new Date(value).toLocaleString('ar-EG');
export default function ResultsApp(){
 const [ready,setReady]=useState(false),[checking,setChecking]=useState(true),[signedIn,setSignedIn]=useState(false),[rooms,setRooms]=useState<Classroom[]>([]),[selected,setSelected]=useState(''),[students,setStudents]=useState<Learner[]>([]);
 const [lesson,setLesson]=useState<LessonId>(defaultLesson),lessonRef=useRef<LessonId>(defaultLesson);
 const [pin,setPin]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[filter,setFilter]=useState(''),[lastUpdate,setLastUpdate]=useState(0);
 const [detail,setDetail]=useState<{learner:Learner;attempts:Attempt[];questions:Question[]}|null>(null);
 const refreshRef=useRef<()=>Promise<void>>(async()=>{}),selectedRef=useRef(selected);selectedRef.current=selected;
 const room=rooms.find(item=>item.id===selected);
 const error=(value:unknown)=>{setNotice(value instanceof Error?value.message:'تعذر الاتصال. حاول مرة أخرى.');if(value instanceof RequestError&&value.status===401){setSignedIn(false);setStudents([]);setRooms([]);setDetail(null)}};
 const loadRooms=async()=>{setLoading(true);try{const result=await api<{classes:Classroom[]}>('teacher/start',{});setRooms(result.classes);setSelected(result.classes[0]?.id||'')}catch(value){error(value)}finally{setLoading(false)}};
 useEffect(()=>{let active=true;setReady(true);const incoming=new URLSearchParams(location.search).get('lessonId');if(isLessonId(incoming)){lessonRef.current=incoming;setLesson(incoming)}if(location.hash.startsWith('#teacher-invite='))history.replaceState(null,'',location.pathname+location.search);void api<{signedIn:boolean}>('teacher-session').then(result=>{if(active)setSignedIn(result.signedIn)}).catch(value=>{if(active)error(value)}).finally(()=>{if(active)setChecking(false)});return()=>{active=false}},[]);
 useEffect(()=>{if(signedIn)void loadRooms()},[signedIn]);
 const login=async()=>{setBusy(true);setNotice('');try{await api('teacher-login',{pin});setPin('');setSignedIn(true)}catch(value){error(value)}finally{setBusy(false)}};
 const logout=async()=>{setBusy(true);try{await api('portal/logout',{});setSignedIn(false);setRooms([]);setStudents([]);setDetail(null);setPin('');setNotice('تم تسجيل الخروج.')}catch(value){error(value)}finally{setBusy(false)}};
 useEffect(()=>{
  if(!signedIn||!selected){setStudents([]);return;}
  let active=true,inFlight=false;setStudents([]);setDetail(null);setLastUpdate(0);
  const refresh=async()=>{
   if(inFlight)return;inFlight=true;
   try{const result=await api<{students:Learner[]}>('teacher/results?classroomId='+encodeURIComponent(selected)+'&lessonId='+lesson);if(active&&selectedRef.current===selected&&lessonRef.current===lesson){setStudents(result.students);setLastUpdate(Date.now())}}
   catch(value){if(active)error(value)}finally{inFlight=false}
  };
  refreshRef.current=refresh;void refresh();
  const interval=setInterval(()=>{if(document.visibilityState==='visible')void refresh()},15000);
  return()=>{active=false;clearInterval(interval)};
 },[selected,signedIn,lesson]);
 const selectLesson=(next:LessonId)=>{lessonRef.current=next;setStudents([]);setDetail(null);setLastUpdate(0);setFilter('');setLesson(next);const url=new URL(location.href);url.searchParams.set('lessonId',next);history.replaceState(null,'',url);};
 const studentLink=ready?window.location.origin+'/':'';
 const copy=async()=>{try{await navigator.clipboard.writeText(studentLink);setNotice('تم نسخ رابط الطالب لهذا الفصل.')}catch{setNotice('حدد الرابط الظاهر وانسخه، ثم أرسله للطلاب.')}};
 const inspect=async(learner:Learner)=>{setBusy(true);try{const result=await api<{attempts:Attempt[];questions:Question[]}>('teacher/attempts?studentId='+encodeURIComponent(learner.id)+'&lessonId='+lesson);if(lessonRef.current===lesson)setDetail({learner,...result})}catch(value){error(value)}finally{setBusy(false)}};
 const download=async()=>{
  try{const response=await fetch('/api/teacher/export?classroomId='+encodeURIComponent(selected)+'&lessonId='+lesson,{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw new Error('تعذر تنزيل النتائج. أعد تسجيل الدخول وحاول مرة أخرى.');const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');link.href=url;link.download='نتائج '+lessons[lesson].title+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}catch(value){error(value)}
 };
 const visible=students.filter(student=>(student.name+' '+student.group_label).includes(filter.trim()));
 const complete=students.filter(student=>student.latest_score!==null),passed=complete.filter(student=>Number(student.latest_score)>=16);
 return <div className="results-app" data-ready={ready&&!checking?'true':'false'}>
  <header className="results-header"><a href={'/?lessonId='+lesson}>العودة إلى لوحة الفصل ←</a><div><span>الأستاذ أيمن السعيد شريف</span><h1>نتائج طلاب الفصل</h1><p>{lessons[lesson].title} · الصف الثالث الابتدائي</p></div><a className="results-phone" href="tel:+966542036852"><bdi dir="ltr">+966 54 203 6852</bdi></a></header>
  <main>
   {checking?<section className="results-panel login-panel"><p role="status">جارٍ فتح لوحة الأستاذ…</p></section>:!signedIn?<section className="results-panel login-panel"><div className="results-symbol" aria-hidden="true">✓</div><h2>نتائج طلابك</h2><p>اكتب الرقم السري الخاص بالأستاذ لفتح السجل.</p><form className="teacher-pin-form" onSubmit={event=>{event.preventDefault();void login()}}><label>الرقم السري للأستاذ<input type="password" inputMode="numeric" autoComplete="current-password" maxLength={16} dir="ltr" value={pin} onChange={event=>setPin(event.target.value)} required/></label><button className="results-button primary" type="submit" disabled={busy||!ready}>{busy?'جارٍ الدخول…':'دخول'}</button></form><p className="results-muted">نتذكر دخولك على هذا الجهاز لمدة ٣٠ يومًا. لا تحتاج إلى حساب خارجي.</p></section>:<>
    <div className="results-account no-print"><p>سجل الأستاذ <b>أيمن السعيد شريف</b></p><button className="results-button" disabled={busy} onClick={()=>void logout()}>تسجيل الخروج</button></div>
    {room&&<><label className="results-lesson no-print">اختر الدرس<select aria-label="اختر الدرس" value={lesson} onChange={event=>{if(isLessonId(event.target.value))selectLesson(event.target.value)}}>{Object.entries(lessons).map(([id,item])=><option key={id} value={id}>{item.title}</option>)}</select></label><section className="results-panel share-panel no-print"><h2>رابط الطلاب</h2><p>أرسل رابط البوابة مع بطاقة الدخول الخاصة بكل طالب. تظهر نتيجة الاختبار في السجل بعد تأكيد التسليم.</p><label>رابط الطالب لهذا الفصل<input dir="ltr" readOnly value={studentLink} onFocus={e=>e.target.select()}/></label><div className="results-actions"><button className="results-button primary" onClick={()=>void copy()}>نسخ رابط الطالب</button></div></section>
    <div className="results-stats"><article><span>الطلاب المرتبطون</span><strong>{ar(students.length)}</strong></article><article><span>أنهوا الاختبار</span><strong>{ar(complete.length)}</strong></article><article><span>اجتازوا ١٦ / ٢٠</span><strong>{ar(passed.length)}</strong></article></div>
    <section className="results-panel"><div className="results-toolbar"><div><h2>سجل {room.label} · {lessons[lesson].title}</h2><p className="results-muted">{lastUpdate?'آخر تحديث: '+date(lastUpdate):'جارٍ تحميل النتائج…'} · تحديث كل ١٥ ثانية عند فتح اللوحة.</p></div><div className="results-actions no-print"><button className="results-button" onClick={()=>void refreshRef.current()}>تحديث النتائج</button><button className="results-button" onClick={()=>void download()}>تنزيل النتائج CSV</button><button className="results-button" onClick={()=>window.print()}>طباعة السجل</button></div></div><label className="no-print">ابحث باسم الطالب أو الشعبة<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="اسم الطالب"/></label>
    <div className="results-table-wrap"><table><thead><tr><th>الطالب</th><th>الشعبة</th><th>آخر اختبار</th><th>أفضل درجة</th><th>المحاولات</th><th>التقدم</th><th>آخر إرسال</th><th className="no-print">التفاصيل</th></tr></thead><tbody>{visible.map(student=><tr key={student.id}><td><b>{student.name}</b></td><td>{student.group_label||'—'}</td><td>{student.latest_score===null?'لم ينهِ الاختبار':ar(student.latest_score)+' / ٢٠'}{student.latest_score!==null&&<small className={student.latest_score>=16?'passed':'needs-practice'}>{student.latest_score>=16?'اجتاز':'يحتاج تدريبًا'}</small>}</td><td>{student.best_score===null?'—':ar(student.best_score)+' / ٢٠'}</td><td>{ar(student.attempt_count)}</td><td>الورقة {ar(student.summary.worksheetAnswered||0)} / ١٠<small>التدريبات: {ar(student.summary.practiceDone||0)} · أسئلة الاختبار: {ar(student.summary.quizChecked||0)} / ٢٠</small></td><td>{date(student.updated_at)}</td><td className="no-print"><button className="results-button" disabled={busy||!student.attempt_count} onClick={()=>void inspect(student)}>المحاولات</button></td></tr>)}</tbody></table></div>
    {!visible.length&&<p className="results-empty">{students.length?'لا توجد نتائج مطابقة للبحث.':'لا توجد تسليمات أو سجلات لهذا الدرس حتى الآن.'}</p>}</section>
    {detail&&<section className="results-panel attempt-details"><div className="results-toolbar"><h2>محاولات {detail.learner.name}</h2><button className="results-button no-print" onClick={()=>setDetail(null)}>إغلاق التفاصيل</button></div>{detail.attempts.map((attempt,index)=><details key={attempt.client_id} open={index===0}><summary>النتيجة {ar(attempt.score)} / ٢٠ · {date(attempt.completed_at)}</summary><ol>{detail.questions.map((q,i)=><li key={i}><h3>{q.q}</h3><p>{attempt.assisted[i]?'عُرض الحل قبل التحقق؛ لا درجة للسؤال.':'إجابة الطالب: '+(q.options[attempt.answers[i]??-1]||'—')}</p><p>الإجابة الصحيحة: {q.options[q.answer]}</p><p className="results-muted">{q.why}</p></li>)}</ol></details>)}</section>}
    </>}
    {!rooms.length&&!loading&&<section className="results-panel"><h2>سجل الطلاب</h2><p>تعذر تحميل السجل. حدّث الصفحة وتأكد من اتصال الإنترنت.</p></section>}
   </>}
   {notice&&<p className="results-notice" role="status">{notice}<button aria-label="إغلاق التنبيه" onClick={()=>setNotice('')}>×</button></p>}
  </main><footer>إعداد وإشراف الأستاذ أيمن السعيد شريف · النتائج تظهر بعد وصول تأكيد الإرسال من جهاز الطالب.</footer>
 </div>;
}
