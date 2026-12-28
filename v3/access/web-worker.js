// Sites dispatch authenticates the private owner origin. The staff origin never trusts that identity.
const {staff,html,scan,client,form}=SITE
const role=staff?'staff':'manager',day=86400
const staffSite='https://padova-v3-staff.pastelcrust256.chatgpt.site'
const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)))
const now=()=>Math.floor(Date.now()/1000)
function check(condition,status=403){if(!condition)throw status}
const valid=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(self), microphone=(), geolocation=()','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"}
function send(x,type='application/json',status=200,h={}){
 return new Response(type==='application/json'?JSON.stringify(x):x,{status,headers:{...headers,'Content-Type':type+'; charset=utf-8',...h}})
}
function result(x,cookie){return send(x,'application/json',200,cookie?{'Set-Cookie':cookie}:{})}
function newCookie(id,ttl){return '__Host-padova='+id+'; Path=/; Secure; SameSite=Lax; HttpOnly; Max-Age='+ttl}
function code(){const a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=4200000000);return String(a[0]%100000000).padStart(8,'0')}
async function backend(env,method,arg,register=false){
 check(valid(env.SIGN_KEY)&&/^AKfy[\w-]{45,120}$/.test(env.BRIDGE_ID),503)
 const key=await crypto.subtle.importKey('raw',enc.encode(env.SIGN_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const data=JSON.stringify({role,method,arg,at:Date.now(),nonce:random()})
 const mac=hex(await crypto.subtle.sign('HMAC',key,enc.encode(data)))
 const res=await fetch('https://script.google.com/macros/s/'+env.BRIDGE_ID+'/exec',{method:'POST',body:JSON.stringify({data,mac,registration:register&&method==='verifySite'?env.SIGN_KEY:undefined}),headers:{'Content-Type':'application/json'},redirect:'manual'})
 // Apps Script ContentService returns a one-use response location. Never forward POST or cookies.
 let r=res
 if([302,303].includes(res.status)){
  const location=new URL(res.headers.get('location'))
  check(location.origin==='https://script.googleusercontent.com',502)
  r=await fetch(location.href,{redirect:'error'})
 }
 check(r.ok&&r.headers.get('content-type')?.includes('application/json'),502)
 const out=await r.json();check(out.accepted===true,502);return out.result
}
const stock=['stockChoices','itemLookup','stockIn','stockOut','dispatchChoices','dispatchLookup','dispatchBatchConfirm']
async function handle(req,env){
 const u=new URL(req.url),p=u.pathname
 check(u.protocol==='https:'&&u.origin===env.SITE_ORIGIN)
 const principal=req.headers.get('oai-authenticated-user-id')
 if(!staff)check(principal&&env.OWNER_PRIVATE==='confirmed')
 const sql=(s,...args)=>args.length?env.DB.prepare(s).bind(...args):env.DB.prepare(s)
 async function get(k){return JSON.parse((await sql('SELECT val FROM kv WHERE k=? AND expiry>?',k,now()).first())?.val||'null')}
 const put=(k,v,ttl)=>sql('INSERT OR REPLACE INTO kv VALUES (?,?,?)',k,JSON.stringify(v),now()+ttl).run()
 const raw=req.headers.get('cookie')?.match(/(?:^|; *)__Host-padova=([0-9a-f]{64})(?:;|$)/)?.[1]
 const key=raw?'session:'+await hash(raw):null,session=key&&await get(key)
 const owner=staff?null:await get('enrolled')
 if(owner)check(owner===await hash(principal))
 const active=session?.role===role
 async function control(action,id){
  if(action==='sessions'){
   const list=await sql("SELECT val FROM kv WHERE k LIKE 'session:%' AND expiry>?",now()).all()
   return list.results.map(x=>JSON.parse(x.val)).map(d=>({...d,me:d.id===session?.id}))
  }
  if(action==='revoke'){
   check(id&&id!==session?.id)
   await sql("DELETE FROM kv WHERE k LIKE 'session:%' AND json_extract(val,'$.id')=?",id).run()
   await sql("DELETE FROM kv WHERE k='pair'").run()
   return {ok:true}
  }
  check(action==='invite')
  const pin=code();await put('pair',await hash(pin),300);return {code:pin}
 }
 async function remote(action,id){
  check(!staff&&valid(env.CONTROL),503)
  const r=await fetch(staffSite+'/control',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+env.CONTROL},body:JSON.stringify({action,id}),redirect:'error'})
  check(r.ok&&r.headers.get('content-type')?.includes('application/json'),502);return r.json()
 }
 if(req.method==='GET'){
  if(p==='/login.js')return send(client,'text/javascript')
  check(['/','/client.js','/camera.js'].includes(p),404)
  if(!active){
   let login=!staff&&(!owner||!(await control('sessions')).length)?form.replace('data-pair','data-first'):form
   if(p==='/'){
    const marker='verified:'+env.BRIDGE_ID
    if(!await get(marker)){
     const reserved=await sql('INSERT INTO kv VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET expiry=excluded.expiry WHERE expiry<? RETURNING k','probe','true',now()+60,now()).first()
     if(reserved){
      try{
       const r=await backend(env,'verifySite',null,true)
       if(r.connected&&r.role===role)await put(marker,true,3650*day)
      }catch{}
     }
    }
    const verified=await get(marker)
    login=login.replace('</main>','<p role="status" style="font-size:14px;margin-bottom:0;color:'+(verified?'#207557':'#8c4223')+'">'+(staff?(verified?'Sistem terhubung':'Koneksi belum terverifikasi'):(verified?'Field Test connected':'Connection not verified'))+'</p></main>')
   }
   return send(login,'text/html')
  }
  if(p==='/client.js')return send(client,'text/javascript')
  if(p==='/camera.js'&&staff)return send(scan,'text/javascript')
  const view=u.searchParams.get('ui')||(staff?'staff':'home')
  check(Object.hasOwn(html,view),404)
  return send(html[view],'text/html')
 }
 check(req.method==='POST'&&req.headers.get('content-type')==='application/json')
 const admin=staff&&p==='/control'
 if(admin)check(valid(env.CONTROL)&&await hash(req.headers.get('Authorization')||'')===await hash('Bearer '+env.CONTROL))
 else check(req.headers.get('origin')===u.origin)
 check(+req.headers.get('content-length')<250000,413)
 const text=await req.text();check(text.length<240000,413)
 const b=JSON.parse(text)
 if(admin)return result(await control(b.action,b.id))
 if(p==='/pair'){
  check(!active)
  const t=now()
  await sql('DELETE FROM kv WHERE expiry<=?',t).run()
  const row=await sql("INSERT INTO kv VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET val=val+1 RETURNING val",'limit:'+Math.floor(t/300),t+600).first()
  check(Number(row.val)<=20,429)
  const token=random(),ttl=(staff?180:90)*day
  const first=!staff&&(!owner||!(await control('sessions')).length)
  if(!first){
   check(typeof b.code==='string'&&/^\d{8}$/.test(b.code))
   check(await sql("DELETE FROM kv WHERE k='pair' AND expiry>? AND val=? RETURNING val",t,JSON.stringify(await hash(b.code))).first())
  }
  const steps=[]
  if(first&&!owner)steps.push(sql("INSERT INTO kv VALUES ('enrolled',?,?)",JSON.stringify(await hash(principal)),253402300799))
  if(staff)steps.push(sql("DELETE FROM kv WHERE k LIKE 'session:%'"))
  steps.push(sql('INSERT INTO kv VALUES (?,?,?)','session:'+await hash(token),JSON.stringify({id:crypto.randomUUID(),created:Date.now(),role}),t+ttl))
  await env.DB.batch(steps)
  return result({ok:true},newCookie(token,ttl))
 }
 check(active,401)
 if(p==='/rpc'){
  if(staff)check(b.method==='v2StaffApi'&&stock.includes(b.arg?.action))
  else check(['v2OwnerApi','v3Dashboard','v3View','refreshShadowReports'].includes(b.method))
  return result(await backend(env,b.method,b.arg))
 }
 if(p==='/logout'){
  if(!staff)check((await control('sessions')).length>1,409)
  await sql('DELETE FROM kv WHERE k=?',key).run();return result({ok:true},newCookie('',0))
 }
 check(!staff)
 if(p==='/sessions')return result([...(await control('sessions')),...(await remote('sessions').catch(()=>[]))])
 if(p==='/invite'||p==='/revoke')return result(await (b.staff?remote:control)(p.slice(1),b.id))
 throw 404
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){return send({ok:false},'application/json',typeof e==='number'?e:502)}}}
