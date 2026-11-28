import {env} from 'cloudflare:workers';
export class PinError extends Error{constructor(public status:number,message:string,public retryAfter?:number){super(message)}}
const database=()=>{if(!env.DB)throw new PinError(503,'خدمة النتائج غير متاحة الآن.');return env.DB;};
const digest=async(value:string)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');
const sessionDuration=30*24*60*60*1000,windowDuration=15*60*1000;
const cookieName=(request:Request)=>new URL(request.url).protocol==='https:'?'__Host-ayman_teacher':'ayman_teacher_local';
const rawToken=(request:Request)=>(request.headers.get('Cookie')||'').split(';').map(value=>value.trim()).find(value=>value.startsWith(cookieName(request)+'='))?.slice(cookieName(request).length+1)||'';
function cookie(request:Request,token:string,maxAge:number){return cookieName(request)+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(new URL(request.url).protocol==='https:'?'; Secure':'');}
function sameOrigin(request:Request){const origin=request.headers.get('Origin');if(origin&&origin!==new URL(request.url).origin)throw new PinError(403,'افتح لوحة الأستاذ مباشرة لإتمام الدخول.');}
function constantEqual(left:string,right:string){if(left.length!==right.length)return false;let difference=0;for(let i=0;i<left.length;i++)difference|=left.charCodeAt(i)^right.charCodeAt(i);return difference===0;}
async function session(request:Request){
 const token=rawToken(request);if(!/^[a-f0-9]{64}$/.test(token)||!env.LESSON_TEACHER_PIN_HASH)return null;
 const tokenHash=await digest(token),version=await digest(env.LESSON_TEACHER_PIN_HASH);
 const row=await database().prepare('SELECT token_hash FROM teacher_sessions WHERE token_hash = ? AND expires_at > ? AND credential_version = ?').bind(tokenHash,Date.now(),version).first();
 return row?tokenHash:null;
}
export async function requireTeacherPin(request:Request){sameOrigin(request);if(!await session(request))throw new PinError(401,'اكتب الرقم السري للأستاذ لعرض النتائج.');}
export async function isTeacherSignedIn(request:Request){sameOrigin(request);return !!await session(request);}
async function limitLogin(request:Request){
 const now=Date.now(),databaseConnection=database();
 const increment=(key:string)=>databaseConnection.prepare('INSERT INTO teacher_login_limits (key,attempts,window_started_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN window_started_at<=? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END').bind(key,now,now-windowDuration,now-windowDuration);
 const read=(key:string)=>databaseConnection.prepare('SELECT attempts,window_started_at FROM teacher_login_limits WHERE key = ?').bind(key);
 const global=await databaseConnection.batch([databaseConnection.prepare('DELETE FROM teacher_login_limits WHERE window_started_at < ?').bind(now-24*60*60*1000),increment('global'),read('global')]);
 const globalLimit=global[2].results[0] as {attempts:number;window_started_at:number};
 if(globalLimit.attempts>120)throw new PinError(429,'محاولات كثيرة. حاول مرة أخرى بعد قليل.',Math.max(1,Math.ceil((globalLimit.window_started_at+windowDuration-now)/1000)));
 const address=await digest(env.LESSON_TEACHER_PIN_PEPPER+':'+(request.headers.get('CF-Connecting-IP')||'local-preview'));
 const result=await databaseConnection.batch([increment(address),read(address)]);
 const limit=result[1].results[0] as {attempts:number;window_started_at:number};
 if(limit.attempts>8)throw new PinError(429,'محاولات كثيرة من هذا الجهاز. حاول مرة أخرى بعد قليل.',Math.max(1,Math.ceil((limit.window_started_at+windowDuration-now)/1000)));
 return address;
}
export async function teacherPinRoute(request:Request,path:string,readBody:(request:Request)=>Promise<Record<string,unknown>>):Promise<Response|null>{
 if(!['teacher-login','teacher-logout','teacher-session','session'].includes(path))return null;
 sameOrigin(request);
 const reply=(value:unknown)=>Response.json(value,{headers:{'Cache-Control':'no-store'}});
 if(request.method==='GET'&&(path==='teacher-session'||path==='session'))return reply({signedIn:!!await session(request)});
 if(request.method!=='POST')return null;
 const data=await readBody(request);
 if(path==='teacher-logout'){
  const token=rawToken(request);if(/^[a-f0-9]{64}$/.test(token))await database().prepare('DELETE FROM teacher_sessions WHERE token_hash = ?').bind(await digest(token)).run();
  const response=reply({signedIn:false});response.headers.set('Set-Cookie',cookie(request,'',0));return response;
 }
 if(path!=='teacher-login')return null;
 const url=new URL(request.url);if(url.protocol!=='https:'&&!['127.0.0.1','localhost'].includes(url.hostname))throw new PinError(403,'استخدم رابط الأستاذ الآمن لعرض النتائج.');
 if(!env.LESSON_TEACHER_PIN_HASH||!env.LESSON_TEACHER_PIN_PEPPER)throw new PinError(503,'يجري تجهيز الرقم السري للأستاذ.');
 const address=await limitLogin(request);
 const pin=typeof data.pin==='string'?data.pin.replace(/[٠-٩۰-۹]/g,value=>String(value.charCodeAt(0)-(value>='۰'?1776:1632))).replace(/\s/g,''):'';
 if(!/^\d{8}$/.test(pin)||!constantEqual(await digest(env.LESSON_TEACHER_PIN_PEPPER+':'+pin),env.LESSON_TEACHER_PIN_HASH))throw new PinError(401,'الرقم السري غير صحيح.');
 const token=[...crypto.getRandomValues(new Uint8Array(32))].map(n=>n.toString(16).padStart(2,'0')).join(''),now=Date.now();
 await database().batch([database().prepare('DELETE FROM teacher_sessions WHERE expires_at <= ?').bind(now),database().prepare('INSERT INTO teacher_sessions (token_hash,credential_version,created_at,expires_at) VALUES (?,?,?,?)').bind(await digest(token),await digest(env.LESSON_TEACHER_PIN_HASH),now,now+sessionDuration),database().prepare('DELETE FROM teacher_login_limits WHERE key = ?').bind(address)]);
 const response=reply({signedIn:true});response.headers.set('Set-Cookie',cookie(request,token,sessionDuration/1000));return response;
}
