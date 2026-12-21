import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const STAGING_ID='1nVvEU51gktNpt8T4XDaokqw33O-yVgbyEWx4D62OBuI';
const props=new Map();
class Sheet {
 constructor(rows){this.rows=rows;}
 getLastRow(){return this.rows.length;}
 appendRow(row){this.rows.push([...row]);}
 getRange(r,c,rows=1,cols=1){return {
   getValues:()=>Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>this.rows[r-1+i]?.[c-1+j]??'')),
   getDisplayValues:()=>Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>String(this.rows[r-1+i]?.[c-1+j]??''))),
   setValue:v=>{this.rows[r-1]??=[];this.rows[r-1][c-1]=v;},
   setValues:values=>{for(let i=0;i<values.length;i++){this.rows[r-1+i]??=[];for(let j=0;j<values[i].length;j++)this.rows[r-1+i][c-1+j]=values[i][j];}}
 };}
}
const sheets={
 'Item Master':new Sheet([['Item Code','Name','Type','Unit','Opening','Active'],['HCSSP01','Dacron','Raw Material','ball',8,'YES'],['TEST-PILLOW','Bantal Classic — DEMO','Finished Goods','pcs',4,'YES']]),
 'Goods Receipts':new Sheet([['Receipt ID']]),
 'Receipt Reversals':new Sheet([['Reversal ID']]),
 'Stock Movements':new Sheet([['Movement ID']]),
 'Purchase Receipt Links':new Sheet([['Link ID']]),
 'Sales Orders':new Sheet([['SO ID','SO No','Status','Customer','Order Date','Notes'],
  ['SO-TEST-001','SO-V2-001','CONFIRMED','Fictional Customer A','2026-11-25','TEST'],
  ['SO-TEST-002','SO-V2-002','CONFIRMED','Fictional Customer B','2026-11-25','TEST'],
  ['SO-TEST-003','SO-V2-003','PENDING','Fictional Customer C','2026-11-25','TEST']]),
 'SO Lines':new Sheet([['SO Line ID','SO ID','Item Code','Ordered Qty','Unit','Notes'],
  ['SOL-TEST-001','SO-TEST-001','TEST-PILLOW',7,'pcs',''],
  ['SOL-TEST-002','SO-TEST-002','TEST-PILLOW',4,'pcs',''],
  ['SOL-TEST-003','SO-TEST-003','TEST-PILLOW',1,'pcs','']]),
 'SO Changes':new Sheet([['Change ID','Client Request ID','Changed At','SO ID','SO No','Revision','Action','Before JSON','After JSON','Changed By']]),
 'Dispatches':new Sheet([['Dispatch ID']])
};
const workbook={getId:()=>STAGING_ID,getSheetByName:n=>sheets[n],insertSheet:n=>(sheets[n]=new Sheet([]))};
const allowed=["1aT3odEHq1JDRCnyRlKRdD1Ely8XNm9OCT4v2jRyXLbQ", "1PN5xu-6Km6n52WBHMqSf_pkZcYw9fTnynNItHOunmxw", "1cHlIsBerI65yNYIDV_S4GflMB8TNwBLq1SDsFWb34PY", "1DhAYfNzXDqyuooarunFK7DZP9jNlDYQy6FLWKW7Q5rw"];
const context={
  ScriptApp:{getService:()=>({getUrl:()=> 'https://script.google.com/macros/s/SHADOW_TEST/exec'})},
  SpreadsheetApp:{openById:id=>{assert.ok(allowed.includes(id));return {...workbook,getId:()=>id};},flush(){}},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  Utilities:{getUuid:()=>crypto.randomUUID(),computeDigest:(_,v)=>[...crypto.createHash('sha256').update(v).digest()].map(b=>b>127?b-256:b),DigestAlgorithm:{SHA_256:'sha256'},formatDate:()=> '2026-11-25',base64Encode:bytes=>Buffer.from(bytes).toString('base64')},
  PropertiesService:{getScriptProperties:()=>({getProperty:key=>props.get(key),setProperty:(key,value)=>props.set(key,value),deleteProperty:key=>props.delete(key)})},
  Session:{getActiveUser:()=>({getEmail:()=> 'padovaindonesia@gmail.com'})},
  HtmlService:{createHtmlOutputFromFile:name=>({name,setTitle(){return this}}),createTemplateFromFile:name=>({name,ownerMode:false,evaluate(){return {name,ownerMode:this.ownerMode,setTitle(){return this}}}}),createHtmlOutput:html=>({getAs(){return {setName(name){this.name=name;return this},getName(){return this.name},getBytes(){return [...Buffer.from(html)]}}}})},
  ContentService:{createTextOutput:s=>({setMimeType(){return {text:s}}}),MimeType:{JSON:'JSON'}},
  console,Logger:{log(){}},Date,JSON,Number,String,Object,Array,Error,Math
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL('./PADOVA_V2_Inventory_Staging.gs',import.meta.url),'utf8'),context);
vm.runInContext(fs.readFileSync(new URL('./PADOVA_V2_Payments_Staging.gs',import.meta.url),'utf8'),context);
vm.runInContext(fs.readFileSync(new URL('./PADOVA_V2_Invoices_Staging.gs',import.meta.url),'utf8'),context);
vm.runInContext(fs.readFileSync(new URL('./PADOVA_V2_Finance_Staging.gs',import.meta.url),'utf8'),context);
vm.runInContext(fs.readFileSync(new URL('./PADOVA_V2_Supplier_AP_Staging.gs',import.meta.url),'utf8'),context);
assert.equal(context.doGet({parameter:{ui:'staff'}}).name,'PADOVA_V2_Staff_Staging');
assert.equal(context.doGet({parameter:{ui:'owner'}}).name,'PADOVA_V2_Owner_Staging');
assert.equal(context.doGet({parameter:{ui:'dispatch'}}).name,'PADOVA_V2_Dispatch_Staging');
assert.equal(context.doGet({parameter:{ui:'dispatch-owner'}}).name,'PADOVA_V2_Dispatch_Staging');
assert.equal(context.doGet({parameter:{ui:'dispatch'}}).ownerMode,false);
assert.equal(context.doGet({parameter:{ui:'dispatch-owner'}}).ownerMode,true);
assert.equal(context.doGet({parameter:{ui:'sales-orders'}}).name,'PADOVA_V2_Sales_Orders_Staging');
assert.equal(context.doGet({parameter:{ui:'payments'}}).name,'PADOVA_V2_Receive_Payment_Staging');
assert.equal(context.doGet({parameter:{ui:'invoices'}}).name,'PADOVA_V2_Invoice_Owner_Staging');
assert.equal(context.doGet({parameter:{ui:'finance'}}).name,'PADOVA_V2_Finance_Owner_Staging');
assert.equal(context.doGet({parameter:{ui:'supplier-payments'}}).name,'PADOVA_V2_Supplier_AP_Owner_Staging');
assert.equal(context.setupPadovaV2Staging(),'Staging tables ready');
const token=crypto.randomBytes(32).toString('hex');
context.v2ManageStaffDevice({action:'activate',fingerprint:crypto.createHash('sha256').update(token).digest('hex').slice(0,32)});
assert.equal(context.v2StaffApi({action:'itemLookup',itemCode:'HCSSP01',deviceToken:'incorrect'}).ok,false);
assert.equal(context.v2StaffApi({action:'itemLookup',itemCode:'HCSSP01',deviceToken:token}).stockAfter,8);
assert.equal(context.v2StaffApi({action:'stockIn',itemCode:'HCSSP01',qty:1,staffId:'STAFF',requestId:'=formula',deviceToken:token}).ok,false);
const received=context.v2Receive_({itemCode:'HCSSP01',qty:20,staffId:'TEST STAFF',supplierDoc:'1111',requestId:'req-in'});
assert.equal(received.stockAfter,28);
assert.equal(context.v2Receive_({itemCode:'HCSSP01',qty:20,staffId:'TEST STAFF',supplierDoc:'1111',requestId:'req-in'}).duplicate,true);
assert.equal(sheets['Goods Receipts'].rows.length,2);
assert.equal(sheets['Stock Movements'].rows.length,2);
const corrected=context.v2StockOut_({itemCode:'HCSSP01',qty:20,staffId:'TEST STAFF',supplierDoc:'1111',requestId:'req-out'});
assert.equal(corrected.stockAfter,8);
assert.equal(sheets['Receipt Reversals'].rows.length,2);
assert.equal(sheets['Stock Movements'].rows.length,3);
// Simulate interruption after stock movement was saved but before reversal log.
const recoveredRow=sheets['Receipt Reversals'].rows.pop();
assert.ok(recoveredRow);
const recovered=context.v2StockOut_({itemCode:'HCSSP01',qty:20,staffId:'TEST STAFF',supplierDoc:'1111',requestId:'req-out'});
assert.equal(recovered.duplicate,true);
assert.equal(sheets['Receipt Reversals'].rows.length,2);
assert.equal(sheets['Stock Movements'].rows.length,3);
assert.equal(context.v2StockOut_({itemCode:'HCSSP01',qty:20,staffId:'TEST STAFF',supplierDoc:'1111',requestId:'req-out'}).duplicate,true);
assert.equal(sheets['Receipt Reversals'].rows.length,2);
assert.equal(sheets['Stock Movements'].rows.length,3);
assert.throws(()=>context.v2StockOut_({itemCode:'HCSSP01',qty:1,staffId:'TEST STAFF',supplierDoc:'1111',requestId:'req-out-2'}),/No sufficient unmatched/);
assert.throws(()=>context.v2Receive_({itemCode:'HCSSP01',qty:30,staffId:'TEST STAFF',supplierDoc:'1111',requestId:'req-in'}),/already used/);
assert.throws(()=>context.v2Receive_({itemCode:'HCSSP01',qty:20,staffId:'TEST STAFF',supplierDoc:'DIFFERENT',requestId:'req-in'}),/different supplier reference/);
const staffResult=context.v2StaffApi({deviceToken:token,action:'stockIn',itemCode:'HCSSP01',qty:2,staffId:'STAFF',supplierDoc:'=FORMULA',requestId:'api-in'});
assert.equal(staffResult.ok,true);
assert.equal(staffResult.stockAfter,10);
assert.equal(sheets['Goods Receipts'].rows.at(-1)[6],"'=FORMULA");
assert.equal(context.v2StaffApi({deviceToken:token,action:'stockIn',itemCode:'HCSSP01',qty:2,staffId:'STAFF',supplierDoc:'=FORMULA',requestId:'api-in'}).duplicate,true);
assert.equal(context.v2StaffApi({deviceToken:token,action:'stockOut',itemCode:'HCSSP01',qty:2,staffId:'STAFF',supplierDoc:'=FORMULA',requestId:'api-out'}).stockAfter,8);
assert.equal(context.v2StaffApi({deviceToken:token,action:'stockOut',itemCode:'HCSSP01',qty:2,staffId:'STAFF',requestId:'material-out'}).stockAfter,6);
assert.match(context.v2StaffApi({deviceToken:token,action:'stockOut',itemCode:'HCSSP01',qty:1,staffId:'STAFF',requestId:'material-out'}).message,/different stock transaction/);
// MASUK without supplier reference is a capped correction of material taken
// today, never a receipt that would be available for purchase matching.
const receiptsBeforeMaterialFix=sheets['Goods Receipts'].rows.length;
const materialFix=context.v2StaffApi({deviceToken:token,action:'stockIn',itemCode:'HCSSP01',qty:1,staffId:'STAFF',requestId:'material-usage-fix'});
assert.equal(materialFix.ok,true);
assert.equal(materialFix.stockAfter,7);
assert.equal(materialFix.movementType,'MATERIAL_ISSUE_CORRECTION_IN');
assert.equal(sheets['Goods Receipts'].rows.length,receiptsBeforeMaterialFix);
assert.equal(context.v2StaffApi({deviceToken:token,action:'itemLookup',itemCode:'HCSSP01',deviceToken:token}).todayQty,1);
assert.equal(context.v2StaffApi({deviceToken:token,action:'stockIn',itemCode:'HCSSP01',qty:1,staffId:'STAFF',requestId:'material-usage-fix'}).duplicate,true);
assert.match(context.v2StaffApi({deviceToken:token,action:'stockIn',itemCode:'HCSSP01',qty:2,staffId:'STAFF',requestId:'over-material-fix'}).message,/correction exceeds usage recorded today/);

// Owner purchase matching: one source of stock, multiple administrative edits.
const physical=context.v2StaffApi({action:'stockIn',itemCode:'HCSSP01',qty:20,staffId:'STAFF',supplierDoc:'SUP-888',requestId:'test-purchase-in',deviceToken:token});
assert.equal(physical.ok,true);
const stockBeforePurchase=physical.stockAfter;
const receiptId=physical.receiptId;
const snapshot=context.v2OwnerApi({action:'snapshot'});
assert.equal(snapshot.ok,true);
assert.equal(snapshot.receipts.find(r=>r.id===receiptId).availableQty,20);
const purchaseInput={action:'savePurchase',requestId:'owner-new-1',supplier:'SUP',invoice:'WRONG',itemCode:'HCSSP01',stockQty:20,
  supplierQty:300,supplierUnit:'kg',unitCost:22000,invoiceDate:'2026-11-25',manualOverride:false,receiptIds:[]};
const pending=context.v2OwnerApi(purchaseInput);
assert.equal(pending.ok,true);
assert.equal(pending.purchases.find(p=>p.id===pending.purchaseId).status,'PENDING MATCHING');
assert.equal(pending.purchases.find(p=>p.id===pending.purchaseId).invoiceAmount,6600000);
assert.equal(context.v2StaffApi({action:'itemLookup',deviceToken:token,itemCode:'HCSSP01'}).stockAfter,stockBeforePurchase);
const correctedInvoice=context.v2OwnerApi({...purchaseInput,requestId:'owner-edit-1',purchaseId:pending.purchaseId,invoice:'SUP-888'});
assert.equal(correctedInvoice.ok,true);
assert.equal(correctedInvoice.purchases.find(p=>p.id===pending.purchaseId).status,'MATCHED');
assert.equal(correctedInvoice.purchases.find(p=>p.id===pending.purchaseId).matchedQty,20);
assert.equal(correctedInvoice.receipts.find(r=>r.id===receiptId).availableQty,0);
assert.equal(sheets['Purchase Receipt Links'].rows.length,2);
assert.equal(context.v2StaffApi({action:'itemLookup',deviceToken:token,itemCode:'HCSSP01'}).stockAfter,stockBeforePurchase);
const part=context.v2OwnerApi({...purchaseInput,requestId:'owner-edit-2',purchaseId:pending.purchaseId,invoice:'SUP-888',stockQty:15});
assert.equal(part.ok,true);
assert.equal(part.purchases.find(p=>p.id===pending.purchaseId).status,'PARTIALLY MATCHED');
assert.equal(part.receipts.find(r=>r.id===receiptId).availableQty,5);
assert.equal(context.v2StaffApi({action:'itemLookup',deviceToken:token,itemCode:'HCSSP01'}).stockAfter,stockBeforePurchase);
const manual=context.v2OwnerApi({...purchaseInput,requestId:'owner-edit-3',purchaseId:pending.purchaseId,invoice:'MANUALLY-CORRECTED',stockQty:20,manualOverride:true,receiptIds:[receiptId]});
assert.equal(manual.ok,true);
assert.equal(manual.purchases.find(p=>p.id===pending.purchaseId).status,'MATCHED');
assert.equal(manual.purchases.find(p=>p.id===pending.purchaseId).mode,'MANUAL');
assert.equal(manual.receipts.find(r=>r.id===receiptId).allocatedQty,20);
assert.equal(context.v2OwnerApi({...purchaseInput,requestId:'owner-edit-3',purchaseId:pending.purchaseId,invoice:'MANUALLY-CORRECTED',stockQty:20,manualOverride:true,receiptIds:[receiptId]}).duplicate,true);
assert.equal(sheets['Purchase Receipt Links'].rows.length,4); // one link for each revisioned match
assert.equal(context.v2OwnerApi({...purchaseInput,requestId:'owner-edit-3',purchaseId:pending.purchaseId,invoice:'DIFFERENT',stockQty:20,manualOverride:true,receiptIds:[receiptId]}).ok,false);
assert.equal(context.v2OwnerApi({...purchaseInput,requestId:'owner-new-2',invoice:'MANUALLY-CORRECTED',supplier:'SUP'}).ok,false);
assert.throws(()=>context.v2StockOut_({itemCode:'HCSSP01',qty:1,staffId:'STAFF',supplierDoc:'SUP-888',requestId:'bad-reverse'}),/No sufficient unmatched/);
const purchaseRow=sheets['Purchasing'].rows[1];
assert.equal(purchaseRow[5],300);assert.equal(purchaseRow[6],'kg');assert.equal(purchaseRow[7],20);assert.equal(purchaseRow[8],'ball');
assert.equal(sheets['Stock Movements'].rows.length,8); // purchasing made no movements
// Pre-V2 seed purchasing rows with Goods Receipt ID but no link ledger must
// remain allocated, and a staff correction cannot reverse matched goods.
const legacyReceipt=context.v2Receive_({itemCode:'HCSSP01',qty:3,staffId:'STAFF',supplierDoc:'LEGACY-INV',requestId:'legacy-receipt'});
sheets['Purchasing'].rows.push(['PUR-LEGACY','OLD SUPPLIER','LEGACY-INV','2026-11-25','HCSSP01',45,'kg',3,'ball',1000,45000,legacyReceipt.receiptId,'UNPAID','Legacy seeded row']);
const legacyState=context.v2OwnerApi({action:'snapshot'});
assert.equal(legacyState.purchases.find(p=>p.id==='PUR-LEGACY').status,'MATCHED');
assert.equal(legacyState.receipts.find(r=>r.id===legacyReceipt.receiptId).availableQty,0);
assert.throws(()=>context.v2StockOut_({itemCode:'HCSSP01',qty:1,staffId:'STAFF',supplierDoc:'LEGACY-INV',requestId:'legacy-bad-out'}),/No sufficient unmatched/);
const ownerEmail=context.Session.getActiveUser;
context.Session.getActiveUser=()=>({getEmail:()=> 'intruder@example.com'});
assert.equal(context.v2OwnerApi({action:'snapshot'}).ok,false);
assert.throws(()=>context.doGet({parameter:{ui:'owner'}}),/Only the Padova owner/);
context.Session.getActiveUser=ownerEmail;
// End-of-day production uses the same stock screen, but an independent event
// type. No supplier receipt/purchasing/BOM row is written for completed goods.
const finishedLookup=context.v2StaffApi({action:'itemLookup',itemCode:'TEST-PILLOW',deviceToken:token});
assert.equal(finishedLookup.itemType,'FINISHED_GOODS');
assert.equal(finishedLookup.stockAfter,4);
assert.equal(finishedLookup.todayQty,0);
assert.equal('unitCost' in finishedLookup,false,'Staff must not receive prices');
const receiptsBefore=sheets['Goods Receipts'].rows.length;
const finished=context.v2StaffApi({action:'stockIn',itemCode:'TEST-PILLOW',qty:6,staffId:'STAFF',requestId:'daily-finished-1',deviceToken:token});
assert.equal(finished.ok,true);
assert.equal(finished.stockAfter,10);
assert.equal(sheets['Stock Movements'].rows.at(-1)[4],'PRODUCTION_FINISHED');
assert.equal(sheets['Goods Receipts'].rows.length,receiptsBefore);
assert.equal(context.v2StaffApi({action:'stockIn',itemCode:'TEST-PILLOW',qty:6,staffId:'STAFF',requestId:'daily-finished-1',deviceToken:token}).duplicate,true);
assert.equal(context.v2StaffApi({action:'itemLookup',itemCode:'TEST-PILLOW',deviceToken:token}).todayQty,6);
assert.match(context.v2StaffApi({action:'stockIn',itemCode:'TEST-PILLOW',qty:1.5,staffId:'STAFF',requestId:'fraction',deviceToken:token}).message,/whole units/);
assert.match(context.v2StaffApi({action:'stockIn',itemCode:'TEST-PILLOW',qty:2,staffId:'STAFF',supplierDoc:'SUP-123',requestId:'bad-finished-doc',deviceToken:token}).message,/does not use a supplier/);
assert.match(context.v2StaffApi({action:'stockIn',itemCode:'HCSSP01',qty:2,staffId:'STAFF',requestId:'no-raw-doc',deviceToken:token}).message,/Supplier invoice or sales order/);
const correctedFinish=context.v2StaffApi({action:'stockOut',itemCode:'TEST-PILLOW',qty:2,staffId:'STAFF',requestId:'daily-finished-fix',deviceToken:token});
assert.equal(correctedFinish.ok,true);
assert.equal(correctedFinish.stockAfter,8);
assert.equal(sheets['Stock Movements'].rows.at(-1)[4],'PRODUCTION_CORRECTION_OUT');
assert.equal(context.v2StaffApi({action:'itemLookup',itemCode:'TEST-PILLOW',deviceToken:token}).todayQty,4);
assert.equal(context.v2StaffApi({action:'stockOut',itemCode:'TEST-PILLOW',qty:2,staffId:'STAFF',requestId:'daily-finished-fix',deviceToken:token}).duplicate,true);
assert.match(context.v2StaffApi({action:'stockOut',itemCode:'TEST-PILLOW',qty:5,staffId:'STAFF',requestId:'over-fix',deviceToken:token}).message,/exceeds finished goods recorded today/);
assert.equal(sheets['Goods Receipts'].rows.length,receiptsBefore);
// Confirmed SO reserves finished stock, but only a physical SJ dispatch posts
// DISPATCH_OUT. Staff get quantity-only data; owner can override another SO's
// reservation but still cannot overship or make physical stock negative.
const dispatchLookup=context.v2StaffApi({action:'dispatchLookup',soNo:'SO-V2-001',deviceToken:token});
assert.equal(dispatchLookup.ok,true);
assert.equal(dispatchLookup.so.status,'CONFIRMED');
assert.equal(dispatchLookup.items[0].onHand,8);
assert.equal(dispatchLookup.items[0].reserved,11);
assert.equal(dispatchLookup.items[0].available,-3);
assert.equal(dispatchLookup.items[0].dispatchable,4);
assert.equal('unitCost' in dispatchLookup.items[0],false);
assert.equal('total' in dispatchLookup,false);
const receiptCount=sheets['Goods Receipts'].rows.length;
const purchaseCount=sheets['Purchasing'].rows.length;
const departure={action:'dispatchConfirm',deviceToken:token,requestId:'dispatch-001',staffId:'STAF 1',soNo:'SO-V2-001',sjNo:'SJ-DEMO-001',itemCode:'TEST-PILLOW',qty:3};
const firstDispatch=context.v2StaffApi(departure);
assert.equal(firstDispatch.ok,true);
assert.equal(firstDispatch.stockAfter,5);
assert.equal(firstDispatch.soRemaining,4);
assert.equal(sheets['Stock Movements'].rows.at(-1)[4],'DISPATCH_OUT');
assert.equal(sheets['Dispatches'].rows.length,2);
assert.equal(context.v2StaffApi(departure).duplicate,true);
assert.equal(sheets['Dispatches'].rows.length,2);
assert.equal(context.v2StaffApi({action:'dispatchLookup',soNo:'SO-V2-001',deviceToken:token}).items[0].remaining,4);
assert.match(context.v2StaffApi({...departure,requestId:'dispatch-002',sjNo:'SJ-DEMO-002',qty:2}).message,/reserved for another SO/);
assert.match(context.v2StaffApi({...departure,requestId:'dispatch-003',sjNo:'SJ-DEMO-003',qty:1,overrideReservation:true}).message,/Only owner/);
assert.match(context.v2StaffApi({...departure,requestId:'dispatch-pending',soNo:'SO-V2-003',sjNo:'SJ-DEMO-PEND',qty:1}).message,/CONFIRMED/);
assert.match(context.v2StaffApi({...departure,requestId:'dispatch-over',sjNo:'SJ-DEMO-OVER',qty:8}).message,/exceeds undelivered/);
const secondDispatch=context.v2OwnerApi({...departure,requestId:'dispatch-owner-1',sjNo:'SJ-DEMO-002',qty:2,overrideReservation:true});
assert.equal(secondDispatch.ok,true);
assert.equal(secondDispatch.stockAfter,3);
assert.equal(context.v2OwnerApi({...departure,requestId:'dispatch-owner-1',sjNo:'SJ-DEMO-002',qty:2,overrideReservation:true}).duplicate,true);
assert.match(context.v2OwnerApi({...departure,requestId:'dispatch-duplicate-sj',sjNo:'SJ-DEMO-001',qty:1,overrideReservation:true}).message,/already recorded on the same Surat Jalan/);
const correction={action:'dispatchCorrect',requestId:'dispatch-correction-001',staffId:'OWNER',dispatchId:firstDispatch.dispatchId,qty:1,reason:'Wrong quantity'};
const fixed=context.v2OwnerApi(correction);
assert.equal(fixed.ok,true);
assert.equal(fixed.stockAfter,4);
assert.equal(fixed.dispatchRemaining,2);
assert.equal(sheets['Stock Movements'].rows.at(-1)[4],'DISPATCH_CORRECTION_IN');
assert.equal(context.v2OwnerApi(correction).duplicate,true);
assert.match(context.v2OwnerApi({...correction,requestId:'dispatch-correction-over',qty:3}).message,/exceeds the net dispatched/);
const ownerDispatchData=context.v2OwnerApi({action:'dispatchSnapshot'});
assert.equal(ownerDispatchData.ok,true);
assert.equal(ownerDispatchData.dispatches.find(d=>d.id===firstDispatch.dispatchId).net,2);
assert.equal(ownerDispatchData.availability.find(r=>r.itemCode==='TEST-PILLOW').onHand,4);
assert.equal(sheets['Goods Receipts'].rows.length,receiptCount);
assert.equal(sheets['Purchasing'].rows.length,purchaseCount);
// SO lifecycle: prices stay private; Pending creates no reservation or stock
// movement; Confirmed reserves; cancelled releases; issued numbers are fixed.
const stockCountBeforeSO=sheets['Stock Movements'].rows.length;
const soInput={action:'saveSO',requestId:'so-create-1',soNo:'SO-V2-004',customer:'DEMO CUSTOMER D',orderDate:'2026-11-25',status:'Pending',paymentTerms:'DP',shipping:20000,other:0,notes:'Testing',items:[{itemCode:'TEST-PILLOW',qty:2,price:100000,adjustment:-5000,adjustmentReason:'Fixture discount',notes:'Classic'}]};
const soCreate=context.v2OwnerApi(soInput);
assert.equal(soCreate.ok,true,soCreate.message);
assert.equal(soCreate.grandTotal,215000);
const created=soCreate.orders.find(o=>o.no==='SO-V2-004');
assert.equal(created.status,'PENDING');
assert.equal(created.paymentTerms,'DP');
assert.equal(created.items[0].lineTotal,195000);
assert.equal(context.v2OwnerApi(soInput).duplicate,true);
assert.equal(sheets['Sales Orders'].rows.length,5);
assert.equal(sheets['SO Changes'].rows.length,2);
assert.equal(sheets['Stock Movements'].rows.length,stockCountBeforeSO);
assert.equal(context.v2StaffApi({action:'dispatchLookup',soNo:'SO-V2-004',deviceToken:token}).items[0].reserved,7);
const soConfirm=context.v2OwnerApi({...soInput,requestId:'so-edit-1',soId:created.id,expectedRevision:1,status:'Confirmed',items:[{itemCode:'TEST-PILLOW',qty:3,price:120000,adjustment:10000,adjustmentReason:'Extra',notes:'Extra'}]});
assert.equal(soConfirm.ok,true,soConfirm.message);
assert.equal(soConfirm.orders.find(o=>o.id===created.id).grandTotal,390000);
assert.equal(context.v2StaffApi({action:'dispatchLookup',soNo:'SO-V2-004',deviceToken:token}).items[0].reserved,10);
assert.match(context.v2OwnerApi({...soInput,requestId:'so-stale',soId:created.id,expectedRevision:1}).message,/changed since opening/);
assert.match(context.v2OwnerApi({...soInput,requestId:'so-renumber',soId:created.id,expectedRevision:2,soNo:'SO-V2-005'}).message,/cannot change/);
const cancelled=context.v2OwnerApi({...soInput,requestId:'so-cancel',soId:created.id,expectedRevision:2,status:'Cancelled'});
assert.equal(cancelled.ok,true,cancelled.message);
assert.equal(context.v2StaffApi({action:'dispatchLookup',soNo:'SO-V2-004',deviceToken:token}).items[0].reserved,7);
assert.equal(sheets['Stock Movements'].rows.length,stockCountBeforeSO);
const activeConfirmed=context.v2OwnerApi({action:'dispatchSnapshot'}).availability.find(a=>a.itemCode==='TEST-PILLOW').reserved;
const otherLine=sheets['SO Lines'].rows.find(r=>r[1]==='SO-TEST-002');
otherLine[8]='REMOVED';
assert.equal(context.v2OwnerApi({action:'dispatchSnapshot'}).availability.find(a=>a.itemCode==='TEST-PILLOW').reserved,activeConfirmed-4);
otherLine[8]='ACTIVE';
assert.match(context.v2OwnerApi({...soInput,requestId:'so-cancel-dispatched',soId:'SO-TEST-001',soNo:'SO-V2-001',expectedRevision:0,status:'Cancelled'}).message,/Cannot cancel/);
assert.match(context.v2OwnerApi({...soInput,requestId:'so-reduce-dispatched',soId:'SO-TEST-001',soNo:'SO-V2-001',expectedRevision:0,status:'Confirmed',items:[{itemCode:'TEST-PILLOW',qty:2,price:10000,adjustment:0}]}).message,/already[ -]dispatched/);
assert.equal(sheets['Goods Receipts'].rows.length,receiptCount);
assert.equal(sheets['Purchasing'].rows.length,purchaseCount);
console.log('PASS: receipts, purchasing, production, dispatch, SO lifecycle, idempotency, reservations, and no double stock');

// Payments are actual receipts. Allocation updates are administrative only:
// they cannot create a second cash inflow, invoice, or physical stock movement.
sheets['Sales Orders'].rows.push(['SO-PAY-ID-1','SO-PAY-001','Confirmed','PAYMENT DEMO','2026-11-25','',0,0,'',1]);
sheets['Sales Orders'].rows.push(['SO-PAY-ID-2','SO-PAY-002','Confirmed','PAYMENT DEMO','2026-11-25','',0,0,'',1]);
sheets['SO Lines'].rows.push(['SOL-PAY-1','SO-PAY-ID-1','TEST-PILLOW',6,'pcs','',100000,0,'ACTIVE']);
sheets['SO Lines'].rows.push(['SOL-PAY-2','SO-PAY-ID-2','TEST-PILLOW',4,'pcs','',100000,0,'ACTIVE']);
const paymentStart=context.v2OwnerApi({action:'paymentSnapshot'});
assert.equal(paymentStart.ok,true);
assert.equal(paymentStart.accounts.length,3);
assert.equal(paymentStart.payments.length,0);
assert.equal(context.v2StaffApi({deviceToken:token,action:'paymentSnapshot'}).ok,false);
const cashBefore=sheets['Cash Book'].rows.length,movesBefore=sheets['Stock Movements'].rows.length;
const paymentInput={action:'receivePayment',requestId:'pay-001',customer:'PAYMENT DEMO',paymentDate:'2026-11-25',amount:300000,accountId:'DEMO-BANK-A',method:'BANK TRANSFER',reference:'TRF-TEST-001',paymentType:'DP',notes:'Demo deposit',allocations:[{soNo:'SO-PAY-001',amount:200000},{soNo:'SO-PAY-002',amount:100000}],override:false};
const paid=context.v2OwnerApi(paymentInput);
assert.equal(paid.ok,true,paid.message);
assert.equal(paid.receiptNo,'PB-V2-0001');
assert.equal(paid.payments[0].allocated,300000);
assert.equal(paid.payments[0].unallocated,0);
assert.equal(paid.orders.find(o=>o.no==='SO-PAY-001').due,400000);
assert.equal(sheets['Cash Book'].rows.length,cashBefore+1);
assert.equal(sheets['Payment Allocations'].rows.length,3);
assert.equal(context.v2OwnerApi(paymentInput).duplicate,true);
assert.equal(sheets['Cash Book'].rows.length,cashBefore+1);
assert.equal(sheets['Payment Allocations'].rows.length,3);
assert.equal(sheets['Stock Movements'].rows.length,movesBefore);
assert.match(context.v2OwnerApi({...paymentInput,requestId:'pay-mismatch',customer:'WRONG CUSTOMER'}).message,/Customer mismatch/);
const paymentUnallocated={action:'receivePayment',requestId:'pay-002',customer:'PAYMENT DEMO',paymentDate:'2026-11-25',amount:100000,accountId:'DEMO-CASH',method:'CASH',reference:'',paymentType:'PARTIAL',notes:'Unallocated cash',allocations:[]};
const receivedUnallocated=context.v2OwnerApi(paymentUnallocated);
assert.equal(receivedUnallocated.ok,true,receivedUnallocated.message);
assert.equal(receivedUnallocated.payments[0].unallocated,100000);
const cashAfterTwo=sheets['Cash Book'].rows.length;
const allocationRevision={action:'reallocatePayment',requestId:'pay-realloc-1',paymentId:receivedUnallocated.paymentId,expectedRevision:1,reason:'Assign deposit to SO',allocations:[{soNo:'SO-PAY-001',amount:100000}]};
const reallocated=context.v2OwnerApi(allocationRevision);
assert.equal(reallocated.ok,true,reallocated.message);
assert.equal(reallocated.payments.find(p=>p.id===receivedUnallocated.paymentId).revision,2);
assert.equal(reallocated.payments.find(p=>p.id===receivedUnallocated.paymentId).unallocated,0);
assert.equal(sheets['Cash Book'].rows.length,cashAfterTwo,'Allocation changes must not post cash');
assert.equal(context.v2OwnerApi(allocationRevision).duplicate,true);
assert.equal(sheets['Payment Allocations'].rows.length,4);
assert.match(context.v2OwnerApi({...allocationRevision,requestId:'pay-realloc-stale',expectedRevision:1}).message,/changed/);
const ack=context.v2OwnerApi({action:'paymentAcknowledgementPdf',paymentId:paid.paymentId});
assert.equal(ack.ok,true,ack.message);
assert.equal(ack.fileName,'PADOVA-PB-V2-0001.pdf');
assert.match(Buffer.from(ack.base64,'base64').toString('utf8'),/BUKTI PENERIMAAN PEMBAYARAN/);
assert.doesNotMatch(Buffer.from(ack.base64,'base64').toString('utf8'),/credit due date/i);
const voidResult=context.v2OwnerApi({action:'voidPayment',requestId:'pay-void-1',paymentId:receivedUnallocated.paymentId,reason:'Wrong booking'});
assert.equal(voidResult.ok,true,voidResult.message);
assert.equal(voidResult.payments.find(p=>p.id===receivedUnallocated.paymentId).status,'VOID');
assert.equal(sheets['Cash Book'].rows.length,cashAfterTwo+1);
assert.equal(sheets['Cash Book'].rows.at(-1)[4],'OUT');
assert.equal(context.v2OwnerApi({action:'voidPayment',requestId:'pay-void-1',paymentId:receivedUnallocated.paymentId,reason:'Wrong booking'}).duplicate,true);
assert.equal(sheets['Cash Book'].rows.length,cashAfterTwo+1);
assert.equal(context.v2OwnerApi({action:'paymentAcknowledgementPdf',paymentId:receivedUnallocated.paymentId}).ok,false);
assert.equal(voidResult.accounts.find(a=>a.id==='DEMO-BANK-A').recordedNet,300000);
assert.equal(voidResult.accounts.find(a=>a.id==='DEMO-CASH').recordedNet,0);
assert.equal(sheets['Stock Movements'].rows.length,movesBefore);
assert.equal(sheets['Goods Receipts'].rows.length,receiptCount);
assert.equal(sheets['Purchasing'].rows.length,purchaseCount);
console.log('PASS: payment receipts, multi-SO allocations, unallocated deposits, cash book, reallocations, voids, PDF acknowledgement, and stock isolation');

// Invoice = a one-time, frozen snapshot; the final physical dispatch normally
// triggers it. No duplicate Cash Book, stock movement, or revenue record.
sheets['Sales Orders'].rows.push(['SO-INV-A','SO-INV-101','Confirmed','INVOICE DEMO','2026-11-25','',25000,0,'DP',1]);
sheets['Sales Orders'].rows.push(['SO-INV-B','SO-INV-102','Confirmed','INVOICE DEMO','2026-11-25','',0,0,'',1]);
sheets['SO Lines'].rows.push(['SOL-INV-A','SO-INV-A','TEST-PILLOW',2,'pcs','',120000,-5000,'ACTIVE']);
sheets['SO Lines'].rows.push(['SOL-INV-B','SO-INV-B','TEST-PILLOW',2,'pcs','',80000,0,'ACTIVE']);
assert.equal(context.v2OwnerApi({action:'invoiceSnapshot'}).invoices.length,0);
assert.match(context.v2OwnerApi({action:'issueInvoice',requestId:'inv-no-early',soNo:'SO-INV-101'}).message,/Final delivery not complete/);
assert.match(context.v2OwnerApi({action:'issueInvoice',requestId:'inv-bad-early',soNo:'SO-INV-102',earlyOverride:true}).message,/reason/);
const invoiceDeposit=context.v2OwnerApi({action:'receivePayment',requestId:'inv-deposit',customer:'INVOICE DEMO',paymentDate:'2026-11-25',amount:120000,accountId:'DEMO-BANK-B',method:'BANK TRANSFER',paymentType:'DP',allocations:[{soNo:'SO-INV-101',amount:90000},{soNo:'SO-INV-102',amount:30000}]});
assert.equal(invoiceDeposit.ok,true,invoiceDeposit.message);
const early=context.v2OwnerApi({action:'issueInvoice',requestId:'inv-early-B',soNo:'SO-INV-102',invoiceNo:'INV-DEMO-102',earlyOverride:true,overrideReason:'Fictional customer requests invoice ahead of shipment'});
assert.equal(early.ok,true,early.message);
assert.equal(early.invoiceNo,'INV-DEMO-102');
assert.equal(early.invoices.length,1);
assert.equal(early.invoices[0].paidAtIssue,30000);
assert.equal(early.invoices[0].grandTotal,160000);
assert.equal(early.invoices[0].remainingAtIssue,130000);
const invoicedCount=sheets['Invoices'].rows.length,cashBeforeAuto=sheets['Cash Book'].rows.length;
const firstInvDispatch={action:'dispatchConfirm',requestId:'inv-dsp-a1',staffId:'OWNER',soNo:'SO-INV-101',sjNo:'SJ-INV-A1',itemCode:'TEST-PILLOW',qty:1,overrideReservation:true};
assert.equal(context.v2OwnerApi(firstInvDispatch).ok,true);
assert.equal(sheets['Invoices'].rows.length,invoicedCount,'Partial shipment must not issue invoice');
const completeInvDispatch={...firstInvDispatch,requestId:'inv-dsp-a2',sjNo:'SJ-INV-A2'};
assert.equal(context.v2OwnerApi(completeInvDispatch).ok,true);
assert.equal(sheets['Invoices'].rows.length,invoicedCount+1,'Final dispatch issues once');
assert.equal(context.v2OwnerApi(completeInvDispatch).duplicate,true);
assert.equal(sheets['Invoices'].rows.length,invoicedCount+1,'Retry must not reissue');
let invoiceState=context.v2OwnerApi({action:'invoiceSnapshot'});
assert.equal(invoiceState.invoices.length,2);
const autoInv=invoiceState.invoices.find(i=>i.soNo==='SO-INV-101');
assert.match(autoInv.invoiceNo,/^INV-V2-\d{4}$/);
assert.equal(autoInv.mode,'AUTO_FINAL_DISPATCH');
assert.equal(autoInv.paidAtIssue,90000);
assert.equal(autoInv.grandTotal,260000,'2 × 120000 − 5000 + shipping 25000');
assert.equal(autoInv.remainingAtIssue,170000);
assert.equal(autoInv.requiresReview,false);
assert.equal(sheets['Cash Book'].rows.length,cashBeforeAuto,'Issuing invoice is not receipt of money');
assert.equal(context.v2OwnerApi({action:'issueInvoice',requestId:'inv-again',soNo:'SO-INV-101'}).duplicate,true);
assert.equal(sheets['Invoices'].rows.length,3);
const pdfInv=context.v2OwnerApi({action:'invoicePdf',invoiceId:autoInv.id});
assert.equal(pdfInv.ok,true,pdfInv.message);
assert.match(pdfInv.fileName,/PADOVA-INV-V2-/);
const pdfMarkup=Buffer.from(pdfInv.base64,'base64').toString('utf8');
assert.match(pdfMarkup,/Riwayat Pembayaran/);
assert.match(pdfMarkup,/INVOICE/);
assert.match(pdfMarkup,/TEST ONLY/);
assert.doesNotMatch(pdfMarkup,/internal credit due date/i);
assert.equal(context.v2StaffApi({action:'invoiceSnapshot',deviceToken:token}).ok,false);
const additional=context.v2OwnerApi({action:'receivePayment',requestId:'inv-extra-payment',customer:'INVOICE DEMO',paymentDate:'2026-11-25',amount:100000,accountId:'DEMO-CASH',method:'CASH',paymentType:'PARTIAL',allocations:[{soNo:'SO-INV-101',amount:100000}]});
assert.equal(additional.ok,true,additional.message);
invoiceState=context.v2OwnerApi({action:'invoiceSnapshot'});
assert.equal(invoiceState.invoices.find(i=>i.soNo==='SO-INV-101').paidAtIssue,90000,'Frozen invoice payment history remains unchanged');
assert.equal(invoiceState.invoices.find(i=>i.soNo==='SO-INV-101').paidNow,190000,'Owner sees updated live payment totals');
assert.equal(invoiceState.invoices.find(i=>i.soNo==='SO-INV-101').dueNow,70000);
// Owner can still amend operational SO; original issued invoice is never
// overwritten and the divergence is flagged for an explicit later correction.
const changedSO=context.v2OwnerApi({action:'saveSO',requestId:'inv-so-change',soId:'SO-INV-A',soNo:'SO-INV-101',expectedRevision:1,customer:'INVOICE DEMO',orderDate:'2026-11-25',status:'Confirmed',shipping:25000,other:0,paymentTerms:'DP',notes:'Owner amended post-invoice',items:[{itemCode:'TEST-PILLOW',qty:2,price:125000,adjustment:-5000,adjustmentReason:'Fixture discount'}]});
assert.equal(changedSO.ok,true,changedSO.message);
const flagged=context.v2OwnerApi({action:'invoiceSnapshot'}).invoices.find(i=>i.soNo==='SO-INV-101');
assert.equal(flagged.requiresReview,true);
assert.equal(flagged.grandTotal,260000,'Issued amount remains frozen');
assert.equal(context.v2OwnerApi({action:'paymentSnapshot'}).orders.find(o=>o.no==='SO-INV-101').total,260000,'Receivable uses billed snapshot after issuance');
const reversedShipment=context.v2OwnerApi({action:'dispatchCorrect',requestId:'inv-dispatch-fix',staffId:'OWNER',dispatchId:'DSP-inv-dsp-a2',qty:1,reason:'Fictional dispatch correction'});
assert.equal(reversedShipment.ok,true,reversedShipment.message);
assert.equal(context.v2OwnerApi({action:'invoiceSnapshot'}).invoices.find(i=>i.soNo==='SO-INV-101').requiresReview,true);
assert.equal(sheets['Invoices'].rows.length,3);
assert.equal(sheets['Invoice Lines'].rows.length,3);
console.log('PASS: final-dispatch invoice issuance, early owner exception, immutable billed and paid snapshots, post-issue cash, PDF, and review flag');

// Expenses are an owner-only money-out entry; Cash Book is a generated view.
// A category correction never creates another cash movement. A transfer has
// balanced account legs, neither of which is an operating expense.
const financeBase=context.v2OwnerApi({action:'financeSnapshot',period:'2026-11'});
const financeStockBefore=sheets['Stock Movements'].rows.length;
assert.equal(financeBase.ok,true,financeBase.message);
assert.equal(financeBase.openingBalanceKnown,false);
assert.ok(financeBase.categories.some(c=>c.code==='UNCATEGORIZED'));
const expenseInput={action:'recordExpense',requestId:'expense-test-001',expenseDate:'2026-11-25',payee:'DEMO UTILITY',description:'Test electricity bill',amount:150000,accountId:'DEMO-BANK-A',reference:'TEST-BILL-1',notes:'Fictional',splits:[{category:'UTILITIES',amount:100000},{category:'OTHER',amount:50000}],period:'2026-11'};
const beforeExpenseCash=sheets['Cash Book'].rows.length;
let expense=context.v2OwnerApi(expenseInput);
assert.equal(expense.ok,true,expense.message);
assert.equal(expense.operatingExpenses,150000);
assert.equal(expense.byCategory.find(c=>c.code==='UTILITIES').total,100000);
assert.equal(expense.byCategory.find(c=>c.code==='OTHER').total,50000);
assert.equal(sheets['Cash Book'].rows.length,beforeExpenseCash+1);
const expenseId=expense.expenseId,expenseNo=expense.expenseNo;
assert.match(expenseNo,/^EXP-V2-\d{4}$/);
assert.equal(context.v2OwnerApi(expenseInput).duplicate,true);
assert.equal(sheets['Cash Book'].rows.length,beforeExpenseCash+1);
assert.equal(context.v2OwnerApi({...expenseInput,amount:200000}).ok,false);
assert.equal(context.v2OwnerApi({...expenseInput,requestId:'expense-test-bad',splits:[{category:'UTILITIES',amount:149999}]}).ok,false);
const correctedCategories=context.v2OwnerApi({action:'reclassifyExpense',requestId:'expense-cat-001',expenseId,expectedRevision:1,splits:[{category:'UTILITIES',amount:150000}],reason:'Fix fictional test classification',period:'2026-11'});
assert.equal(correctedCategories.ok,true,correctedCategories.message);
assert.equal(correctedCategories.byCategory.find(c=>c.code==='UTILITIES').total,150000);
assert.equal(correctedCategories.byCategory.find(c=>c.code==='OTHER')?.total??0,0);
assert.equal(sheets['Cash Book'].rows.length,beforeExpenseCash+1);
assert.equal(context.v2OwnerApi({action:'reclassifyExpense',requestId:'expense-cat-001',expenseId,expectedRevision:1,splits:[{category:'UTILITIES',amount:150000}],reason:'Fix fictional test classification',period:'2026-11'}).duplicate,true);
assert.equal(context.v2OwnerApi({action:'reclassifyExpense',requestId:'expense-cat-001',expenseId,expectedRevision:1,splits:[{category:'OTHER',amount:150000}],reason:'Fix fictional test classification',period:'2026-11'}).ok,false);
assert.equal(context.v2OwnerApi({action:'reclassifyExpense',requestId:'expense-cat-old',expenseId,expectedRevision:1,splits:[{category:'UTILITIES',amount:150000}],reason:'Stale',period:'2026-11'}).ok,false);
const transferInput={action:'transferAccounts',requestId:'transfer-test-001',transferDate:'2026-11-25',fromAccount:'DEMO-BANK-A',toAccount:'DEMO-CASH',amount:90000,description:'Demo internal cash top-up',reference:'DEMO-TRANSFER-1',period:'2026-11'};
const beforeTransferCash=sheets['Cash Book'].rows.length;
const beforeTransferSummary=context.v2OwnerApi({action:'financeSnapshot',period:'2026-11'});
let transfer=context.v2OwnerApi(transferInput);
assert.equal(transfer.ok,true,transfer.message);
assert.equal(sheets['Cash Book'].rows.length,beforeTransferCash+2,'Transfer has one OUT and one IN');
assert.equal(transfer.operatingExpenses,150000,'Transfer never becomes an expense');
assert.equal(transfer.netMovement,beforeTransferSummary.netMovement,'Transfer has zero company-wide net movement');
const accountBefore=new Map(beforeTransferSummary.accounts.map(a=>[a.id,a.recordedNet]));
assert.equal(transfer.accounts.find(a=>a.id==='DEMO-BANK-A').recordedNet,accountBefore.get('DEMO-BANK-A')-90000);
assert.equal(transfer.accounts.find(a=>a.id==='DEMO-CASH').recordedNet,accountBefore.get('DEMO-CASH')+90000);
assert.equal(context.v2OwnerApi(transferInput).duplicate,true);
assert.equal(sheets['Cash Book'].rows.length,beforeTransferCash+2);
assert.equal(context.v2OwnerApi({...transferInput,amount:20000}).ok,false);
const voidTransfer=context.v2OwnerApi({action:'voidTransfer',requestId:'transfer-void-001',transferId:'TRF-transfer-test-001',reason:'Fictional bookkeeping reversal',period:'2026-11'});
assert.equal(voidTransfer.ok,true,voidTransfer.message);
assert.equal(sheets['Cash Book'].rows.length,beforeTransferCash+4);
assert.equal(voidTransfer.operatingExpenses,150000);
assert.equal(voidTransfer.netMovement,beforeTransferSummary.netMovement);
assert.equal(context.v2OwnerApi({action:'voidTransfer',requestId:'transfer-void-001',transferId:'TRF-transfer-test-001',reason:'Fictional bookkeeping reversal',period:'2026-11'}).duplicate,true);
assert.equal(context.v2OwnerApi(transferInput).transfers.find(t=>t.id==='TRF-transfer-test-001').status,'VOID','Late original retry cannot reactivate voided transfer');
const voidExpense=context.v2OwnerApi({action:'voidExpense',requestId:'expense-void-001',expenseId,reason:'Fictional bookkeeping reversal',period:'2026-11'});
assert.equal(voidExpense.ok,true,voidExpense.message);
assert.equal(voidExpense.operatingExpenses,0);
assert.equal(voidExpense.byCategory.find(c=>c.code==='UTILITIES')?.total??0,0);
assert.equal(sheets['Cash Book'].rows.length,beforeTransferCash+5);
assert.equal(context.v2OwnerApi({action:'voidExpense',requestId:'expense-void-001',expenseId,reason:'Fictional bookkeeping reversal',period:'2026-11'}).duplicate,true);
assert.equal(context.v2OwnerApi({action:'voidExpense',requestId:'expense-void-other',expenseId,reason:'Incorrect second void',period:'2026-11'}).ok,false);
assert.equal(context.v2StaffApi({action:'financeSnapshot',deviceToken:token}).ok,false);
assert.equal(sheets['Stock Movements'].rows.length,financeStockBefore);
console.log('PASS: owner expenses, split/reclassification, exactly-once Cash Book, balanced transfers, reversible errors, monthly categories, and staff privacy');

// Supplier A/P is derived from owner Purchasing rows, not from goods receipts
// or a second administrative supplier invoice entry.
const apStockBefore=sheets['Stock Movements'].rows.length,apCashBefore=sheets['Cash Book'].rows.length;
let ap=context.v2OwnerApi({action:'supplierSnapshot'});
assert.equal(ap.ok,true,ap.message);
const bill=ap.bills.find(b=>b.supplier==='SUP'&&b.invoice==='MANUALLY-CORRECTED');
assert.ok(bill);assert.equal(bill.total,6600000);assert.equal(bill.status,'UNPAID');
assert.equal(ap.knownOutstanding>=bill.total,true);
const termsReq={action:'setSupplierDue',requestId:'supplier-due-1',key:bill.key,dueDate:'2027-05-25',note:'Six-month fictional credit',reason:'Supplier agreed long credit',expectedRevision:0};
ap=context.v2OwnerApi(termsReq);assert.equal(ap.ok,true,ap.message);
assert.equal(ap.bills.find(b=>b.key===bill.key).dueDate,'2027-05-25');
assert.equal(context.v2OwnerApi(termsReq).duplicate,true);
assert.equal(context.v2OwnerApi({...termsReq,requestId:'supplier-due-old',dueDate:'2027-06-25'}).ok,false);
assert.equal(sheets['Cash Book'].rows.length,apCashBefore);
const legacyBill=ap.bills.find(b=>b.invoice==='LEGACY-INV');assert.ok(legacyBill);
const supplierPay={action:'paySupplier',requestId:'supplier-pay-1',paymentDate:'2026-11-25',supplier:'SUP',amount:300000,accountId:'DEMO-BANK-A',method:'BANK TRANSFER',reference:'FICTIONAL-SUP-PAY',notes:'Demo',allocations:[{key:bill.key,amount:250000}]};
ap=context.v2OwnerApi(supplierPay);assert.equal(ap.ok,true,ap.message);
assert.equal(ap.payments[0].no,'SP-V2-0001');assert.equal(ap.payments[0].unallocated,50000);
assert.equal(ap.bills.find(b=>b.key===bill.key).outstanding,6350000);
assert.equal(ap.unallocatedAdvances,50000);
assert.equal(sheets['Cash Book'].rows.length,apCashBefore+1);
assert.equal(sheets['Cash Book'].rows.at(-1)[6],'SUPPLIER_PAYMENT');
assert.equal(context.v2OwnerApi(supplierPay).duplicate,true);
assert.equal(sheets['Cash Book'].rows.length,apCashBefore+1);
assert.equal(context.v2OwnerApi({...supplierPay,amount:400000}).ok,false);
assert.equal(context.v2OwnerApi({...supplierPay,requestId:'supplier-overpay',amount:9900000,allocations:[{key:bill.key,amount:9900000}]}).ok,false);
// A second partial payment may pay more of the same invoice without double-counting.
const second=context.v2OwnerApi({...supplierPay,requestId:'supplier-pay-2',amount:100000,allocations:[{key:bill.key,amount:100000}]});
assert.equal(second.ok,true,second.message);
assert.equal(second.bills.find(b=>b.key===bill.key).paid,350000);
assert.equal(sheets['Cash Book'].rows.length,apCashBefore+2);
// Editing the purchased invoice number after recording payment is rejected,
// protecting existing allocations; the payable amount cannot fall below paid.
const unsafeEdit=context.v2OwnerApi({...purchaseInput,requestId:'supplier-danger-edit',purchaseId:pending.purchaseId,invoice:'NEW-INVOICE',stockQty:20,manualOverride:true,receiptIds:[receiptId]});
assert.equal(unsafeEdit.ok,false);
assert.match(unsafeEdit.message,/has payments/);
const unsafeAmount=context.v2OwnerApi({...purchaseInput,requestId:'supplier-danger-total',purchaseId:pending.purchaseId,invoice:'MANUALLY-CORRECTED',stockQty:20,supplierQty:2,unitCost:1,manualOverride:true,receiptIds:[receiptId]});
assert.equal(unsafeAmount.ok,false);
const realloc={action:'reallocateSupplierPayment',requestId:'supplier-realloc-1',paymentId:ap.payments[0].id,expectedRevision:1,reason:'Fix demo allocation',allocations:[{key:bill.key,amount:200000}]};
const revised=context.v2OwnerApi(realloc);assert.equal(revised.ok,true,revised.message);
assert.equal(revised.payments.find(p=>p.id===ap.payments[0].id).unallocated,100000);
assert.equal(revised.bills.find(b=>b.key===bill.key).paid,300000);
assert.equal(context.v2OwnerApi(realloc).duplicate,true);
assert.equal(sheets['Cash Book'].rows.length,apCashBefore+2,'Reallocation is not a second payout');
assert.equal(context.v2OwnerApi({...realloc,requestId:'supplier-realloc-stale'}).ok,false);
const voidAp=context.v2OwnerApi({action:'voidSupplierPayment',requestId:'supplier-void-1',paymentId:ap.payments[0].id,reason:'Reverse fictional supplier payment'});
assert.equal(voidAp.ok,true,voidAp.message);
assert.equal(voidAp.bills.find(b=>b.key===bill.key).paid,100000);
assert.equal(voidAp.unallocatedAdvances,0);
assert.equal(sheets['Cash Book'].rows.length,apCashBefore+3);
assert.equal(sheets['Cash Book'].rows.at(-1)[6],'SUPPLIER_PAYMENT_VOID');
assert.equal(context.v2OwnerApi({action:'voidSupplierPayment',requestId:'supplier-void-1',paymentId:ap.payments[0].id,reason:'Reverse fictional supplier payment'}).duplicate,true);
assert.equal(context.v2OwnerApi(supplierPay).payments.find(p=>p.id===ap.payments[0].id).status,'VOID','Old retry cannot resurrect a void payment');
assert.equal(sheets['Cash Book'].rows.length,apCashBefore+3);
// Several item lines under one supplier invoice form ONE payable; a single
// outgoing payment can be allocated across two different supplier invoices.
sheets['Item Master'].rows.push(['SUP-ITEM2','Other purchased material','Raw Material','pcs',0,'YES']);
const morePurchase={action:'savePurchase',requestId:'supplier-multi-line',supplier:'SUP',invoice:'MANUALLY-CORRECTED',itemCode:'SUP-ITEM2',stockQty:1,supplierQty:1,unitCost:40000,invoiceDate:'2026-11-25'};
assert.equal(context.v2OwnerApi(morePurchase).ok,true);
const nextInvoice={...morePurchase,requestId:'supplier-new-invoice',invoice:'SECOND-SUP-INV',unitCost:120000};
assert.equal(context.v2OwnerApi(nextInvoice).ok,true);
let combined=context.v2OwnerApi({action:'supplierSnapshot'});
const original=combined.bills.find(b=>b.key===bill.key),secondBill=combined.bills.find(b=>b.invoice==='SECOND-SUP-INV');
assert.equal(original.lineCount,2);assert.equal(original.total,6640000);assert.equal(secondBill.total,120000);
const combinedPay={...supplierPay,requestId:'supplier-multi-pay',amount:90000,allocations:[{key:bill.key,amount:40000},{key:secondBill.key,amount:50000}]};
combined=context.v2OwnerApi(combinedPay);assert.equal(combined.ok,true,combined.message);
assert.equal(combined.payments[0].allocations.length,2);
assert.equal(combined.bills.find(b=>b.key===secondBill.key).outstanding,70000);
assert.equal(context.v2OwnerApi(combinedPay).duplicate,true);
assert.equal(context.v2OwnerApi({action:'voidSupplierPayment',requestId:'supplier-multi-void',paymentId:combined.payments[0].id,reason:'Reverse fictional multi-invoice payment'}).ok,true);
const missing={...morePurchase,requestId:'supplier-unknown-amount',invoice:'AMOUNT-UNKNOWN',unitCost:'',amountOverride:''};
assert.equal(context.v2OwnerApi(missing).ok,true);
const unknownBill=context.v2OwnerApi({action:'supplierSnapshot'}).bills.find(b=>b.invoice==='AMOUNT-UNKNOWN');
assert.equal(unknownBill.status,'AMOUNT MISSING');assert.equal(unknownBill.outstanding,null);
assert.equal(context.v2OwnerApi({...supplierPay,requestId:'supplier-unknown-pay',amount:10000,allocations:[{key:unknownBill.key,amount:10000}]}).ok,false);
assert.equal(context.v2StaffApi({action:'supplierSnapshot',deviceToken:token}).ok,false);
const realSession=context.Session.getActiveUser;
context.Session.getActiveUser=()=>({getEmail:()=> 'staff@example.com'});
assert.equal(context.v2OwnerApi({action:'supplierSnapshot'}).ok,false);
assert.throws(()=>context.doGet({parameter:{ui:'supplier-payments'}}),/Only the Padova owner/);
context.Session.getActiveUser=realSession;
assert.equal(sheets['Stock Movements'].rows.length,apStockBefore,'Supplier payments never touch inventory');
const supplierUi=fs.readFileSync(new URL('./PADOVA_V2_Supplier_AP_Owner_Staging.html',import.meta.url),'utf8');
assert.ok(supplierUi.includes('Supplier Payments & A/P'));
new vm.Script(supplierUi.match(/<script>([\s\S]*?)<\/script>/)[1]);
console.log('PASS: purchase-derived supplier A/P, six-month due dates, partial and multi-payment safeguards, reallocation, void, idempotency, staff privacy, and supplier UI syntax');

assert.equal(context.v2StaffApi({deviceToken:token,action:'deviceStatus'}).ok,true);
assert.equal(context.v2ManageStaffDevice({action:'revoke'}).active,false);
for(const action of ['deviceStatus','stockIn','stockOut','dispatchBatchConfirm','itemLookup'])
 assert.equal(context.v2StaffApi({deviceToken:token,action,itemCode:'HCSSP01',qty:1,staffId:'STAFF',requestId:'after-revoke'}).ok,false);
assert.throws(()=>context.v2Date_('2027-02-31'));
assert.equal(context.v2Date_('2028-02-29'),'2028-02-29');
