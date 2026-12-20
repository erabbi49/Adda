interface Env { DB: D1Database }
type UserRow = { id:string; username:string; display_name:string; email:string|null; phone:string|null; disabled_at:number|null };
type AuthUser = UserRow & { password_hash:string; password_salt:string };
const enc=new TextEncoder();
const COOKIE="adda_session";
const SESSION_TTL=30*86400;
const ITERATIONS=310000;

function response(data:unknown,status=200,headers:HeadersInit={}) {
 return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
}
function token(bytes=32) { return Array.from(crypto.getRandomValues(new Uint8Array(bytes)),x=>x.toString(16).padStart(2,"0")).join(""); }
async function hash(value:string) { const b=await crypto.subtle.digest("SHA-256",enc.encode(value)); return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join(""); }
async function passwordHash(password:string,saltHex:string) {
 const salt=Uint8Array.from(saltHex.match(/.{2}/g)??[],x=>parseInt(x,16));
 const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations:ITERATIONS},key,256);
 return Array.from(new Uint8Array(bits),x=>x.toString(16).padStart(2,"0")).join("");
}
function equal(a:string,b:string) { if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0; }
function getCookie(req:Request) { for(const part of (req.headers.get("cookie")??"").split(";")){const [k,...v]=part.trim().split("=");if(k===COOKIE)return v.join("=")||null;}return null; }
function setCookie(value:string,age:number) { return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`; }
async function body(req:Request) { try { return await req.json() as Record<string,unknown>; } catch { throw new Error("Invalid JSON body."); } }
function str(v:unknown,max:number) { return typeof v==="string"?v.trim().slice(0,max):""; }
function publicUser(u:UserRow) { return {id:u.id,username:u.username,displayName:u.display_name}; }
function accountUser(u:UserRow) { return {...publicUser(u),email:u.email,phone:u.phone}; }
async function auth(req:Request,db:D1Database) {
 const t=getCookie(req); if(!t)return null;
 const now=Math.floor(Date.now()/1000);
 return db.prepare("SELECT u.id,u.username,u.display_name,u.email,u.phone,u.disabled_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.disabled_at IS NULL").bind(await hash(t),now).first<UserRow>();
}
async function requireAuth(req:Request,env:Env) { const u=await auth(req,env.DB); if(!u)throw Object.assign(new Error("Authentication required."),{status:401}); return u; }
async function member(db:D1Database,conversationId:string,userId:string) {
 return !!(await db.prepare("SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?").bind(conversationId,userId).first());
}
async function contacts(db:D1Database,a:string,b:string) {
 return !!(await db.prepare("SELECT 1 FROM contacts WHERE owner_id=? AND contact_id=?").bind(a,b).first());
}
async function rateLimit(db:D1Database,key:string,max:number,windowSeconds:number) {
 const now=Math.floor(Date.now()/1000);
 const row=await db.prepare("SELECT window_started_at,request_count FROM rate_limits WHERE rate_key=?").bind(key).first<{window_started_at:number;request_count:number}>();
 if(!row||now-row.window_started_at>=windowSeconds){
  await db.prepare("INSERT INTO rate_limits(rate_key,window_started_at,request_count) VALUES(?,?,1) ON CONFLICT(rate_key) DO UPDATE SET window_started_at=excluded.window_started_at,request_count=1").bind(key,now).run();
  return true;
 }
 if(row.request_count>=max)return false;
 await db.prepare("UPDATE rate_limits SET request_count=request_count+1 WHERE rate_key=?").bind(key).run();
 return true;
}
async function makeSession(db:D1Database,userId:string) {
 const t=token(),now=Math.floor(Date.now()/1000);
 await db.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?)").bind(await hash(t),userId,now,now+SESSION_TTL,now).run();
 return t;
}
async function register(req:Request,env:Env) {
 const x=await body(req),username=str(x.username,24).toLowerCase(),name=str(x.displayName,48),pass=typeof x.password==="string"?x.password:"";
 const email=str(x.email,254).toLowerCase()||null,phone=str(x.phone,32)||null;
 if(!/^[a-z0-9_]{3,24}$/.test(username))return response({error:"Username must be 3–24 characters: letters, numbers or underscore."},400);
 if(name.length<1)return response({error:"Display name is required."},400);
 if(pass.length<10||pass.length>128)return response({error:"Password must be 10–128 characters."},400);
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return response({error:"Invalid email address."},400);
 const salt=token(16),id=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
 try { await env.DB.prepare("INSERT INTO users(id,username,password_hash,password_salt,display_name,email,phone,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,username,await passwordHash(pass,salt),salt,name,email,phone,now,now).run(); }
 catch (e) { const existing=await env.DB.prepare("SELECT 1 AS found FROM users WHERE username=? COLLATE NOCASE").bind(username).first<{found:number}>().catch(()=>null); if(existing)return response({error:"Username is already taken."},409); console.error("Adda registration insert failed",e); return response({error:"Account creation failed because of a server/database issue. Please try again later."},500); }
 const t=await makeSession(env.DB,id);
 return response({user:{id,username,displayName:name,email,phone}},201,{"set-cookie":setCookie(t,SESSION_TTL)});
}
async function login(req:Request,env:Env) {
 const x=await body(req),username=str(x.username,24).toLowerCase(),pass=typeof x.password==="string"?x.password:"";
 if(!/^[a-z0-9_]{3,24}$/.test(username)||!pass||pass.length>128)return response({error:"Invalid username or password."},400);
 const now=Math.floor(Date.now()/1000);
 const lim=await env.DB.prepare("SELECT failed_count,window_started_at,locked_until FROM login_limits WHERE username_key=?").bind(username).first<{failed_count:number;window_started_at:number;locked_until:number|null}>();
 if(lim?.locked_until&&lim.locked_until>now)return response({error:"Too many attempts. Try again later."},429,{"retry-after":String(lim.locked_until-now)});
 const u=await env.DB.prepare("SELECT id,username,display_name,email,phone,password_hash,password_salt,disabled_at FROM users WHERE username=? COLLATE NOCASE").bind(username).first<AuthUser>();
 const salt=u?.password_salt??"00000000000000000000000000000000";
 const actual=await passwordHash(pass,salt);
 if(!u||u.disabled_at||!equal(actual,u.password_hash??"0".repeat(64))) {
  const expired=!lim||now-lim.window_started_at>900;
  const start=expired?now:lim.window_started_at;
  const count=expired?1:(lim?.failed_count??0)+1;
  await env.DB.prepare("INSERT INTO login_limits(username_key,failed_count,window_started_at,locked_until) VALUES(?,?,?,?) ON CONFLICT(username_key) DO UPDATE SET failed_count=excluded.failed_count,window_started_at=excluded.window_started_at,locked_until=excluded.locked_until").bind(username,count,start,count>=8?now+900:null).run();
  return response({error:"Invalid username or password."},401);
 }
 await env.DB.prepare("DELETE FROM login_limits WHERE username_key=?").bind(username).run();
 const t=await makeSession(env.DB,u.id);
 return response({user:accountUser(u)},200,{"set-cookie":setCookie(t,SESSION_TTL)});
}
async function recoverySetup(req:Request,env:Env,u:UserRow) {
 const x=await body(req),items=Array.isArray(x.questions)?x.questions:[];
 if(items.length<2||items.length>3)return response({error:"Choose two or three security questions."},400);
 const seen=new Set<string>(),now=Math.floor(Date.now()/1000),batch=[];
 for(const raw of items) {
  const item=raw as Record<string,unknown>,key=str(item.key,48),answer=str(item.answer,200).toLowerCase().replace(/\s+/g," ");
  if(!/^[a-z0-9_-]{3,48}$/.test(key)||answer.length<3||seen.has(key))return response({error:"Each question needs a unique key and an answer of at least 3 characters."},400);
  seen.add(key);const salt=token(16);batch.push(env.DB.prepare("INSERT INTO security_questions(id,user_id,question_key,answer_hash,answer_salt,created_at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),u.id,key,await passwordHash(answer,salt),salt,now));
 }
 await env.DB.batch([env.DB.prepare("DELETE FROM security_questions WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM recovery_codes WHERE user_id=?").bind(u.id),...batch]);
 const codes=Array.from({length:8},()=>token(8).toUpperCase());
 const codeHashes=await Promise.all(codes.map(c=>hash(c)));
 await env.DB.batch(codes.map((c,i)=>env.DB.prepare("INSERT INTO recovery_codes(id,user_id,code_hash,created_at) VALUES(?,?,?,?)").bind(crypto.randomUUID(),u.id,codeHashes[i],now)));
 return response({ok:true,recoveryCodes:codes,warning:"Save these codes somewhere private. Each code can be used once."});
}
async function resetWithCode(req:Request,env:Env) {
 const x=await body(req),username=str(x.username,24).toLowerCase(),code=str(x.code,32).toUpperCase(),pass=typeof x.newPassword==="string"?x.newPassword:"";
 if(!await rateLimit(env.DB,`recover:${username}`,10,3600))return response({error:"Too many recovery attempts. Try again later."},429);
 if(!/^[a-z0-9_]{3,24}$/.test(username)||code.length<8||pass.length<10||pass.length>128)return response({error:"Enter your username, recovery code and a new password of at least 10 characters."},400);
 const u=await env.DB.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").bind(username).first<{id:string}>();
 if(!u)return response({error:"Invalid recovery details."},400);
 const item=await env.DB.prepare("SELECT id FROM recovery_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL").bind(u.id,await hash(code)).first<{id:string}>();
 if(!item)return response({error:"Invalid or already used recovery code."},400);
 const salt=token(16),now=Math.floor(Date.now()/1000);
 await env.DB.batch([
  env.DB.prepare("UPDATE recovery_codes SET used_at=? WHERE id=? AND used_at IS NULL").bind(now,item.id),
  env.DB.prepare("UPDATE users SET password_hash=?,password_salt=?,updated_at=? WHERE id=?").bind(await passwordHash(pass,salt),salt,now,u.id),
  env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id)
 ]);
 return response({ok:true,message:"Password reset. Please log in again."});
}
async function resetWithQuestions(req:Request,env:Env) {
 const x=await body(req),username=str(x.username,24).toLowerCase(),items=Array.isArray(x.questions)?x.questions:[],pass=typeof x.newPassword==="string"?x.newPassword:"";
 if(!await rateLimit(env.DB,`recover:${username}`,10,3600))return response({error:"Too many recovery attempts. Try again later."},429);
 if(!/^[a-z0-9_]{3,24}$/.test(username)||items.length<2||items.length>3||pass.length<10||pass.length>128)return response({error:"Enter your username, two security answers and a new password of at least 10 characters."},400);
 const user=await env.DB.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").bind(username).first<{id:string}>();
 if(!user)return response({error:"Invalid recovery details."},400);
 const seen=new Set<string>();
 for(const raw of items){
  const item=raw as Record<string,unknown>,key=str(item.key,48),answer=str(item.answer,200).toLowerCase().replace(/\\s+/g," ");
  if(!key||answer.length<3||seen.has(key))return response({error:"Invalid recovery details."},400);
  seen.add(key);
  const stored=await env.DB.prepare("SELECT answer_hash,answer_salt FROM security_questions WHERE user_id=? AND question_key=?").bind(user.id,key).first<{answer_hash:string;answer_salt:string}>();
  if(!stored||!equal(await passwordHash(answer,stored.answer_salt),stored.answer_hash))return response({error:"Invalid recovery details."},400);
 }
 const salt=token(16),now=Math.floor(Date.now()/1000);
 await env.DB.batch([
  env.DB.prepare("UPDATE users SET password_hash=?,password_salt=?,updated_at=? WHERE id=?").bind(await passwordHash(pass,salt),salt,now,user.id),
  env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id)
 ]);
 return response({ok:true,message:"Password reset. Please log in again."});
}
async function searchUsers(req:Request,env:Env,u:UserRow,url:URL) {
 const q=(url.searchParams.get("q")??"").trim().replace(/^@/,"").slice(0,24);
 if(q.length<2)return response({users:[]});
 const rows=await env.DB.prepare("SELECT id,username,display_name,email,phone,disabled_at FROM users WHERE id<>? AND disabled_at IS NULL AND (username LIKE ? OR display_name LIKE ?) ORDER BY username LIMIT 20").bind(u.id,`%${q}%`,`%${q}%`).all<UserRow>();
 return response({users:(rows.results??[]).map(publicUser)});
}
async function sendRequest(req:Request,env:Env,u:UserRow) {
 const x=await body(req),to=str(x.userId,64);
 if(!to||to===u.id)return response({error:"Choose another account."},400);
 const target=await env.DB.prepare("SELECT id FROM users WHERE id=? AND disabled_at IS NULL").bind(to).first();
 if(!target)return response({error:"User not found."},404);
 if(await contacts(env.DB,u.id,to))return response({error:"This user is already a contact."},409);
 const existing=await env.DB.prepare("SELECT id,status FROM message_requests WHERE sender_id=? AND recipient_id=?").bind(u.id,to).first<{id:string;status:string}>();
 if(existing?.status==="pending")return response({error:"Request already sent."},409);
 const now=Math.floor(Date.now()/1000),id=crypto.randomUUID();
 if(existing)await env.DB.prepare("UPDATE message_requests SET id=?,created_at=?,status='pending' WHERE sender_id=? AND recipient_id=?").bind(id,now,u.id,to).run();
 else await env.DB.prepare("INSERT INTO message_requests(id,sender_id,recipient_id,created_at,status) VALUES(?,?,?,?,'pending')").bind(id,u.id,to,now).run();
 return response({ok:true,id},201);
}
async function requests(env:Env,u:UserRow,url:URL) {
 const box=url.searchParams.get("box")==="outgoing"?"outgoing":"incoming";
 const col=box==="outgoing"?"r.sender_id":"r.recipient_id";
 const other=box==="outgoing"?"r.recipient_id":"r.sender_id";
 const rows=await env.DB.prepare(`SELECT r.id,r.status,r.created_at,u.id AS user_id,u.username,u.display_name,u.email,u.phone,u.disabled_at FROM message_requests r JOIN users u ON u.id=${other} WHERE ${col}=? AND r.status='pending' ORDER BY r.created_at DESC LIMIT 50`).bind(u.id).all<Record<string,unknown>>();
 return response({requests:(rows.results??[]).map(r=>({id:r.id,status:r.status,createdAt:r.created_at,user:{id:r.user_id,username:r.username,displayName:r.display_name,}}))});
}
async function answerRequest(env:Env,u:UserRow,id:string,accept:boolean) {
 const req=await env.DB.prepare("SELECT sender_id,recipient_id,status FROM message_requests WHERE id=? AND recipient_id=?").bind(id,u.id).first<{sender_id:string;recipient_id:string;status:string}>();
 if(!req||req.status!=="pending")return response({error:"Request not found."},404);
 const now=Math.floor(Date.now()/1000);
 if(!accept){await env.DB.prepare("UPDATE message_requests SET status='declined' WHERE id=?").bind(id).run();return response({ok:true});}
 const conversationId=crypto.randomUUID();
 await env.DB.batch([
  env.DB.prepare("UPDATE message_requests SET status='accepted' WHERE id=?").bind(id),
  env.DB.prepare("INSERT OR IGNORE INTO contacts(owner_id,contact_id,created_at) VALUES(?,?,?)").bind(req.sender_id,req.recipient_id,now),
  env.DB.prepare("INSERT OR IGNORE INTO contacts(owner_id,contact_id,created_at) VALUES(?,?,?)").bind(req.recipient_id,req.sender_id,now),
  env.DB.prepare("INSERT INTO conversations(id,kind,created_by,created_at,updated_at) VALUES(?,'direct',?,?,?)").bind(conversationId,u.id,now,now),
  env.DB.prepare("INSERT INTO conversation_members(conversation_id,user_id,role,joined_at) VALUES(?,?,'member',?)").bind(conversationId,req.sender_id,now),
  env.DB.prepare("INSERT INTO conversation_members(conversation_id,user_id,role,joined_at) VALUES(?,?,'member',?)").bind(conversationId,req.recipient_id,now)
 ]);
 return response({ok:true});
}
async function listContacts(env:Env,u:UserRow) {
 const rows=await env.DB.prepare("SELECT u.id,u.username,u.display_name,u.email,u.phone,u.disabled_at,c.created_at FROM contacts c JOIN users u ON u.id=c.contact_id WHERE c.owner_id=? AND u.disabled_at IS NULL ORDER BY u.username LIMIT 200").bind(u.id).all<UserRow&{created_at:number}>();
 return response({contacts:(rows.results??[]).map(r=>({...publicUser(r),createdAt:r.created_at}))});
}
async function createGroup(req:Request,env:Env,u:UserRow) {
 const x=await body(req),title=str(x.title,60),ids=Array.isArray(x.memberIds)?[...new Set(x.memberIds.filter(v=>typeof v==="string"&&v!==u.id).slice(0,49) as string[])]:[];
 if(title.length<1||ids.length<1)return response({error:"A group name and at least one other member are required."},400);
 for(const id of ids)if(!await contacts(env.DB,u.id,id))return response({error:"Groups can include your accepted contacts only."},403);
 const id=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
 const stmts=[env.DB.prepare("INSERT INTO conversations(id,kind,title,created_by,created_at,updated_at) VALUES(?,'group',?,?,?,?)").bind(id,title,u.id,now,now),env.DB.prepare("INSERT INTO conversation_members(conversation_id,user_id,role,joined_at) VALUES(?,?,'owner',?)").bind(id,u.id,now),...ids.map(mid=>env.DB.prepare("INSERT INTO conversation_members(conversation_id,user_id,role,joined_at) VALUES(?,?,'member',?)").bind(id,mid,now))];
 await env.DB.batch(stmts);return response({ok:true,conversationId:id},201);
}
async function listConversations(env:Env,u:UserRow) {
 const rows=await env.DB.prepare("SELECT c.id,c.kind,c.title,c.updated_at, (SELECT m.body FROM messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message, (SELECT m.created_at FROM messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message_at FROM conversation_members cm JOIN conversations c ON c.id=cm.conversation_id WHERE cm.user_id=? ORDER BY COALESCE(last_message_at,c.updated_at) DESC LIMIT 100").bind(u.id).all<Record<string,unknown>>();
 const ids=(rows.results??[]).filter(r=>r.kind==="direct").map(r=>r.id as string);
 const names=new Map<string,unknown>();
 for(const id of ids){const p=await env.DB.prepare("SELECT u.id,u.username,u.display_name FROM conversation_members cm JOIN users u ON u.id=cm.user_id WHERE cm.conversation_id=? AND u.id<>? LIMIT 1").bind(id,u.id).first();names.set(id,p);}
 return response({conversations:(rows.results??[]).map(r=>({...r,peer:names.get(r.id as string)??null}))});
}
async function messages(req:Request,env:Env,u:UserRow,id:string,url:URL) {
 if(!await member(env.DB,id,u.id))return response({error:"Conversation not found."},404);
 const before=Number(url.searchParams.get("before")??"0");
 const rows=await env.DB.prepare(`SELECT m.id,m.sender_id,m.body,m.message_type,m.created_at,m.edited_at,m.deleted_at,u.username,u.display_name FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=? AND (?=0 OR m.created_at<?) ORDER BY m.created_at DESC LIMIT 50`).bind(id,Number.isFinite(before)?before:0,Number.isFinite(before)?before:0).all<Record<string,unknown>>();
 return response({messages:(rows.results??[]).reverse()});
}
async function sendMessage(req:Request,env:Env,u:UserRow,id:string) {
 if(!await member(env.DB,id,u.id))return response({error:"Conversation not found."},404);
 const x=await body(req),bodyText=str(x.body,4000),type=str(x.type,12)||"text";
 if(!["text"].includes(type)||!bodyText)return response({error:"Only non-empty text messages are enabled at this stage."},400);
 const mid=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
 await env.DB.batch([
  env.DB.prepare("INSERT INTO messages(id,conversation_id,sender_id,body,message_type,created_at) VALUES(?,?,?,?,'text',?)").bind(mid,id,u.id,bodyText,now),
  env.DB.prepare("UPDATE conversations SET updated_at=? WHERE id=?").bind(now,id)
 ]);
 return response({ok:true,message:{id:mid,conversationId:id,senderId:u.id,body:bodyText,type:"text",createdAt:now}},201);
}
async function createCall(req:Request,env:Env,u:UserRow) {
 const x=await body(req),cid=str(x.conversationId,64),type=str(x.type,8);
 if(!["audio","video"].includes(type))return response({error:"Call type must be audio or video."},400);
 if(!await member(env.DB,cid,u.id))return response({error:"Conversation not found."},404);
 const list=await env.DB.prepare("SELECT user_id FROM conversation_members WHERE conversation_id=?").bind(cid).all<{user_id:string}>();
 if((list.results?.length??0)>4)return response({error:"Peer-to-peer group calls are limited to four members in this version."},400);
 const id=crypto.randomUUID(),now=Math.floor(Date.now()/1000);
 await env.DB.batch([
  env.DB.prepare("INSERT INTO call_sessions(id,conversation_id,started_by,call_type,status,created_at) VALUES(?,?,?,?,'ringing',?)").bind(id,cid,u.id,type,now),
  ...(list.results??[]).map(p=>env.DB.prepare("INSERT INTO call_participants(call_id,user_id,state,joined_at) VALUES(?,?,?,?)").bind(id,p.user_id,p.user_id===u.id?"joined":"invited",p.user_id===u.id?now:null))
 ]);
 return response({call:{id,conversationId:cid,type,status:"ringing",createdAt:now}},201);
}
async function notifyCallPeers(env:Env,id:string,fromUser:string,signalType:"hangup"|"reject") {
 const peers=await env.DB.prepare("SELECT user_id FROM call_participants WHERE call_id=? AND user_id<>?").bind(id,fromUser).all<{user_id:string}>();
 const now=Math.floor(Date.now()/1000);
 if(peers.results?.length)await env.DB.batch(peers.results.map(p=>env.DB.prepare("INSERT INTO call_signals(id,call_id,sender_id,recipient_id,signal_type,payload,created_at) VALUES(?,?,?,?,?,NULL,?)").bind(crypto.randomUUID(),id,fromUser,p.user_id,signalType,now)));
}
async function callAction(req:Request,env:Env,u:UserRow,id:string,action:string) {
 const call=await env.DB.prepare("SELECT c.id,c.conversation_id,c.status,c.started_by FROM call_sessions c JOIN call_participants p ON p.call_id=c.id WHERE c.id=? AND p.user_id=?").bind(id,u.id).first<{id:string;conversation_id:string;status:string;started_by:string}>();
 if(!call)return response({error:"Call not found."},404);
 if(call.status==="ended")return response({error:"This call has ended."},410);
 const now=Math.floor(Date.now()/1000);
 if(action==="join"||action==="decline"||action==="leave"){
  const state=action==="join"?"joined":action==="decline"?"declined":"left";
  await env.DB.prepare("UPDATE call_participants SET state=?,joined_at=CASE WHEN ?='joined' THEN ? ELSE joined_at END WHERE call_id=? AND user_id=?").bind(state,state,now,id,u.id).run();
  if(action==="decline"){
   await env.DB.prepare("INSERT INTO call_signals(id,call_id,sender_id,recipient_id,signal_type,payload,created_at) VALUES(?,?,?,?, 'reject',NULL,?)").bind(crypto.randomUUID(),id,u.id,call.started_by,now).run();
   const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM call_participants WHERE call_id=?").bind(id).first<{total:number}>();
   if((count?.total??0)<=2)await env.DB.prepare("UPDATE call_sessions SET status='ended',ended_at=? WHERE id=?").bind(now,id).run();
  } else if(action==="leave"){
   if(u.id===call.started_by)await env.DB.prepare("UPDATE call_sessions SET status='ended',ended_at=? WHERE id=?").bind(now,id).run();
   await notifyCallPeers(env,id,u.id,"hangup");
  } else {
   await env.DB.prepare("UPDATE call_sessions SET status='active' WHERE id=? AND status='ringing'").bind(id).run();
  }
  return response({ok:true});
 }
 if(action==="end"){
  await env.DB.prepare("UPDATE call_sessions SET status='ended',ended_at=? WHERE id=?").bind(now,id).run();
  await notifyCallPeers(env,id,u.id,"hangup");
  return response({ok:true});
 }
 return response({error:"Unknown call action."},404);
}
async function incomingCalls(env:Env,u:UserRow) {
 const rows=await env.DB.prepare("SELECT c.id,c.conversation_id,c.call_type,c.created_at,c.started_by,caller.username,caller.display_name,conv.kind,conv.title FROM call_sessions c JOIN call_participants p ON p.call_id=c.id JOIN users caller ON caller.id=c.started_by JOIN conversations conv ON conv.id=c.conversation_id WHERE p.user_id=? AND p.state='invited' AND c.status IN ('ringing','active') AND c.created_at>? ORDER BY c.created_at DESC LIMIT 10").bind(u.id,Math.floor(Date.now()/1000)-120).all<Record<string,unknown>>();
 return response({calls:rows.results??[]});
}
async function callInfo(env:Env,u:UserRow,id:string) {
 const call=await env.DB.prepare("SELECT c.id,c.conversation_id,c.call_type,c.status,c.created_at,c.started_by,conv.kind,conv.title FROM call_sessions c JOIN conversations conv ON conv.id=c.conversation_id JOIN call_participants p ON p.call_id=c.id WHERE c.id=? AND p.user_id=?").bind(id,u.id).first<Record<string,unknown>>();
 if(!call)return response({error:"Call not found."},404);
 const rows=await env.DB.prepare("SELECT p.user_id,p.state,u.username,u.display_name FROM call_participants p JOIN users u ON u.id=p.user_id WHERE p.call_id=?").bind(id).all<Record<string,unknown>>();
 return response({call,participants:rows.results??[]});
}
async function sendSignal(req:Request,env:Env,u:UserRow,id:string) {
 const x=await body(req),to=str(x.toUserId,64),kind=str(x.signalType,12),payload=typeof x.payload==="string"?x.payload:"";
 if(!await rateLimit(env.DB,`signal:${u.id}`,120,60))return response({error:"Call signaling rate limit reached."},429);
 if(!["offer","answer","ice","hangup","reject"].includes(kind)||payload.length>20000)return response({error:"Invalid call signal."},400);
 const callState=await env.DB.prepare("SELECT status FROM call_sessions WHERE id=?").bind(id).first<{status:string}>();
 if(!callState||callState.status==="ended")return response({error:"This call has ended."},410);
 const participants=await env.DB.prepare("SELECT user_id,state FROM call_participants WHERE call_id=? AND user_id IN (?,?)").bind(id,u.id,to).all<{user_id:string;state:string}>();
 if(participants.results?.length!==2||!participants.results.some(p=>p.user_id===u.id)||!participants.results.some(p=>p.user_id===to))return response({error:"Call participant not found."},403);
 await env.DB.prepare("INSERT INTO call_signals(id,call_id,sender_id,recipient_id,signal_type,payload,created_at) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),id,u.id,to,kind,payload,Math.floor(Date.now()/1000)).run();
 return response({ok:true});
}
async function getSignals(env:Env,u:UserRow,id:string) {
 const p=await env.DB.prepare("SELECT 1 FROM call_participants WHERE call_id=? AND user_id=?").bind(id,u.id).first();
 if(!p)return response({error:"Call not found."},404);
 const rows=await env.DB.prepare("SELECT id,sender_id,signal_type,payload,created_at FROM call_signals WHERE call_id=? AND recipient_id=? AND consumed_at IS NULL ORDER BY created_at LIMIT 30").bind(id,u.id).all<Record<string,unknown>>();
 if(rows.results?.length)await env.DB.batch(rows.results.map(r=>env.DB.prepare("UPDATE call_signals SET consumed_at=? WHERE id=?").bind(Math.floor(Date.now()/1000),r.id)));
 return response({signals:rows.results??[]});
}
export default { async fetch(req:Request,env:Env):Promise<Response> {
 const url=new URL(req.url),p=url.pathname;
 try {
  if(p==="/api/health"&&req.method==="GET"){await env.DB.prepare("SELECT 1 AS ok").first();return response({ok:true,app:"Adda",database:"ok"});}
  if(p==="/api/auth/register"&&req.method==="POST")return register(req,env);
  if(p==="/api/auth/login"&&req.method==="POST")return login(req,env);
  if(p==="/api/auth/recover"&&req.method==="POST")return resetWithCode(req,env);
  if(p==="/api/auth/recover/questions"&&req.method==="POST")return resetWithQuestions(req,env);
  if(p==="/api/auth/me"&&req.method==="GET"){const u=await auth(req,env.DB);return u?response({user:accountUser(u)}):response({error:"Not signed in."},401);}
  if(p==="/api/auth/logout"&&req.method==="POST"){const t=getCookie(req);if(t)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await hash(t)).run();return response({ok:true},200,{"set-cookie":setCookie("",0)});}
  const u=await requireAuth(req,env);
  if(p==="/api/account/recovery"&&req.method==="POST")return recoverySetup(req,env,u);
  if(p==="/api/users/search"&&req.method==="GET")return searchUsers(req,env,u,url);
  if(p==="/api/requests"&&req.method==="GET")return requests(env,u,url);
  if(p==="/api/requests"&&req.method==="POST")return sendRequest(req,env,u);
  let m=p.match(/^\/api\/requests\/([a-f0-9-]+)\/(accept|decline)$/);
  if(m&&req.method==="POST")return answerRequest(env,u,m[1],m[2]==="accept");
  if(p==="/api/contacts"&&req.method==="GET")return listContacts(env,u);
  if(p==="/api/groups"&&req.method==="POST")return createGroup(req,env,u);
  if(p==="/api/conversations"&&req.method==="GET")return listConversations(env,u);
  m=p.match(/^\/api\/conversations\/([a-f0-9-]+)\/messages$/);
  if(m&&req.method==="GET")return messages(req,env,u,m[1],url);
  if(m&&req.method==="POST")return sendMessage(req,env,u,m[1]);
  if(p==="/api/calls"&&req.method==="POST")return createCall(req,env,u);
  if(p==="/api/calls/incoming"&&req.method==="GET")return incomingCalls(env,u);
  m=p.match(/^\/api\/calls\/([a-f0-9-]+)$/);
  if(m&&req.method==="GET")return callInfo(env,u,m[1]);
  m=p.match(/^\/api\/calls\/([a-f0-9-]+)\/(join|decline|leave|end|signals)$/);
  if(m&&m[2]==="signals"&&req.method==="POST")return sendSignal(req,env,u,m[1]);
  if(m&&m[2]==="signals"&&req.method==="GET")return getSignals(env,u,m[1]);
  if(m&&req.method==="POST")return callAction(req,env,u,m[1],m[2]);
  return response({error:"Not found."},404);
 } catch(e) { const status=(e as {status?:number}).status??400;return response({error:e instanceof Error?e.message:"Request failed."},status); }
 }
};
