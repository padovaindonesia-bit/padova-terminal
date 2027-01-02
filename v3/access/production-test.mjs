// Exercise the exact signed gateway using only simulated Google services.
import fs from 'node:fs'
import vm from 'node:vm'
import {createHmac} from 'node:crypto'
const root='../official-checks/',read=n=>fs.readFileSync(root+n,'utf8')
let fixture=read('four-workbook-pilot.fixture.js')
fixture=fixture.slice(0,fixture.indexOf('    // The default pilot'))+fixture.slice(fixture.indexOf('    const ss=v2Open_();'),fixture.indexOf('    // Shadow Sales Orders startup'))+`
 Session.getEffectiveUser=Session.getActiveUser;Session.getActiveUser=()=>({getEmail:()=>''})
 Utilities.computeHmacSha256Signature=hmac;Utilities.Charset={UTF_8:'utf8'}

 function call(role,path,body,token=(role==='manager'?'a':'b').repeat(64)){
  return JSON.parse(doPost({postData:{contents:JSON.stringify({role,path,body,token})}}).text)
 }
 for(const role of ['staff','manager']){
  const invite=pagesInvite_(role)
  must(!call(role,'pair',{code:'bad'}).accepted,'bad code')
  must(call(role,'pair',invite).result.paired,'pair')
  must(!call(role,'pair',invite).accepted,'replay')
 }
 const tablet=call('manager','sessions',{}).result.find(d=>d.role==='staff')
 must(tablet.until-tablet.created===180*86400000,'180 days for staff')
 must(call('manager','session',{},'b'.repeat(64)).result.expired,'wrong device')
 const tokens=['c','d','e','f'].map(k=>k.repeat(64))
 for(const t of tokens)must(call('staff','pair',pagesInvite_('staff'),t).result.paired,'add staff')
 const sixth='1'.repeat(64),pending=pagesInvite_('staff')
 must(!call('staff','pair',pending,sixth).accepted,'sixth rejected')
 const list=()=>call('manager','sessions',{}).result.filter(d=>d.role==='staff')
 must(list().length===5&&list()[0].until===tablet.until,'preserve original')
 const target=list()[2].id
 must(!call('staff','rename',{id:target,name:'No'}).accepted,'manager only')
 must(call('manager','rename',{id:target,name:'Packing'}).result.ok&&list()[2].name==='Packing','name')
 must(call('manager','revoke',{id:target}).result.ok&&list().length===4,'remove only one')
 must(call('staff','session',{},tokens[1]).result.expired,'revoked')
 must(call('staff','pair',pending,sixth).result.paired,'reuse slot')
 for(const t of [tokens[0],tokens[2],tokens[3],sixth])must(call('staff','session',{},t).result.ok,'other sessions')
 function rpc(role,method,arg){return call(role,'rpc',{method,arg})}
 const send=b=>rpc('staff','v2StaffApi',b).result
 const b={action:'stockIn',requestId:'test1',staffId:'fixture',itemCode:'TEST-DACRON',qty:4,supplierDoc:'TEST-REF'}
 must(!rpc('staff','v2OwnerApi',{action:'snapshot'}).accepted,'staff role blocked')
 must(send(b).ok&&send(b).duplicate,'receipt once')
 must(send({...b,requestId:'test2',action:'stockOut',qty:1,supplierDoc:''}).ok,'usage')
 must(send({action:'itemLookup',itemCode:b.itemCode}).stockAfter===3,'stock retrieval')
 must(send({...b,itemCode:'TEST-PILLOW',requestId:'test3',supplierDoc:''}).ok,'production')
 const so={action:'saveSO',requestId:'test4',customer:'Fixture',soNo:'SO-V3-030',status:'Confirmed',orderDate:'2026-12-01',items:[{itemCode:'TEST-PILLOW',qty:2,price:100000}]}
 const direct=(role,path,body)=>JSON.parse(doPost({postData:{contents:JSON.stringify({role,path,body})}}).text)
 for(const path of ['invite','revoke','sessions','pair','session'])must(!direct('manager',path,{}).accepted,'admin locked')
 must(!direct('staff','management',{method:'v2OwnerApi',arg:so}).accepted,'staff protected')
 must(!direct('manager','management',{method:'v2StaffApi',arg:b}).accepted,'no staff methods')
 const manage=b=>direct('manager','management',{method:'v2OwnerApi',arg:b}).result
 must(manage(so).ok&&manage(so).ok,'manager save and retry')
 must(manage({action:'soSnapshot'}).orders.length===1,'single order')
 must(v2Sheet_(ss,'SO Changes').rows[1][9]==='PUBLIC MANAGEMENT','public audit')
 const lookup=send({action:'dispatchLookup',soNo:so.soNo})
 must(lookup.ok&&!JSON.stringify(lookup).match(/price|100000|payment/i),'no prices')
 const sj={action:'dispatchBatchConfirm',requestId:'test5',staffId:'fixture',soNo:so.soNo,sjNo:'SJ-TEST',items:[{itemCode:'TEST-PILLOW',qty:2,soLineId:lookup.items[0].soLineId}]}
 must(send(sj).ok&&send(sj).duplicate,'dispatch retry')
 must(send({action:'itemLookup',itemCode:'TEST-PILLOW'}).stockAfter===2,'stock deduction once')
 must(v2Sheet_(ss,'Invoices').rows.length===2,'single invoice')
`+fixture.slice(fixture.lastIndexOf('  `;'))
fixture=fixture.replace(" must(manage(so)",()=>fs.readFileSync("receiving.fixture.js","utf8")+" must(manage(so)")
const setup=fs.readdirSync(root).filter(n=>n.endsWith('.gs')).flatMap(n=>read(n).match(/function setupPadovaV2Staging.*|function v2Init(?:ializeStaging|PaymentTabs|FinanceTabs|InvoiceTabs|SupplierTabs)_[\s\S]*?\n\}/g)||[]).join('\n')
const ctx=vm.createContext({console,hmac:(d,k)=>createHmac('sha256',k).update(d).digest()})
vm.runInContext(fixture,ctx)
ctx.runPadovaFourWorkbookPilot(fs.readFileSync('production-Code.gs','utf8')+'\n'+setup)
console.log('GitHub V3 gateway: role, receipt, usage, production, SO, retrieval, dispatch, automatic invoice and retries passed.')

