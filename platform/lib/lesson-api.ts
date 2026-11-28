import {env} from 'cloudflare:workers';
import {PinError,requireTeacherPin,teacherPinRoute} from './teacher-pin';
import { defaultLesson, isLessonId, lessons, type LessonId } from './lesson-catalog';
import { portalApi } from './portal/api';
import { clearStudent } from './portal/session';
import { primaryRoom, roomId as primaryId } from './portal/service';
import { questionBanks } from './portal/submissions';
function readLesson(value:unknown):LessonId {
 if(value===undefined||value===null)return defaultLesson;
 if(!isLessonId(value))return fail(400,'الدرس غير متاح.');
 return value;
}
type Row=Record<string,unknown>;
type RosterRow={id:string;name:string;group_label:string;summary:string;updated_at:number;latest_score:number|null;best_score:number|null;attempt_count:number};
class ApiError extends Error{constructor(public status:number,message:string){super(message)}}
const fail=(status:number,message:string):never=>{throw new ApiError(status,message)};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const db=()=>env.DB??fail(503,'خدمة النتائج غير متاحة الآن. احتفظ بعملك وحاول لاحقًا.');
const allowedOrigin=(request:Request,origin:string)=>origin===new URL(request.url).origin||origin==='https://omaraiman.github.io';
async function body(request:Request):Promise<Row>{
 if(!request.headers.get('Content-Type')?.toLowerCase().includes('application/json'))fail(415,'الطلب غير مدعوم.');
 const origin=request.headers.get('Origin');if(origin&&!allowedOrigin(request,origin))fail(403,'مصدر الطلب غير مسموح.');
 if(Number(request.headers.get('Content-Length')||0)>220000)fail(413,'حجم العمل أكبر من الحد المسموح.');
 const raw=await request.text();if(raw.length>220000)fail(413,'حجم العمل أكبر من الحد المسموح.');
 try{const data=JSON.parse(raw);if(data&&typeof data==='object'&&!Array.isArray(data))return data}catch{}
 return fail(400,'بيانات الطلب غير صحيحة.');
}
async function teacher(request:Request){await requireTeacherPin(request);const room=await primaryRoom();return {userId:String(room.owner_id)};}
async function classroom(classroomId:string,ownerId:string){if(classroomId!==primaryId)fail(404,'السجل غير متاح.');return await db().prepare('SELECT * FROM classrooms WHERE id = ? AND owner_id = ?').bind(classroomId,ownerId).first<Row>()??fail(404,'السجل غير متاح.');}
const defaultCode=()=>env.LESSON_DEFAULT_CLASS_CODE||'';
const primaryLabel='طلاب الأستاذ أيمن السعيد شريف';
async function roomsFor(ownerId:string){return (await db().prepare('SELECT id,label,code,created_at FROM classrooms WHERE id = ? AND owner_id = ?').bind(primaryId,ownerId).all()).results;}
async function startTeacher(request:Request,ownerId:string){
 await body(request);
 return json({classes:await roomsFor(ownerId),defaultClassCode:defaultCode()});
}
async function roster(classroomId:string,ownerId:string,lesson:LessonId){
 await classroom(classroomId,ownerId);
 const result=await db().prepare(`SELECT s.id,s.name,s.group_label,s.summary,s.updated_at,
 (SELECT score FROM attempts a WHERE a.student_id=s.id ORDER BY completed_at DESC,id DESC LIMIT 1) AS latest_score,
 (SELECT MAX(score) FROM attempts a WHERE a.student_id=s.id) AS best_score,
 (SELECT COUNT(*) FROM attempts a WHERE a.student_id=s.id) AS attempt_count
 FROM students s WHERE classroom_id=? AND lesson_id=? ORDER BY s.updated_at DESC LIMIT 1000`).bind(classroomId,lesson).all<RosterRow>();
 return result.results.map(row=>({...row,summary:JSON.parse(String(row.summary||'{}'))}));
}
function csvCell(value:unknown){let text=String(value??'');if(/^[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"'}
async function handleLessonApi(request:Request){
 try{
  const url=new URL(request.url),path=url.pathname.replace(/^\/api\/?/,'');
  if(path.startsWith('portal/')) return await portalApi(request,path,body);
  const pinResponse=await teacherPinRoute(request,path,body);
  if(pinResponse) return path==='teacher-login' ? await clearStudent(request,pinResponse) : pinResponse;
  if(request.method==='GET'&&path==='health'){await db().prepare('SELECT id FROM classrooms LIMIT 1').first();return json({ready:true,lesson:defaultLesson,lessons:Object.keys(lessons)});}
  if(request.method==='GET'&&path==='student/default-class'){
   const room=defaultCode()?await db().prepare('SELECT code,label FROM classrooms WHERE code = ?').bind(defaultCode()).first():null;
   if(!room&&!/^[A-Z2-9]{8}$/.test(defaultCode()))fail(503,'يجري تجهيز استقبال النتائج لدى الأستاذ. يمكنك متابعة الدرس؛ عملك محفوظ على جهازك.');
   return json(room||{code:defaultCode(),label:primaryLabel});
  }
  if(request.method==='POST'&&['enroll','lesson/enroll','student/sync','lesson/sync'].includes(path))
   return json({error:'لتسليم العمل رسميًا ادخل ببطاقة الطالب من بوابة الدروس.'},401);
  if(path.startsWith('teacher/')){
   const user=await teacher(request);
   const lesson=readLesson(url.searchParams.get('lessonId'));
   if(path==='teacher/activate')return json({error:'افتح لوحة الأستاذ واستخدم الرقم السري؛ رابط التفعيل القديم لم يعد مطلوبًا.'},410);
   if(path==='teacher/start'&&request.method==='POST')return await startTeacher(request,user.userId);
   if(path==='teacher/classes'&&request.method==='GET')return json({classes:await roomsFor(user.userId),defaultClassCode:defaultCode()});
   if(path==='teacher/classes'&&request.method==='POST'){
    return json({error:'سجل الأستاذ جاهز تلقائيًا؛ لا تحتاج إلى إنشاء فصل.'},409);
   }
   if(path==='teacher/results'&&request.method==='GET')return json({students:await roster(url.searchParams.get('classroomId')||'',user.userId,lesson)});
   if(path==='teacher/attempts'&&request.method==='GET'){
    const studentId=url.searchParams.get('studentId')||'',learner=await db().prepare('SELECT s.id FROM students s JOIN classrooms c ON c.id=s.classroom_id WHERE s.id=? AND c.owner_id=? AND c.id=? AND s.lesson_id=?').bind(studentId,user.userId,primaryId,lesson).first();if(!learner)fail(404,'الطالب غير متاح لهذا السجل.');
    const result=await db().prepare('SELECT client_id,score,answers,assisted,completed_at FROM attempts WHERE student_id=? ORDER BY completed_at DESC,id DESC LIMIT 101').bind(studentId).all<Row>();return json({attempts:result.results.map(row=>({...row,answers:JSON.parse(String(row.answers)),assisted:JSON.parse(String(row.assisted))})),questions:questionBanks[lesson]});
   }
   if(path==='teacher/export'&&request.method==='GET'){
    const rows=await roster(url.searchParams.get('classroomId')||'',user.userId,lesson),table=[['الاسم','الصف / الشعبة','آخر درجة من 20','أفضل درجة من 20','عدد المحاولات','آخر تحديث'],...rows.map(row=>[row.name,row.group_label,row.latest_score,row.best_score,row.attempt_count,new Date(Number(row.updated_at)).toISOString()])];
    return new Response('\uFEFF'+table.map(row=>row.map(csvCell).join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+lesson+'-results.csv"','Cache-Control':'no-store'}});
   }
  }
  return json({error:'المسار غير متاح.'},404);
 }catch(error){if(error instanceof ApiError||error instanceof PinError){const response=json({error:error.message},error.status);if(error instanceof PinError&&error.retryAfter)response.headers.set('Retry-After',String(error.retryAfter));return response;}console.error('Lesson results API failed',error instanceof Error?error.name:'Unknown error');return json({error:'تعذر حفظ النتائج الآن. احتفظ بعملك وحاول مرة أخرى.'},500);}
}
export async function lessonApi(request:Request){
 const origin=request.headers.get('Origin');
 if(origin&&!allowedOrigin(request,origin))return json({error:'مصدر الطلب غير مسموح.'},403);
 const response=request.method==='OPTIONS'?new Response(null,{status:204}):await handleLessonApi(request);
 if(origin){response.headers.set('Access-Control-Allow-Origin',origin);response.headers.set('Vary','Origin');}
 response.headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
 response.headers.set('Access-Control-Allow-Headers','Content-Type, Authorization, X-Student-Id');
 response.headers.set('Access-Control-Max-Age','600');
 return response;
}
