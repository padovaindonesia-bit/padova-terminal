/**
 * Run locally from the repository:
 *
 *   node v2-prototype/apps-script/four-workbook-pilot.test.mjs
 *
 * This uses NO Google account, no browser, no network and no real Sheets.
 * It loads the same five Apps Script modules that will be deployed to a
 * separate owner-only Apps Script test project. The fixture simulates four
 * independent workbooks with irreversible write failures injected at the
 * cross-workbook boundaries, then tests safe same-request retries.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const moduleNames = [
  'PADOVA_V2_Inventory_Staging.gs',
  'PADOVA_V2_Payments_Staging.gs',
  'PADOVA_V2_Invoices_Staging.gs',
  'PADOVA_V2_Finance_Staging.gs',
  'PADOVA_V2_Supplier_AP_Staging.gs',
  'PADOVA_V2_Pilot_Audit_Staging.gs'
];
const source = moduleNames
  .map(name => fs.readFileSync(new URL('./' + name, import.meta.url), 'utf8'))
  .join('\n;\n');
const fixture = fs.readFileSync(
  new URL('./four-workbook-pilot.fixture.js', import.meta.url), 'utf8');
// Execute each failure in a fresh in-memory company. No external RPC.
function run(test,arg){
  const body=test.toString().slice(test.toString().indexOf('{')+1,-1);
  const code=fixture.slice(0,fixture.indexOf('    const dispatchReq='))+
    fixture.slice(fixture.indexOf('    let ap='),fixture.indexOf('    const supplierPayment='))+
    'const arg='+JSON.stringify(arg)+';'+helpers.toString().split('/*body*/')[1]+body+
    fixture.slice(fixture.lastIndexOf('  `;'));
  const ctx=vm.createContext({});
  vm.runInContext(code,ctx);
  ctx.runPadovaFourWorkbookPilot(source);
}
function helpers(){/*body*/
 const rows=n=>v2Sheet_(ss,n).rows.slice(1);
 const call=b=>{const r=v2OwnerApi(b);must(r.ok,b.action+' '+r.message);return r};
 const base={action:'saveSO',requestId:'new-order',customer:'FAKE CUSTOMER',soNo:'SO-V2-030',status:'Confirmed',orderDate:'2026-12-01',items:[{itemCode:'BP1W',qty:10,price:100000}],shipping:0,other:0};
 inventory.appendRow(['BP1W','Fixture','Finished Goods','pcs',12,'YES','']);
 const fail=(tabs,n,b)=>{
   let count=0;
   for(const name of tabs){
     const sh=v2Sheet_(ss,name),get=sh.getRange;
     const wrap=(obj,k)=>{const fn=obj[k];obj[k]=function(...args){
       const result=fn.apply(this,args);
       if(++count===n)throw Error('fixture interruption '+name);
       return result;
     }};
     wrap(sh,'appendRow');
     sh.getRange=function(...args){const r=get.apply(this,args);wrap(r,'setValues');wrap(r,'setValue');return r};
   }
   const error=v2OwnerApi(b);
   must(!error.ok&&count===n,JSON.stringify([b.action,n,error.message]));
   must(v2Pending_()&&!v2OwnerApi({...b,requestId:'competing'}).ok,'pending protects overlapping save');
   must(!v2OwnerApi({...b,notes:'changed'}).ok,'changed payload rejected');
   call(b);must(!v2Pending_()&&call(b).duplicate,'completed, retry idempotent');
 };
 /*body*/}
function orders(){
 const [edit,n]=arg;
 let b={...base,items:[{...base.items[0],notes:'size A'},{...base.items[0],notes:'size B'}]};
 if(edit){
   const r=call(b);
   const line=rows('SO Lines').find(l=>l[1]===r.soId);
   b={...b,requestId:'edit-order',soId:r.soId,expectedRevision:r.revision,items:[{...b.items[0],lineId:line[0],qty:7}]};
 }
 fail(['SO Lines','Sales Orders','SO Changes'],n,b);
 const h=rows('Sales Orders').filter(r=>r[1]===b.soNo);
 must(h.length===1&&rows('SO Lines').filter(r=>r[1]===h[0][0]&&r[8]!=='REMOVED').length===(edit?1:2),'no duplicates');
 must(rows('SO Changes').filter(r=>r[1]===b.requestId).length===1,'one audit');
}
function payments(){
 const [supplier,n]=arg;
 const paymentId=supplier?call(supReq).paymentId:rows('Payments')[0][0];
 const event=supplier?'Supplier Payment Events':'Payment Changes';
 const b={action:supplier?'voidSupplierPayment':'voidPayment',paymentId,reason:'fixture',requestId:'cancel-test'};
 fail(['Cash Book',supplier?'Supplier Payments':'Payments',event],n,b);
 for(const t of ['Cash Book',event])must(rows(t).filter(r=>r[1]===b.requestId).length===1,'one reversal '+t);
}
function dispatch(){
 call(base);
 const stock=()=>v2Stock_(ss,v2FindItem_(ss,'BP1W'));
 const b={action:'dispatchBatchConfirm',requestId:'dispatch-test',staffId:'OWNER',soNo:base.soNo,sjNo:'INV 260087',items:[{itemCode:'BP1W',qty:10}]};
 call(b);must(stock()===2,'stock deduction');
 const current=()=>call({action:'dispatchSnapshot'}).dispatches.find(d=>d.soNo===base.soNo);
 const edit=(qty,id)=>({action:'editDispatch',dispatchId:current().id,revision:current().revision,requestId:id,reason:'fixture',qty,sjNo:'INV FIX',notes:'note',dispatchDate:'2026-12-01'});
 const moves=rows('Stock Movements').length;
 call(edit(10,'ref-only'));must(stock()===2&&current().sjNo==='INV FIX'&&rows('Stock Movements').length===moves,'reference');
 fail(['Stock Movements','SO Changes'],arg,edit(8,'reduce'));must(stock()===4&&current().net===8,'return 2');
 call(edit(9,'increase'));must(stock()===3,'ship 1');
 call({...edit(0,'full-cancel'),action:'cancelDispatch'});must(stock()===12&&v2AllDispatchStats_(ss).dispatches[0].net===0,'full return');
 must(rows('Invoices').length===1&&rows('Cash Book').length===1,'invoice and payment preserved');
}
function close(){
 const b={...base,soId:so.soId,expectedRevision:so.revision,soNo:customerReq.allocations[0].soNo,items:[{itemCode:'TEST-PILLOW',qty:1,price:60000}]};
 for(const status of ['Cancelled','Confirmed'])must(!v2OwnerApi({...b,status}).ok,'deposit guard');
 Utilities.formatDate=()=> '2027-01-02';
 const health=call({action:'pilotAuditSnapshot'});
 must(health.readyForMonthClose,JSON.stringify(health).slice(-850));
 call({action:'closeThrough',through:'2026-12',reason:'fixture',confirm:'2026-12'});
 must(!v2OwnerApi(base).ok,'backdate rejected');
 call({action:'voidPayment',paymentId:rows('Payments')[0][0],reason:'fixture',requestId:'jan-cancel'});
 must(v2FinanceSnapshot_(ss,'2026-12').periodIn===70000&&v2FinanceSnapshot_(ss,'2027-01').adjustmentNet===-70000,'December unchanged, January adjustment');
}
for(const edit of [false,true])for(let n=1;n<=4;n++)run(orders,[edit,n]);
for(const supplier of [false,true])for(let n=1;n<=4;n++)run(payments,[supplier,n]);
for(const n of [1,2])run(dispatch,n);
run(close,0);
console.log('PASS order, void and dispatch interrupted writes + period close and deposit guards');
function receipt(){
 const req={...customerReq,requestId:'new-dp'};
 fail(['Payments','Payment Allocations','Cash Book','Payment Changes'],arg,req);
 for(const t of ['Payments','Payment Allocations','Cash Book','Payment Changes'])must(rows(t).length===2,'one extra '+t);
}
function legacy(){
 const created=call(base);
 v2Sheet_(ss,'SO Changes').rows.pop();v2Sheet_(ss,'SO Lines').rows.pop();
 must(v2OwnerApi({action:'pilotAuditSnapshot'}).issues.some(i=>i.code==='EMPTY_ORDER'),'legacy empty detected');
 must(!v2OwnerApi({...base,shipping:100}).ok,'legacy payload locked');
 must(call(base).soId===created.soId&&call(base).duplicate,'legacy empty ID restored once');
 const customer=rows('Payments')[0][0],supplier=call(supReq).paymentId;
 for(const [id,isSupplier] of [[customer,false],[supplier,true]]){
   const b={action:isSupplier?'voidSupplierPayment':'voidPayment',paymentId:id,requestId:'legacy-'+id,reason:'fixture'};
   call(b);
   const s=v2Sheet_(ss,isSupplier?'Supplier Payments':'Payments').rows[1];
   s[16]=s[17]='';v2Sheet_(ss,isSupplier?'Supplier Payment Events':'Payment Changes').rows.pop();
   must(v2OwnerApi({action:'pilotAuditSnapshot'}).issues.some(i=>i.code==='VOID_INCOMPLETE'),'partial void detected');
   must(call(b).duplicate&&s[16]===b.requestId,'version 14 recovered');
 }
 must(rows('Cash Book').length===4,'no duplicate reversal');
}
function overlap(){
 let held=false,blocked=false;
 LockService.getScriptLock=()=>({waitLock(){if(held)throw Error('contended');held=true},releaseLock(){held=false}});
 const sh=v2Sheet_(ss,'SO Lines'),append=sh.appendRow;
 sh.appendRow=function(r){blocked=!v2OwnerApi(base).ok&&!v2OwnerApi({action:'soSnapshot'}).ok;return append.call(this,r)};
 call(base);must(blocked&&call(base).duplicate&&!held,'overlapping request invisible and retryable');
}
for(let i=1;i<=4;i++)run(receipt,i);
run(legacy,0);run(overlap,0);
console.log('PASS 22 interruptions total, version 14 recovery and overlapping requests');
function multi(){
 inventory.appendRow(['GP1W','Fixture bolster','Finished Goods','pcs',12,'YES','']);
 const items=base.items.concat([{...base.items[0],itemCode:'GP1W'}]);
 const created=call({...base,items});
 const req={action:'dispatchBatchConfirm',requestId:'two',staffId:'OWNER',soNo:base.soNo,sjNo:'INV 260087',items:items.map(({itemCode,qty})=>({itemCode,qty}))};
 call(req);
 const snapshot=()=>call({action:'dispatchSnapshot'}).dispatches;
 const stock=k=>v2Stock_(ss,v2FindItem_(ss,k));
 const dispatch=snapshot().find(i=>i.itemCode==='BP1W');
 const edit={action:'editDispatch',dispatchId:dispatch.id,revision:dispatch.revision,requestId:'ref-date',qty:10,sjNo:'DOC CORRECTED',dispatchDate:'2026-11-30',reason:'Fixture',notes:'test',evidenceUrl:'https://drive.google.com/fixture'};
 call(edit);
 must(snapshot().every(d=>d.sjNo===edit.sjNo&&d.date===edit.dispatchDate),'paper and date propagated');
 must(stock('BP1W')===2&&stock('GP1W')===2,'no stock for admin change');
 const inv=call({action:'invoiceSnapshot'}).invoices[0];
 must(inv.originalDeliveryReferences.includes('INV 260087')&&inv.deliveryReferences.includes(edit.sjNo),'references');
 must(!v2OwnerApi({...edit,requestId:'stale'}).ok,'stale blocked');
 call({...edit,requestId:'reduce',qty:8,revision:snapshot()[0].revision});
 must(stock('BP1W')===4&&stock('GP1W')===2,'single delta');
 must(call(req).duplicate&&stock('BP1W')===4,'original retry');
 fail(['Stock Movements','SO Changes'],arg,{action:'cancelDispatch',dispatchId:dispatch.id,reason:'Fixture',requestId:'cancel-group',revision:snapshot()[0].revision});
 must(stock('BP1W')===12&&stock('GP1W')===12&&rows('Invoices').length===1&&rows('Cash Book').length===1,'cancel all');
}
function cross(){
 const period='2026-12';
 const supplied=call(supReq);
 const exp=call({action:'recordExpense',requestId:'expense-1',expenseDate:'2026-12-01',payee:'TEST PAYEE',description:'Electricity',amount:15000,accountId:'DEMO-CASH',splits:[{category:'UTILITIES',amount:15000}],period});
 call({action:'transferAccounts',requestId:'transfer-funds',period,transferDate:'2026-12-08',fromAccount:'DEMO-CASH',toAccount:'DEMO-BANK-A',amount:50});
 const dec=()=>v2FinanceSnapshot_(ss,period);
 const before=dec();
 Utilities.formatDate=(_,z,f)=>f==='yyyy-MM'?'2027-01':'2027-01-03';
 call({action:'closeThrough',through:period,reason:'fixture',confirm:period});
 for(const b of [{action:'voidSupplierPayment',paymentId:supplied.paymentId},{action:'voidTransfer',transferId:rows('Transfers')[0][0]},{action:'voidExpense',expenseId:exp.expenseId}]){
  const request={...b,requestId:b.action+'-retry',period:'2027-01',reason:'Fixture'};
  call(request);call(request);
 }
 must(dec().netMovement===before.netMovement&&dec().totalExpenses===before.totalExpenses,'close totals');
 must(v2FinanceSnapshot_(ss,'2027-01').adjustmentNet===115000,'January without transfers');
 const d=v2OwnerApi({action:'pilotAuditSnapshot'});must(!d.byLevel.ERROR,JSON.stringify(d.issues));
 v2Sheet_(ss,'Cash Book').rows[1][5]+=1;
 must(v2OwnerApi({action:'pilotAuditSnapshot'}).issues.some(i=>i.code==='CLOSED_PERIOD_CHANGED'),'detect tampering');
}
for(let i=1;i<=3;i++)run(multi,i);
run(cross,0);
console.log('PASS SJ, close, adjustments and change detection');
