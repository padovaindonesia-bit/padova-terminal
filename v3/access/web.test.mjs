import {JSDOM,VirtualConsole} from 'jsdom'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHmac,createHash} from 'node:crypto'
import vm from 'node:vm'
import fs from 'node:fs'
import manager from './manager.generated.js'
import staff from './staff.generated.js'
import bundle from './bundle.mjs'
function db(){
 const d=new DatabaseSync(':memory:');d.exec(fs.readFileSync('schema.sql','utf8'))
 return {prepare:q=>{const s=d.prepare(q);return {bind:(...a)=>({first:()=>s.get(...a),run:()=>s.run(...a),all:()=>({results:s.all(...a)})}),run:()=>s.run()}},batch:steps=>steps.map(s=>s.run())}
}
const M='https://management.test',S='https://padova-v3-staff.pastelcrust256.chatgpt.site'
const env=[M,S].map((SITE_ORIGIN,i)=>({SITE_ORIGIN,DB:db(),SIGN_KEY:(i?'b':'a').repeat(64),CONTROL:'c'.repeat(64),BRIDGE_ID:'AKfy'+'x'.repeat(64),OWNER_PRIVATE:'confirmed'}))
const app=(i,r)=>[manager,staff][i].fetch(r,env[i])
const req=(i,path,cookie='',body,user='owner',origin=env[i].SITE_ORIGIN)=>app(i,new Request(env[i].SITE_ORIGIN+path,{method:body?'POST':'GET',headers:{'oai-authenticated-user-id':user,origin,cookie,'Content-Type':'application/json'},body:body&&JSON.stringify(body)}))
const cookie=r=>r.headers.get('set-cookie').split(';')[0]
const store=new Map(),log=[]
const ctx=vm.createContext({V3_FIELD:true,V2_OWNER_EMAIL:'owner',Session:{getEffectiveUser:()=>({getEmail:()=>'owner'})},Utilities:{Charset:{UTF_8:'utf8'},computeHmacSha256Signature:(s,k)=>createHmac('sha256',k).update(s).digest()},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},PropertiesService:{getScriptProperties:()=>({getProperty:k=>store.get(k),setProperty:(k,v)=>store.set(k,v)})},v2AuthorizeOwner_:()=>assert.equal(ctx.webPrincipal_(),'owner'),v2Json_:v=>v,v2StaffApi:r=>({ok:true,request:r}),v3Dashboard:()=>({pending:[]})})
const digest=value=>createHash('sha256').update(value).digest('hex')
Object.assign(ctx,{v2Hash_:digest,v2Open_:()=>({}),V2_SPLIT_BOOK_IDS:{inventory:'fixture'},v2Sheet_:()=>({getParent:()=>({getId:()=>'fixture'}),getRange:()=>({getDisplayValues:()=>[['Item Code']]})})})
vm.runInContext(fs.readFileSync('Bridge.gs','utf8').replace('MANAGER_DIGEST',digest(env[0].SIGN_KEY)).replace('STAFF_DIGEST',digest(env[1].SIGN_KEY)),ctx)
test('registration requires the correct role fingerprint, fresh timestamp and signature',()=>{
 for(const [i,role] of ['manager','staff'].entries()){
  const key=env[i].SIGN_KEY,property='FT_SITE_'+role.toUpperCase()
  function proof(registration,signing,at=Date.now()){
   const data=JSON.stringify({role,at,method:'verifySite',nonce:'e'.repeat(64)})
   return ctx.doPost({postData:{contents:JSON.stringify({registration,data,mac:createHmac('sha256',signing).update(data).digest('hex')})}})
  }
  assert.equal(proof(key,key,Date.now()-120000).accepted,false)
  assert.equal(proof(key,'bad').accepted,false)
  assert.equal(proof(env[1-i].SIGN_KEY,env[1-i].SIGN_KEY).accepted,false)
  assert(!store.has(property))
 }
})
global.fetch=async (url,opt)=>{
 if(url.startsWith(S+'/'))return app(1,new Request(url,opt))
 assert(url.startsWith('https://script.google.com/macros/s/'))
 const e={postData:{contents:opt.body}};log.push(e)
 return Response.json(ctx.doPost(e))
}
test('both origins, protected management, all views, revocation and signed API',async()=>{
 assert.equal((await req(0,'/', '',null,'')).status,403)
 assert.equal((await req(1,'/rpc','',{method:'v2OwnerApi'})).status,401)
 assert.match(await (await req(1,'/')).text(),/Sistem terhubung/)
 assert.match(await (await req(0,'/')).text(),/Field Test connected/)
 assert.equal(store.get('FT_SITE_MANAGER'),env[0].SIGN_KEY)
 assert.equal(store.get('FT_SITE_STAFF'),env[1].SIGN_KEY)
 log.length=0
 const own=cookie(await req(0,'/pair','',{}))
 assert.equal((await req(0,'/',own,null,'someone')).status,403)
 assert.equal((await req(0,'/rpc',own,{},'owner',S)).status,403)
 assert.equal((await req(0,'/pair','',{})).status,403)
 const invite=async staff=>(await (await req(0,'/invite',own,{staff})).json()).code
 const personal=cookie(await req(0,'/pair','',{code:await invite(false)}))
 const code=await invite(true)
 assert.equal((await req(1,'/pair','',{code:'123'})).status,403)
 const tablet=cookie(await req(1,'/pair','',{code}))
 assert.equal((await req(1,'/pair','',{code})).status,403)
 const client=await (await req(0,'/client.js',own)).text()
 const scanner=await (await req(1,'/camera.js',tablet)).text()
 const failures=[]
 for(const k of Object.keys(bundle.pages)){
  const isStaff=['staff','dispatch'].includes(k)
  const r=await req(+isStaff,'/?ui='+encodeURIComponent(k),isStaff?tablet:personal)
  assert.equal(r.status,200,k)
  const page=await r.text()
  assert.doesNotMatch(page,/<iframe|http-equiv=.refresh|script.google.com|google\.script\.run|<\?/)
  assert.match(page,/client.js/);assert.match(page,/viewport/)
  for(const a of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(a[1])
  const vc=new VirtualConsole()
  vc.on('jsdomError',err=>failures.push(k+' '+err.message))
  const dom=new JSDOM(page.replace('<script src="/client.js"></script>',()=>'<script>'+client+'</script>').replace('<script src="/camera.js"></script>',()=>'<script>'+scanner+'</script>'),{url:(isStaff?S:M)+'/?ui='+encodeURIComponent(k),runScripts:'dangerously',virtualConsole:vc,beforeParse(win){
   win.HTMLCanvasElement.prototype.getContext=()=>({});win.HTMLDialogElement.prototype.showModal=function(){this.open=true}
   win.fetch=async()=>new Response('{}',{status:503});win.scrollTo=()=>{}
  }})
  await new Promise(r=>setImmediate(r))
  if(k==='staff')assert.match(dom.window.document.body.textContent,/Pindai QR barang/)
  if(k==='device')assert.match(dom.window.document.body.textContent,/Connect or replace staff tablet/)
  assert.equal(dom.window.location.origin,isStaff?S:M)
  dom.window.close()
  if(!isStaff)assert.equal((await req(1,'/?ui='+encodeURIComponent(k),tablet)).status,404)
 }
 assert.equal((await req(1,'/rpc',tablet,{method:'v2OwnerApi'})).status,403)
 assert.deepEqual(await (await req(0,'/rpc',own,{method:'v3Dashboard'})).json(),{pending:[]})
 assert.deepEqual(failures,[])
 const item=await (await req(1,'/rpc',tablet,{method:'v2StaffApi',arg:{action:'itemLookup',itemCode:'ABC',overrideReservation:true,price:99}})).json()
 assert.deepEqual(item,{ok:true,request:{action:'itemLookup',itemCode:'ABC',overrideReservation:false}})
 assert.equal(ctx.doPost(log[0]).accepted,false)
 assert.equal(ctx.doPost({postData:{contents:log[1].postData.contents.replace('ABC','DEF')}}).accepted,false)
 assert.equal(ctx.doPost({postData:{contents:'{}'}}).accepted,false)
 const list=await (await req(0,'/sessions',own,{})).json()
 assert.equal(list.length,3)
 for(const d of list.filter(s=>!s.me))assert.equal((await req(0,'/revoke',own,{staff:d.role==='staff',id:d.id})).status,200)
 assert.equal((await req(1,'/rpc',tablet,{})).status,401)
 assert.equal((await req(0,'/rpc',personal,{})).status,401)
})
