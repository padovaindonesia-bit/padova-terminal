import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import vm from 'node:vm'
import gateway,{render,payload} from './worker.mjs'
import bundle from './bundle.mjs'
import {createHash} from 'node:crypto'
const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync('schema.sql','utf8'))
const DB={prepare:q=>({bind:(...a)=>{const stmt=db.prepare(q);return {first:()=>stmt.get(...a),run:()=>stmt.run(...a),all:()=>({results:stmt.all(...a)})}}})}
const M='https://owner.test',S='https://staff.test'
const env={DB,MANAGER:M,STAFF:S,SETUP:'a'.repeat(64),DEVICE_KEY:'b'.repeat(64),FIELD_API:'field',CLIENT_ID:'test',CLIENT_SECRET:'test',REFRESH_TOKEN:'test'}
const run=(host,path,token='',data,origin=host)=>gateway.fetch(new Request(host+path,{method:data?'POST':'GET',headers:{Cookie:'__Host-padova='+token,Origin:origin,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),{...env,ROLE:host===S?'staff':'manager'})
test('Each route compiles, no unresolved template controls or legacy tablet registration',()=>{
 for(const k of Object.keys(bundle.pages)){
 const role=['staff','dispatch'].includes(k)
 const h=render(k,role)
 assert.doesNotMatch(h,/<\?|TEST-DACRON|Periksa aktivasi|tabletId|v2ManageStaffDevice/)
 assert.throws(()=>render(k,!role))
 for(const a of h.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(a[1])
 }
 assert.throws(()=>render('bogus',false))
})
test('Setup fails closed and passkeys require user verification',async()=>{
 assert.equal((await run(M,'/begin','',{code:'bad'})).status,403)
 const opt=await (await run(M,'/begin','',{code:env.SETUP})).json()
 assert.equal(opt.authenticatorSelection.userVerification,'required')
 assert.equal(opt.rp.id,'owner.test')
 assert.notEqual((await run(M,'/finish','',{result:{}})).status,200)
 assert.equal((await run(M,'/rpc','',{})).status,401)
})
test('Owner can pair once, reload, revoke. Staff cannot operate as owner.',async t=>{
 const token='c'.repeat(64),hash=createHash('sha256').update(token).digest('hex')
 db.prepare("insert into kv values (?,?,?)").run('session:'+hash,JSON.stringify({role:'manager',id:'test'}),Date.now()/1000+100)
 t.mock.method(globalThis,'fetch',async(url,options)=>{
 if(url.includes('oauth2'))return Response.json({access_token:'fake'})
 const p=JSON.parse(options.body)
 assert.equal(p.function,'padovaFieldGateway')
 assert.ok(['connectStaff','v2StaffApi'].includes(p.parameters[0]))
 return Response.json({done:true,response:{result:{ok:true}}})
 })
 assert.equal((await run(S,'/invite',token,{})).status,401)
 assert.equal((await run(M,'/invite',token,{},S)).status,403)
 const {code}=await (await run(M,'/invite',token,{})).json()
 const r=await run(S,'/pair','',{code}),cookie=r.headers.get('Set-Cookie')
 assert.match(cookie,/Secure; SameSite=Strict; HttpOnly/)
 const staff=cookie.split('=')[1].split(';')[0]
 assert.equal((await run(S,'/pair','',{code})).status,403)
 assert.equal((await run(S,'/',staff)).status,200)
 assert.equal((await run(S,'/?ui=finance',staff)).status,403)
 assert.equal((await run(M,'/rpc',staff,{method:'v3Dashboard'})).status,401)
 assert.equal((await run(S,'/rpc',staff,{method:'v2OwnerApi'})).status,403)
 assert.equal((await run(S,'/rpc',staff,{method:'v2StaffApi',arg:{action:'paySupplier'}})).status,403)
 assert.equal((await run(S,'/rpc',staff,{method:'v2StaffApi',arg:{action:'itemLookup'}})).status,200)
 const devices=await (await run(M,'/sessions',token,{})).json()
 await run(M,'/revoke',token,{id:devices.find(d=>d.role==='staff').id})
 assert.equal((await run(S,'/rpc',staff,{method:'v2StaffApi'})).status,401)
 assert.equal((await run(M,'/logout',token,{})).status,200)
 assert.equal((await run(M,'/sessions',token,{})).status,401)
})
test('Server supplies staff credential and drops owner fields',()=>{
 const arg=payload(true,'v2StaffApi',{action:'stockIn',deviceToken:'client',overrideReservation:true,price:2},env.DEVICE_KEY)
 assert.equal(arg.deviceToken,env.DEVICE_KEY)
 assert.equal(arg.overrideReservation,undefined)
 assert.equal(arg.price,undefined)
})
test('Private Apps Script gateway enforces Field Test and owner checks before forwarding',()=>{
 let calls=0
 const ctx=vm.createContext({V3_FIELD:false,v2AuthorizeOwner_:()=>{},v3Books_:()=>{},v2StaffApi:x=>{calls++;return x}})
 vm.runInContext(fs.readFileSync('Gateway.gs','utf8'),ctx)
 const call=()=>ctx.padovaFieldGateway('v2StaffApi',{overrideReservation:true})
 assert.throws(call);ctx.V3_FIELD=true
 assert.equal(call().overrideReservation,false)
 ctx.v2AuthorizeOwner_=()=>{throw Error('Owner required')}
 assert.throws(call);assert.equal(calls,1)
})
