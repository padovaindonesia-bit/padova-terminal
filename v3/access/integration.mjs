// Exercise the exact signed gateway using only simulated Google services.
import fs from 'node:fs'
import vm from 'node:vm'
import {createHmac} from 'node:crypto'
const root='../field-checks/',read=n=>fs.readFileSync(root+n,'utf8')
let fixture=read('four-workbook-pilot.fixture.js')
fixture=fixture.slice(0,fixture.indexOf('    // The default pilot'))+fixture.slice(fixture.indexOf('    const ss=v2Open_();'),fixture.indexOf('    // Shadow Sales Orders startup'))+`
 Session.getEffectiveUser=Session.getActiveUser;Session.getActiveUser=()=>({getEmail:()=>''})
 Utilities.computeHmacSha256Signature=hmac;Utilities.Charset={UTF_8:'utf8'}
 let ix=0
 function rpc(role,method,arg){
  const secret=role==='manager'?'a'.repeat(64):'b'.repeat(64)
  PropertiesService.getScriptProperties().setProperty('FT_SITE_'+role.toUpperCase(),secret)
  const data=JSON.stringify({role,method,arg,nonce:String(++ix).padStart(64,'0'),at:Date.now()})
  return JSON.parse(doPost({postData:{contents:JSON.stringify({data,mac:hmac(data,secret).toString('hex')})}}).text)
 }
 const send=b=>rpc('staff','v2StaffApi',b).result
 const b={action:'stockIn',requestId:'test1',staffId:'fixture',itemCode:'TEST-DACRON',qty:4,supplierDoc:'TEST-REF'}
 must(!rpc('staff','v2OwnerApi',{action:'snapshot'}).accepted,'staff role blocked')
 must(send(b).ok&&send(b).duplicate,'receipt once')
 must(send({...b,requestId:'test2',action:'stockOut',qty:1,supplierDoc:''}).ok,'usage')
 must(send({action:'itemLookup',itemCode:b.itemCode}).stockAfter===3,'stock retrieval')
 must(send({...b,itemCode:'TEST-PILLOW',requestId:'test3',supplierDoc:''}).ok,'production')
 const so={action:'saveSO',requestId:'test4',customer:'Fixture',soNo:'SO-V3-030',status:'Confirmed',orderDate:'2026-12-01',items:[{itemCode:'TEST-PILLOW',qty:2,price:100000}]}
 const manage=b=>rpc('manager','v2OwnerApi',b).result
 must(manage(so).ok&&manage(so).ok,'manager save and retry')
 must(manage({action:'soSnapshot'}).orders.length===1,'single order')
 const lookup=send({action:'dispatchLookup',soNo:so.soNo})
 must(lookup.ok&&!JSON.stringify(lookup).match(/price|100000|payment/i),'no prices')
 const sj={action:'dispatchBatchConfirm',requestId:'test5',staffId:'fixture',soNo:so.soNo,sjNo:'SJ-TEST',items:[{itemCode:'TEST-PILLOW',qty:2,soLineId:lookup.items[0].soLineId}]}
 must(send(sj).ok&&send(sj).duplicate,'dispatch retry')
 must(send({action:'itemLookup',itemCode:'TEST-PILLOW'}).stockAfter===2,'stock deduction once')
 must(v2Sheet_(ss,'Invoices').rows.length===2,'single invoice')
`+fixture.slice(fixture.lastIndexOf('  `;'))
const setup=fs.readdirSync(root).filter(n=>n.endsWith('.gs')).flatMap(n=>read(n).match(/function setupPadovaV2Staging.*|function v2Init(?:ializeStaging|PaymentTabs|FinanceTabs|InvoiceTabs|SupplierTabs)_[\s\S]*?\n\}/g)||[]).join('\n')
const ctx=vm.createContext({hmac:(d,k)=>createHmac('sha256',k).update(d).digest()})
vm.runInContext(fixture,ctx)
ctx.runPadovaFourWorkbookPilot(fs.readFileSync('website-Code.gs','utf8')+'\n'+setup)
console.log('Signed V3 gateway: role, receipt, usage, production, SO, retrieval, dispatch, automatic invoice and retries passed.')
