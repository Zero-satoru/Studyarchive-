import crypto from 'node:crypto';

const env = process.env;
const supa = env.SUPABASE_URL?.replace(/\/$/, '');
const service = env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = env.SUPABASE_BUCKET || 'Studyarchive';
const objectPath=(key)=>[bucket,...key.split('/')].map(encodeURIComponent).join('/');
async function storage(path,method='GET',body){
 const r=await fetch(`${supa}/storage/v1/${path}`,{method,headers:{apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)throw new Error(`Storage request failed (${r.status})`);
 return r.status===204?{}:r.json();
}
function storageUrl(url){return url.startsWith('https://')?url:`${supa}/storage/v1${url.startsWith('/')?'':'/'}${url}`;}
const subjects=['Mathematics','Science','English','Marathi','Hindi'];
const sections=['Notes','Assignments','Others'];
const cookie=(name,v,max=86400)=>`${name}=${v}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${max}`;
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function db(table,method='GET',query='',body){
  const r=await fetch(`${supa}/rest/v1/${table}${query}`,{method,headers:{apikey:service,Authorization:`Bearer ${service}`,'Content-Type':'application/json',Prefer:method==='GET'?'': 'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!r.ok)throw new Error(`Database request failed (${r.status})`);
  return r.status===204?[]:r.json();
}
async function body(req,limit=16000){let s='';for await(const c of req){s+=c;if(Buffer.byteLength(s)>limit)throw new Error('Request too large')}return s?JSON.parse(s):{}}
function reply(res,status,data,headers={}){res.statusCode=status;for(const [k,v] of Object.entries(headers))res.setHeader(k,v);res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));}
function fail(res,e){reply(res,400,{error:e?.message||'Request failed'});}
export default async function handler(req,res){
 try{
  if(!supa||!service||!env.ACCESS_PASSWORD||!env.ADMIN_PASSWORD) return reply(res,503,{error:'The app backend is not fully configured yet.'});
  const u=new URL(req.url,'https://studyarchive.vercel.app'); const p=u.pathname.replace(/^\/api\/?/,'').split('/').filter(Boolean).map(decodeURIComponent);
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('session='))?.slice(8);
  let session=null;
  if(token) {const rows=await db('archive_sessions','GET',`?token_hash=eq.${hash(token)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=*`);session=rows[0]||null;}
  if(req.method==='GET'&&p[0]==='session')return reply(res,200,{access:!!session,admin:!!session?.is_admin});
  if(req.method==='POST'&&p[0]==='login'){
   const v=await body(req,4096),pw=String(v.password||'');const admin=crypto.timingSafeEqual(crypto.createHash('sha256').update(pw).digest(),crypto.createHash('sha256').update(env.ADMIN_PASSWORD).digest());
   const access=admin||crypto.timingSafeEqual(crypto.createHash('sha256').update(pw).digest(),crypto.createHash('sha256').update(env.ACCESS_PASSWORD).digest());if(!access)return reply(res,401,{error:'Incorrect password'});
   const t=crypto.randomBytes(32).toString('hex');let reader=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('reader='))?.slice(7);if(!/^[a-f0-9]{64}$/.test(reader||''))reader=crypto.randomBytes(32).toString('hex');await db('archive_sessions','POST','',{token_hash:hash(t),reader,is_admin:admin,expires_at:new Date(Date.now()+86400000).toISOString()});return reply(res,200,{access:true,admin},{'Set-Cookie':[cookie('session',t),cookie('reader',reader,31536000)]});
  }
  if(req.method==='POST'&&p[0]==='logout'){if(token)await db('archive_sessions','DELETE',`?token_hash=eq.${hash(token)}`);return reply(res,200,{ok:true},{'Set-Cookie':cookie('session','',0)});}
  if(p[0]!==''&&!session)return reply(res,401,{error:'Sign in required'});
  if(p[0]==='notes'&&req.method==='GET'){const rows=await db('archive_notes','GET','?select=*&order=created_at.desc');return reply(res,200,rows.map(n=>({id:n.id,section:n.section,title:n.title,chapter:n.chapter,description:n.description,subject:n.subject,class:n.class,language:n.language,ext:n.ext,date:n.created_at,downloads:n.downloads})));}
  if(p[0]==='messages'&&req.method==='GET'){const q=session.is_admin?'?select=*&order=updated.desc':`?reader=eq.${session.reader}&select=*&order=updated.desc`;const rows=await db('archive_threads','GET',q);return reply(res,200,rows.map(t=>({id:t.id,name:t.name,subject:t.subject,kind:t.kind,updated:t.updated,unread:session.is_admin?t.admin_unread:t.user_unread,messages:t.messages})));}
  if(p[0]==='messages'&&p.length===1&&req.method==='POST'){
   if(session.is_admin)return reply(res,403,{error:'Students can start requests'});const v=await body(req),name=String(v.name||'').trim().slice(0,60),subject=String(v.subject||'').trim().slice(0,120),message=String(v.message||'').trim().slice(0,2000),kind=v.kind==='Request'?'Request':'Message';if(!name||!subject||!message)return reply(res,400,{error:'Fill all fields'});
   const now=new Date().toISOString();await db('archive_threads','POST','',{id:crypto.randomUUID(),reader:session.reader,name,subject,kind,updated:now,admin_unread:true,user_unread:false,messages:[{from:'Student',text:message,date:now}]});return reply(res,200,{ok:true});
  }
  if(p[0]==='messages'&&p[1]&&['reply','read'].includes(p[2])&&req.method==='POST'){
   const q=`?id=eq.${p[1]}${session.is_admin?'':`&reader=eq.${session.reader}`}&select=*`,rows=await db('archive_threads','GET',q);const t=rows[0];if(!t)return reply(res,404,{error:'Conversation not found'});
   if(p[2]==='read'){await db('archive_threads','PATCH',`?id=eq.${p[1]}`,session.is_admin?{admin_unread:false}:{user_unread:false});return reply(res,200,{ok:true});}
   const v=await body(req),message=String(v.message||'').trim().slice(0,2000);if(!message)return reply(res,400,{error:'Enter a message'});const now=new Date().toISOString();const patch={messages:[...t.messages,{from:session.is_admin?'Admin':'Student',text:message,date:now}],updated:now,admin_unread:!session.is_admin,user_unread:!!session.is_admin};await db('archive_threads','PATCH',`?id=eq.${p[1]}`,patch);return reply(res,200,{ok:true});
  }
  if(p[0]==='upload'&&req.method==='POST'){
   if(!session.is_admin)return reply(res,403,{error:'Admin required'});const v=await body(req,12000),ext=String(v.filename||'').split('.').pop().toLowerCase();if(!['pdf','png','jpg','jpeg','txt','docx'].includes(ext)||!sections.includes(v.section)||!subjects.includes(v.subject)||!['8','9','10','11','12'].includes(String(v.class))||!String(v.title||'').trim()||!String(v.chapter||'').trim())return reply(res,400,{error:'Invalid fields'});
   const id=crypto.randomUUID(),key=`${id}.${ext}`,signed=await storage(`object/upload/sign/${objectPath(key)}`,'POST',{}),url=storageUrl(signed.url);return reply(res,200,{uploadUrl:url,id,key,ext,metadata:{section:v.section,title:String(v.title).slice(0,150),chapter:String(v.chapter).slice(0,150),description:String(v.description||'').slice(0,500),subject:v.subject,class:String(v.class),language:String(v.language||'English').slice(0,30),ext}});
  }
  if(p[0]==='upload-complete'&&req.method==='POST'){
   if(!session.is_admin)return reply(res,403,{error:'Admin required'});const v=await body(req),m=v.metadata||{};if(!v.key||!v.id||!m.title)return reply(res,400,{error:'Invalid upload metadata'});const row={id:v.id,object_key:v.key,...m,created_at:new Date().toISOString(),downloads:0};await db('archive_notes','POST','',row);return reply(res,200,{ok:true});
  }
  if(p[0]==='file'&&p[1]&&req.method==='GET'){
   const rows=await db('archive_notes','GET',`?id=eq.${p[1]}&select=*`),n=rows[0];if(!n)return reply(res,404,{error:'Not found'});if(u.searchParams.has('download'))await db('archive_notes','PATCH',`?id=eq.${n.id}`,{downloads:n.downloads+1});const signed=await storage(`object/sign/${objectPath(n.object_key)}`,'POST',{expiresIn:120});const url=storageUrl(signed.signedURL)+(u.searchParams.has('download')?`&download=${encodeURIComponent(String(n.title).replace(/[\\/:*?"<>|]/g,'-')+'.'+n.ext)}`:'');res.writeHead(302,{Location:url,'Cache-Control':'no-store'});return res.end();
  }
  if(p[0]==='delete'&&p[1]&&req.method==='POST'){
   if(!session.is_admin)return reply(res,403,{error:'Admin required'});const rows=await db('archive_notes','GET',`?id=eq.${p[1]}&select=*`),n=rows[0];if(!n)return reply(res,404,{error:'Not found'});await storage(`object/${encodeURIComponent(bucket)}`,'DELETE',{prefixes:[n.object_key]});await db('archive_notes','DELETE',`?id=eq.${p[1]}`);return reply(res,200,{ok:true});
  }
  if(p[0]==='edit'&&p[1]&&req.method==='POST'){
   if(!session.is_admin)return reply(res,403,{error:'Admin required'});const v=await body(req);if(!sections.includes(v.section)||!subjects.includes(v.subject)||!['8','9','10','11','12'].includes(String(v.class))||!String(v.title||'').trim()||!String(v.chapter||'').trim())return reply(res,400,{error:'Invalid fields'});await db('archive_notes','PATCH',`?id=eq.${p[1]}`,{section:v.section,title:String(v.title).slice(0,150),chapter:String(v.chapter).slice(0,150),subject:v.subject,class:String(v.class),language:String(v.language||'English').slice(0,30)});return reply(res,200,{ok:true});
  }
  return reply(res,404,{error:'Not found'});
 }catch(e){console.error('StudyArchive API:',e.message);return fail(res,e);}
}
