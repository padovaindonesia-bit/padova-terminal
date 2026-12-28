import {generateRegistrationOptions,generateAuthenticationOptions,verifyRegistrationResponse,verifyAuthenticationResponse} from '@simplewebauthn/server'
import bundle from './bundle.mjs'
const day=86400,now=()=>Math.floor(Date.now()/1000),id=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex')
const safe={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"}
const send=(x,status=200,type='application/json',headers={})=>new Response(type==='application/json'?JSON.stringify(x):x,{status,headers:{...safe,'Content-Type':type+'; charset=utf-8',...headers}})
const cookie=(v,ttl)=>send({ok:true},200,'application/json',{'Set-Cookie':'__Host-padova='+v+'; Path=/; Secure; SameSite=Strict; HttpOnly; Max-Age='+ttl})
function requireOK(condition,status=403){if(!condition)throw status}
export function render(ui,staff){
 const name=Object.hasOwn(bundle.pages,ui)&&bundle.pages[ui]
 requireOK(name&&staff===['staff','dispatch'].includes(ui))
 return bundle.templates[name].replace(/<\? if\s*\(ownerMode\)\s*\{ \?>([\s\S]*?)<\? \}(?:else\{ \?>([\s\S]*?)<\? \})? \?>/g,(_,a,b)=>staff?b||'':a)
 .replaceAll('<?= section ?>',ui).replaceAll('<?= ownerMode ?>',String(!staff))
}
const staffActions=['stockChoices','itemLookup','stockIn','stockOut','dispatchChoices','dispatchLookup','dispatchBatchConfirm'];
export function payload(staff,method,arg,token){
 if(staff){
  requireOK(method==='v2StaffApi'&&staffActions.includes(arg?.action)&&/^[0-9a-f]{64}$/.test(token))
  const {action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items}=arg
  return {action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items:items?.map(({itemCode,soLineId,qty})=>({itemCode,soLineId,qty})),deviceToken:token}
 }
 requireOK(['v2OwnerApi','v3Dashboard','v3View','refreshShadowReports'].includes(method))
 return arg
}
async function invoke(env,method,input){
 requireOK(env.FIELD_API&&env.CLIENT_ID&&env.CLIENT_SECRET&&env.REFRESH_TOKEN,503)
 const oauth=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:env.CLIENT_ID,client_secret:env.CLIENT_SECRET,refresh_token:env.REFRESH_TOKEN,grant_type:'refresh_token'})})
 const {access_token}=await oauth.json();requireOK(oauth.ok&&access_token,502)
 const res=await fetch('https://script.googleapis.com/v1/scripts/'+encodeURIComponent(env.FIELD_API)+':run',{method:'POST',headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'},body:JSON.stringify({function:'padovaFieldGateway',parameters:[method,input??null],devMode:false})})
 const out=await res.json();requireOK(res.ok&&out.done&&!out.error&&out.response,502)
 return out.response.result
}
async function handle(req,env){
 const u=new URL(req.url),p=u.pathname,staff=env.ROLE==='staff'
 requireOK(['manager','staff'].includes(env.ROLE)&&u.origin===(staff?env.STAFF:env.MANAGER)&&env.STAFF!==env.MANAGER&&u.protocol==='https:')
 const sql=(s,...v)=>env.DB.prepare(s).bind(...v)
 const put=(k,x,ttl)=>sql('INSERT OR REPLACE INTO kv VALUES (?,?,?)',k,JSON.stringify(x),now()+ttl).run()
 const read=async(k,take=false)=>{const row=await sql(take?'DELETE FROM kv WHERE k=? AND expiry>? RETURNING val':'SELECT val FROM kv WHERE k=? AND expiry>?',k,now()).first();return row?JSON.parse(row.val):null}
 const limit=async(key,n)=>{const t=now(),k='limit:'+key+':'+Math.floor(t/300)
 const row=await sql("INSERT INTO kv VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET val=val+1 RETURNING val",k,t+600).first()
 requireOK(+row.val<=n,429)}
 const raw=req.headers.get('cookie')?.match(/(?:^|; *)__Host-padova=([0-9a-f]{64})(?:;|$)/)?.[1]
 const key=raw?'session:'+await hash(raw):null,sess=key&&await read(key),active=sess?.role===env.ROLE
 async function enter(){
  const token=id(),ttl=(staff?90:30)*day
  await put('session:'+await hash(token),{id:crypto.randomUUID(),role:env.ROLE,created:Date.now()},ttl)
  return cookie(token,ttl)
 }
 if(req.method==='GET'){
  if(p==='/login.js')return send(bundle.login,200,'text/javascript')
  if(!active)return send(bundle.form,200,'text/html')
  if(p==='/client.js')return send(bundle.client,200,'text/javascript')
  if(p==='/_staff'&&!staff)return Response.redirect(env.STAFF,303)
  requireOK(p==='/',404)
  return send(render(u.searchParams.get('ui')||(staff?'staff':'home'),staff),200,'text/html')
 }
 requireOK(req.method==='POST'&&req.headers.get('origin')===u.origin&&req.headers.get('content-type')==='application/json')
 const body=await req.text();requireOK(body.length<200000,413)
 const b=JSON.parse(body)
 if(p==='/mode')return send({staff,setup:!staff&&!await read('owner')})
 if(['/begin','/finish','/pair'].includes(p)){
  await limit(await hash(req.headers.get('CF-Connecting-IP')||'local'),18)
  await sql('DELETE FROM kv WHERE expiry<=?',now()).run()
  if(staff){
   requireOK(p==='/pair'&&/^\d{8}$/.test(b.code))
   await limit('pair',15)
   const pair=await read('pair');requireOK(pair&&await hash(b.code)===pair&&await read('pair',true)===pair)
   return enter()
  }
  const rpID=u.hostname,owner=await read('owner')
  if(p==='/begin'){
   if(!owner)requireOK(env.SETUP?.length>=32&&await hash(String(b.code))===await hash(env.SETUP))
   const options=owner?await generateAuthenticationOptions({rpID,userVerification:'required',allowCredentials:[{id:owner.id}]}):await generateRegistrationOptions({rpName:'PADOVA Management',rpID,userName:'Management',authenticatorSelection:{residentKey:'required',userVerification:'required'}})
   await put('challenge:'+options.challenge,{register:!owner},180)
   return send(options)
  }
  requireOK(p==='/finish')
  const response=b.result,challenge=JSON.parse(Buffer.from(response.response.clientDataJSON,'base64url').toString()).challenge
  const check=await read('challenge:'+challenge,true)
  requireOK(check&&check.register===!owner)
  const opts={response,expectedChallenge:challenge,expectedOrigin:u.origin,expectedRPID:rpID,requireUserVerification:true}
  if(!owner){
   const v=await verifyRegistrationResponse(opts);requireOK(v.verified)
   const c=v.registrationInfo.credential
   await sql('INSERT INTO kv VALUES (?,?,?)','owner',JSON.stringify({id:c.id,publicKey:Buffer.from(c.publicKey).toString('base64url'),counter:c.counter}),253402300799).run()
  }else{
   requireOK(owner.id===response.id)
   const v=await verifyAuthenticationResponse({...opts,credential:{...owner,publicKey:Buffer.from(owner.publicKey,'base64url')}})
   requireOK(v.verified)
   if(v.authenticationInfo.newCounter>owner.counter)await sql("UPDATE kv SET val=? WHERE k='owner' AND val=?",JSON.stringify({...owner,counter:v.authenticationInfo.newCounter}),JSON.stringify(owner)).run()
  }
  return enter()
 }
 requireOK(active,401)
 if(p==='/logout'){await read(key,true);return cookie('',0)}
 if(p==='/rpc'){
  const arg=payload(staff,b.method,b.arg,env.DEVICE_KEY)
  return send(await invoke(env,b.method,arg))
 }
 requireOK(!staff)
 if(p==='/invite'){
  requireOK(/^[0-9a-f]{64}$/.test(env.DEVICE_KEY),503)
  const connected=await invoke(env,'connectStaff',env.DEVICE_KEY)
  requireOK(connected?.ok||connected?.active,503)
  const num=crypto.getRandomValues(new Uint32Array(1))[0],code=String(num%100000000).padStart(8,'0')
  await put('pair',await hash(code),300);return send({code})
 }
 if(p==='/sessions'){
  const result=await sql("SELECT val FROM kv WHERE k LIKE 'session:%' AND expiry>?",now()).all()
  return send(result.results.map(r=>JSON.parse(r.val)).map(d=>({...d,me:d.id===sess.id})))
 }
 if(p==='/revoke'){
  requireOK(typeof b.id==='string'&&b.id!==sess.id)
  await sql("DELETE FROM kv WHERE k LIKE 'session:%' AND json_extract(val,'$.id')=?",b.id).run();return send({ok:true})
 }
 throw 404
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){return send({ok:false},typeof e==='number'?e:400)}}}
