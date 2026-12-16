/* PADOVA V2 cross-workbook fixture test.
 * No internet, no Google authorization, no real Sheets writes.
 * runPadovaFourWorkbookPilot(sourceCode) takes the five Apps Script module
 * sources in order; executes them with four in-memory spreadsheet mocks.
 */
function runPadovaFourWorkbookPilot(sourceCode) {
  const check=(value,label)=>{if(!value)throw Error('FAIL: '+label)};
  const ids={
    sales:'1aT3odEHq1JDRCnyRlKRdD1Ely8XNm9OCT4v2jRyXLbQ',
    inventory:'1PN5xu-6Km6n52WBHMqSf_pkZcYw9fTnynNItHOunmxw',
    purchasing:'1cHlIsBerI65yNYIDV_S4GflMB8TNwBLq1SDsFWb34PY',
    finance:'1DhAYfNzXDqyuooarunFK7DZP9jNlDYQy6FLWKW7Q5rw'
  };
  let uuid=0;
  class Sheet {
    constructor(name,parent){this.name=name;this.parent=parent;this.rows=[];this.failNext=false}
    getParent(){return this.parent}
    getLastRow(){return this.rows.length}
    appendRow(row){
      if(this.failNext){this.failNext=false;throw Error('INJECTED interruption in '+this.name)}
      if(this.failAtRow&&this.rows.length+1===this.failAtRow){
        this.failAtRow=0;throw Error('INJECTED mid-batch interruption in '+this.name)
      }
      this.rows.push([...row]);
    }
    getRange(r,c,rr=1,cc=1) {const sh=this;return {
      getValues:()=>Array.from({length:rr},(_,i)=>Array.from({length:cc},(_,j)=>sh.rows[r-1+i]?.[c-1+j]??'')),
      getDisplayValues:()=>Array.from({length:rr},(_,i)=>Array.from({length:cc},(_,j)=>String(sh.rows[r-1+i]?.[c-1+j]??''))),
      setValue:v=>{sh.rows[r-1]??=[];sh.rows[r-1][c-1]=v},
      setValues:a=>{for(let i=0;i<a.length;i++){sh.rows[r+i-1]??=[];for(let j=0;j<a[i].length;j++)sh.rows[r+i-1][c+j-1]=a[i][j]}}
    }}
  }
  class Book {
    constructor(id){this.id=id;this.sheets={}}
    getId(){return this.id}
    getSheetByName(name){return this.sheets[name]||null}
    insertSheet(name){check(!this.sheets[name],'duplicate sheet '+name);return this.sheets[name]=new Sheet(name,this)}
  }
  const books={};Object.values(ids).forEach(id=>books[id]=new Book(id));
  for(const name of ['Item Master','Current Stock','Test Checks']){
    const sh=books[ids.inventory].insertSheet(name);
    sh.appendRow(name==='Item Master'?['Item Code','Item Name','Item Type','Unit','Opening','Active']:
      name==='Current Stock'?['Item Code','Item Name','Unit','Opening Qty','Received','Used','Current']:
        ['Scenario','Expected Result','Result']);
  }
  // In-memory SHA substitute must process the ENTIRE payload, not merely
  // its first 32 characters; batch manifest changes often occur at the tail.
  const fakeDigest=value=>{
    const input=String(value),state=Array.from({length:32},(_,i)=>(i*17+7)%256);
    for(let i=0;i<input.length;i++){
      const cp=input.charCodeAt(i);
      state[i%32]=(state[i%32]*31+cp+i)%256;
      const j=(i*7+3)%32;
      state[j]=(state[j]^((cp+i)%256));
    }
    return state;
  };
  const SpreadsheetApp={openById:id=>{check(!!books[id],'unauthorized book '+id);return books[id]},flush(){}};
  const Utilities={
    getUuid:()=>String(++uuid).padStart(8,'0'),
    formatDate:()=>'2026-12-01',
    computeDigest:(_,text)=>fakeDigest(text),
    DigestAlgorithm:{SHA_256:'SHA_256'},
    base64Encode:s=>String(s)
  };
  const Session={getActiveUser:()=>({getEmail:()=> 'padovaindonesia@gmail.com'})};
  const LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
  const deviceProps=new Map();const PropertiesService={getScriptProperties:()=>({getProperty:k=>deviceProps.get(k),setProperty:(k,v)=>deviceProps.set(k,v),deleteProperty:k=>deviceProps.delete(k)})};
  const ScriptApp={getService:()=>({getUrl:()=> 'https://script.google.com/macros/s/SHADOW_TEST_DEPLOYMENT/exec'})};
  const HtmlService={createHtmlOutputFromFile:name=>({name,setTitle(){return this}}),
    createTemplateFromFile:name=>({name,evaluate(){return {name,setTitle(){return this}}}}),
    createHtmlOutput:html=>({getAs(){return {setName(n){this.name=n;return this},getName(){return this.name},getBytes(){return [...html].map(x=>x.charCodeAt(0))}}}})};
  const Logger={log(){}};
  const ContentService={createTextOutput:s=>({setMimeType(){return {text:s}}}),MimeType:{JSON:'JSON'}};
  const suite=String.raw`
    const must=(value,label)=>{if(!value)throw Error('TEST FAILED: '+label)};
    must(setupPadovaV2Staging()==='Staging tables ready','init succeeds');
    const pre=checkPadovaV2FourWorkbookPilot();
    must(pre.ok&&pre.checked===30,'all 30 mappings and headers verified: '+JSON.stringify(pre.failures));
    // The default pilot /dev must now be the owner-only Home, not bare JSON.
    must(doGet({parameter:{}}).name==='PADOVA_V2_Pilot_Home_Staging','bare /dev opens owner dashboard');
    must(doGet({parameter:{ui:'home'}}).name==='PADOVA_V2_Pilot_Home_Staging','explicit home route');
    must(JSON.parse(doGet({parameter:{ui:'status'}}).text).status==='test-only','explicit JSON status route');
    must(doGet({parameter:{ui:'sales-orders'}}).name==='PADOVA_V2_Sales_Orders_Staging','sales route unchanged');
    const realOwnerAuth=Session.getActiveUser;
    Session.getActiveUser=()=>({getEmail:()=> 'not-the-owner@example.invalid'});
    let accessBlocked=false;
    try{doGet({parameter:{ui:'home'}})}catch(e){accessBlocked=/Only the Padova owner/.test(String(e.message))}
    Session.getActiveUser=realOwnerAuth;
    must(accessBlocked,'owner dashboard denies non-owner email');
    const ss=v2Open_();
    const inventory=v2Sheet_(ss,'Item Master');
    inventory.appendRow(['TEST-PILLOW','Test Pillow','Finished Goods','pcs',0,'YES','']);
    inventory.appendRow(['TEST-DACRON','Test Dacron','Raw Material','ball',0,'YES','']);
    // Shadow Sales Orders startup: one catalog read regardless of item/SO count.
    const masterBefore=v2Sheet_(v2Open_(),'Item Master');
    const originalMasterGetRange=masterBefore.getRange;
    let catalogReads=0;
    masterBefore.getRange=function(...args){
      if(args[0]===2&&args[1]===1&&args[3]===7)catalogReads++;
      return originalMasterGetRange.apply(this,args);
    };
    const quickSO=v2OwnerApi({action:'soSnapshot'});
    masterBefore.getRange=originalMasterGetRange;
    must(quickSO.ok&&catalogReads===1,
      'SO snapshot makes one Item Master read rather than a read per catalog item');
    const lightAccounts=v2OwnerApi({action:'paymentAccountChoices'});
    must(lightAccounts.ok&&Array.isArray(lightAccounts.accounts)&&lightAccounts.accounts.length===3,
      'lightweight payment account choices avoid the full payment ledger');
    must(v2StockIn_({itemCode:'TEST-PILLOW',qty:10,staffId:'TEST',requestId:'pilot-finished'}).stockAfter===10,'finished production');
    must(v2StockIn_({itemCode:'TEST-DACRON',qty:20,staffId:'TEST',supplierDoc:'V2-TEST-INVOICE',requestId:'pilot-raw'}).stockAfter===20,'raw material receipt');
    const purchase=v2OwnerApi({action:'savePurchase',requestId:'purchase-1',supplier:'DEMO SUPPLIER',invoice:'V2-TEST-INVOICE',itemCode:'TEST-DACRON',stockQty:20,supplierQty:100,supplierUnit:'kg',unitCost:5000,invoiceDate:'2026-12-01'});
    must(purchase.ok,'owner purchase '+purchase.message);
    const so=v2OwnerApi({action:'saveSO',requestId:'so-1',customer:'FAKE CUSTOMER',soNo:'SO-PILOT-01',status:'Confirmed',orderDate:'2026-12-01',paymentTerms:'DP',items:[{itemCode:'TEST-PILLOW',qty:2,price:100000,adjustment:0}],shipping:0,other:0});
    must(so.ok,'SO creation '+so.message);
    const dispatchChoicesBefore=v2OwnerApi({action:'dispatchChoices'});
    must(dispatchChoicesBefore.ok&&dispatchChoicesBefore.orders.some(o=>o.no==='SO-PILOT-01'),
      'dispatch picker includes confirmed order with remaining units');
    must(dispatchChoicesBefore.orders.every(o=>!Object.keys(o).some(k=>/price|total|cost|payment/i.test(k))),
      'staff-safe SO picker contains no financial amounts');
    const dispatchLookupBefore=v2OwnerApi({action:'dispatchLookup',soNo:'SO-PILOT-01'});
    must(dispatchLookupBefore.ok&&dispatchLookupBefore.items.length===1,
      'SO lookup supplies the outstanding product');
    const adjusted=v2OwnerApi({action:'saveSO',requestId:'so-adjust-reason',customer:'FAKE CUSTOMER',
      soNo:'SO-PILOT-ADJUST',status:'Pending',orderDate:'2026-12-01',
      items:[{itemCode:'TEST-PILLOW',qty:1,price:800000,adjustment:-50000,
        adjustmentReason:'Fictional VIP discount',notes:'70x50 cm'}],shipping:0,other:0});
    must(adjusted.ok,'adjustment with reason accepted '+adjusted.message);
    const adjustedRecord=adjusted.orders.find(o=>o.no==='SO-PILOT-ADJUST');
    must(adjustedRecord&&adjustedRecord.items[0].adjustmentReason==='Fictional VIP discount',
      'adjustment reason persists independently from size/specification note');
    must(adjustedRecord.grandTotal===750000,'signed discount applied once');
    const choicesWithPending=v2OwnerApi({action:'dispatchChoices'});
    must(!choicesWithPending.orders.some(o=>o.no==='SO-PILOT-ADJUST'),'pending orders excluded from dispatch list');
    const invalid=v2OwnerApi({action:'saveSO',requestId:'so-adjust-missing-reason',customer:'FAKE CUSTOMER',
      soNo:'SO-PILOT-BAD',status:'Pending',orderDate:'2026-12-01',
      items:[{itemCode:'TEST-PILLOW',qty:1,price:800000,adjustment:-50000,
        notes:'70x50 cm'}],shipping:0,other:0});
    must(!invalid.ok&&/Explain/.test(invalid.message),'new adjustment without a reason rejected');
    const customerReq={action:'receivePayment',requestId:'customer-pay-1',customer:'FAKE CUSTOMER',paymentDate:'2026-12-01',amount:70000,accountId:'DEMO-BANK-A',method:'BANK TRANSFER',paymentType:'DP',allocations:[{soNo:'SO-PILOT-01',amount:70000}]};
    must(v2OwnerApi(customerReq).ok,'customer deposit');
    const dispatchReq={action:'dispatchConfirm',requestId:'dispatch-1',staffId:'OWNER',soNo:'SO-PILOT-01',sjNo:'SJ-PILOT-1',itemCode:'TEST-PILLOW',qty:2};
    must(v2OwnerApi(dispatchReq).ok,'final dispatch');
    const afterFullDispatch=v2OwnerApi({action:'dispatchChoices'});
    must(!afterFullDispatch.orders.some(o=>o.no==='SO-PILOT-01'),
      'fully dispatched SO disappears from picker');
    let inv=v2OwnerApi({action:'invoiceSnapshot'});
    must(inv.ok&&inv.invoices.length===1&&inv.invoices[0].grandTotal===200000&&inv.invoices[0].dueNow===130000,'auto invoice');
    const expense=v2OwnerApi({action:'recordExpense',requestId:'expense-1',expenseDate:'2026-12-01',payee:'TEST PAYEE',description:'Electricity',amount:15000,accountId:'DEMO-CASH',splits:[{category:'UTILITIES',amount:15000}],period:'2026-12'});
    must(expense.ok,'expense '+expense.message);
    let ap=v2OwnerApi({action:'supplierSnapshot'});
    must(ap.ok,'AP snapshot '+ap.message);
    const bill=ap.bills.find(x=>x.invoice==='V2-TEST-INVOICE');
    must(bill&&bill.total===500000,'purchase-derived bill');
    const supReq={action:'paySupplier',requestId:'supplier-pay-1',paymentDate:'2026-12-01',supplier:'DEMO SUPPLIER',amount:100000,accountId:'DEMO-BANK-A',method:'BANK TRANSFER',allocations:[{key:bill.key,amount:100000}]};
    const supplierPayment=v2OwnerApi(supReq);must(supplierPayment.ok,'supplier payment '+supplierPayment.message);
    must(supplierPayment.bills.find(b=>b.key===bill.key).outstanding===400000,'payable reduction');
    let cash=v2Rows_(v2Sheet_(ss,'Cash Book'),12);
    must(cash.length===3,'exactly three cash movements');
    must(cash.reduce((n,r)=>n+(r[4]==='IN'?1:-1)*Number(r[5]),0)===-45000,'cash net');
    must(v2OwnerApi(customerReq).duplicate&&v2OwnerApi(supReq).duplicate,'idempotent payments');
    must(v2Rows_(v2Sheet_(ss,'Cash Book'),12).length===3,'no duplicate cash');
    // Inject failure AFTER the customer payment header is recorded but
    // BEFORE the finance workbook cash leg. Retry must repair exactly once.
    const interrupted={...customerReq,requestId:'customer-pay-recovery',amount:10000,allocations:[{soNo:'SO-PILOT-01',amount:10000}]};
    v2Sheet_(ss,'Cash Book').failNext=true;
    let first=v2OwnerApi(interrupted);
    must(!first.ok&&/INJECTED/.test(first.message),'cash failure injection');
    let recovery=v2OwnerApi(interrupted);
    must(recovery.ok&&recovery.duplicate,'payment retry recovery '+recovery.message);
    must(v2Rows_(v2Sheet_(ss,'Cash Book'),12).length===4,'one recovered cash row');
    // A final dispatch interrupted at automatic invoice issuance should
    // recover on the same dispatch request, without double stock deduction.
    const nextSO=v2OwnerApi({action:'saveSO',requestId:'so-2',customer:'FAKE CUSTOMER',soNo:'SO-PILOT-02',status:'Confirmed',orderDate:'2026-12-01',items:[{itemCode:'TEST-PILLOW',qty:1,price:20000,adjustment:0}],shipping:0,other:0});
    must(nextSO.ok,'second SO '+nextSO.message);
    const beforeStock=v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'));
    v2Sheet_(ss,'Invoices').failNext=true;
    const secondDispatch={action:'dispatchConfirm',requestId:'dispatch-2',staffId:'OWNER',soNo:'SO-PILOT-02',sjNo:'SJ-PILOT-2',itemCode:'TEST-PILLOW',qty:1};
    const firstTry=v2OwnerApi(secondDispatch);
    must(firstTry.ok,'physical dispatch stays successful even if auto-invoice fails: '+JSON.stringify(firstTry));
    const afterFirst=v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'));
    must(beforeStock-afterFirst===1,'stock deducted exactly once before retry');
    must(v2OwnerApi({action:'invoiceSnapshot'}).invoices.length===1,'invoice temporarily absent, ready for recovery');
    const healed=v2OwnerApi(secondDispatch);
    must(healed.ok&&healed.duplicate,'same dispatch retry heals invoice without stock duplication '+healed.message);
    must(v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'))===afterFirst,'no repeat stock movement');
    inv=v2OwnerApi({action:'invoiceSnapshot'});
    must(inv.invoices.length===2,'exactly two issued invoices');

    // Three separate physical shipments of one confirmed two-item SO.
    // The system must preserve remaining balances and issue just one invoice
    // when the FINAL outstanding line is dispatched (not before).
    inventory.appendRow(['TEST-BOLSTER','Test Bolster','Finished Goods','pcs',0,'YES','']);
    must(v2StockIn_({itemCode:'TEST-BOLSTER',qty:4,staffId:'TEST',requestId:'partial-bolster-built'}).stockAfter===4,
      'fictional packed bolster inventory exists before dispatch');
    const phasedSO=v2OwnerApi({action:'saveSO',requestId:'partial-so',customer:'FICTIONAL PHASED CUSTOMER',
      soNo:'SO-PILOT-PARTIAL-01',status:'Confirmed',orderDate:'2026-12-01',paymentTerms:'DP',
      items:[{itemCode:'TEST-PILLOW',qty:2,price:100000,adjustment:0,notes:'70x50 cm'},
        {itemCode:'TEST-BOLSTER',qty:1,price:120000,adjustment:0,notes:'90x75 cm'}],shipping:5000,other:0});
    must(phasedSO.ok,'multi-item phased SO created: '+phasedSO.message);
    const partialCode='SO-PILOT-PARTIAL-01';
    const beforePhasedStockPillow=v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'));
    const beforePhasedStockBolster=v2Stock_(ss,v2FindItem_(ss,'TEST-BOLSTER'));
    const beforePhasedCash=v2Rows_(v2Sheet_(ss,'Cash Book'),12).length;
    const initialPhasedLookup=v2OwnerApi({action:'dispatchLookup',soNo:partialCode});
    must(initialPhasedLookup.ok&&initialPhasedLookup.items.length===2&&
      initialPhasedLookup.items.find(x=>x.itemCode==='TEST-PILLOW').notes==='70x50 cm',
      'multi-item order with specifications available to dispatch');
    must(v2OwnerApi({action:'dispatchChoices'}).orders.some(o=>o.no===partialCode&&o.remainingLines===2),
      'new phased SO appears in dropdown with both outstanding items');
    const shipOne={action:'dispatchConfirm',requestId:'partial-dispatch-1',staffId:'OWNER',
      soNo:partialCode,sjNo:'SJ-PILOT-PARTIAL-A',itemCode:'TEST-PILLOW',qty:1};
    const partOne=v2OwnerApi(shipOne);
    must(partOne.ok&&partOne.soRemaining===1,'first partial shipment leaves one pillow outstanding');
    must(v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'))===beforePhasedStockPillow-1,
      'first dispatch deducted exactly one pillow');
    let phasedInvoice=v2OwnerApi({action:'invoiceSnapshot'});
    must(phasedInvoice.ok&&!phasedInvoice.invoices.some(i=>i.soNo===partialCode),
      'no invoice after first partial shipment');
    const afterPartOne=v2OwnerApi({action:'dispatchLookup',soNo:partialCode});
    must(afterPartOne.ok&&afterPartOne.items.find(i=>i.itemCode==='TEST-PILLOW').remaining===1&&
      afterPartOne.items.find(i=>i.itemCode==='TEST-BOLSTER').remaining===1,
      'SO retains correct remaining quantities after first shipment');
    must(v2OwnerApi({action:'dispatchChoices'}).orders.some(o=>o.no===partialCode&&o.remainingLines===2),
      'partially shipped SO stays in dropdown');
    const replayOne=v2OwnerApi(shipOne);
    must(replayOne.ok&&replayOne.duplicate&&
      v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'))===beforePhasedStockPillow-1,
      'first dispatch replay does not reduce stock twice');
    const shipTwo={action:'dispatchConfirm',requestId:'partial-dispatch-2',staffId:'OWNER',
      soNo:partialCode,sjNo:'SJ-PILOT-PARTIAL-B',itemCode:'TEST-BOLSTER',qty:1};
    const partTwo=v2OwnerApi(shipTwo);
    must(partTwo.ok&&partTwo.soRemaining===0&&
      v2Stock_(ss,v2FindItem_(ss,'TEST-BOLSTER'))===beforePhasedStockBolster-1,
      'second shipment fully delivers bolster without closing entire order');
    phasedInvoice=v2OwnerApi({action:'invoiceSnapshot'});
    must(!phasedInvoice.invoices.some(i=>i.soNo===partialCode),
      'no invoice while one other SO item is still outstanding');
    must(v2OwnerApi({action:'dispatchChoices'}).orders.some(o=>o.no===partialCode&&o.remainingLines===1),
      'dropdown continues to show SO with one unfinished line');
    const shipThree={action:'dispatchConfirm',requestId:'partial-dispatch-3',staffId:'OWNER',
      soNo:partialCode,sjNo:'SJ-PILOT-PARTIAL-C',itemCode:'TEST-PILLOW',qty:1};
    const finalPart=v2OwnerApi(shipThree);
    must(finalPart.ok&&finalPart.soRemaining===0&&
      v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'))===beforePhasedStockPillow-2,
      'last unit deducts stock once and closes remaining SO balance');
    phasedInvoice=v2OwnerApi({action:'invoiceSnapshot'});
    const invoicesForPhased=phasedInvoice.invoices.filter(i=>i.soNo===partialCode);
    must(invoicesForPhased.length===1&&invoicesForPhased[0].grandTotal===325000&&
      invoicesForPhased[0].dueNow===325000&&invoicesForPhased[0].lines.length===2&&
      !invoicesForPhased[0].requiresReview,
      'one final full-order invoice of Rp325000, containing both items, no review warning');
    const invoicedId=invoicesForPhased[0].id;
    must(v2Rows_(v2Sheet_(ss,'Invoice Lines'),11).filter(r=>String(r[1])===invoicedId).length===2,
      'exactly two line records for multi-item invoice');
    must(!v2OwnerApi({action:'dispatchChoices'}).orders.some(o=>o.no===partialCode),
      'fully dispatched phased SO disappears from picker');
    const finalReplay=v2OwnerApi(shipThree);
    must(finalReplay.ok&&finalReplay.duplicate,
      'final dispatch retry recognized from original request');
    const afterReplayInvoices=v2OwnerApi({action:'invoiceSnapshot'}).invoices.filter(i=>i.soNo===partialCode);
    must(afterReplayInvoices.length===1&&
      v2Rows_(v2Sheet_(ss,'Invoice Lines'),11).filter(r=>String(r[1])===invoicedId).length===2&&
      v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW'))===beforePhasedStockPillow-2,
      'final dispatch retry adds no duplicate stock or invoice lines');
    const excessive=v2OwnerApi({action:'dispatchConfirm',requestId:'partial-over-dispatch',staffId:'OWNER',
      soNo:partialCode,sjNo:'SJ-PILOT-PARTIAL-D',itemCode:'TEST-PILLOW',qty:1});
    must(!excessive.ok&&/Quantity exceeds/.test(excessive.message),
      'order blocks shipment beyond remaining physical units');
    must(v2Rows_(v2Sheet_(ss,'Cash Book'),12).length===beforePhasedCash,
      'shipment and invoicing do not create customer payment or Cash Book transactions');
    inv=v2OwnerApi({action:'invoiceSnapshot'});
    must(inv.invoices.length===3,'phased test adds exactly one invoice');

    // One Surat Jalan, multiple product lines: interrupted second stock write
    // must NOT duplicate first item or create an early invoice.
    const combinedSO=v2OwnerApi({action:'saveSO',requestId:'batch-so-1',
      soNo:'SO-PILOT-COMBINED-01',customer:'FICTIONAL BATCH CUSTOMER',
      status:'Confirmed',orderDate:'2026-12-01',
      items:[{itemCode:'TEST-PILLOW',qty:1,price:50000,adjustment:0,notes:'White'},
        {itemCode:'TEST-BOLSTER',qty:1,price:75000,adjustment:0,notes:'90x75 cm'}],
      shipping:3000,other:0});
    must(combinedSO.ok,'combined-SJ SO created');
    const beforeCombinedInvoiceCount=v2Rows_(v2Sheet_(ss,'Invoices'),15).length;
    const beforeCombinedDispatchCount=v2DispatchRows_(ss).length;
    const beforeCombinedMovementCount=v2Rows_(v2Sheet_(ss,'Stock Movements'),12).length;
    const beforeCombinedCashCount=v2Rows_(v2Sheet_(ss,'Cash Book'),12).length;
    const preflightFailure=v2OwnerApi({action:'dispatchBatchConfirm',requestId:'batch-overstock-preflight',
      soNo:'SO-PILOT-COMBINED-01',sjNo:'SJ-OVERSTOCK-NEVER-SAVED',staffId:'OWNER',
      items:[{itemCode:'TEST-PILLOW',qty:1},{itemCode:'TEST-BOLSTER',qty:99}]});
    must(!preflightFailure.ok&&v2DispatchRows_(ss).length===beforeCombinedDispatchCount,
      'failed preflight writes no dispatch item');
    const batchReq={action:'dispatchBatchConfirm',requestId:'combined-1',
      soNo:'SO-PILOT-COMBINED-01',sjNo:'SJ-COMBINED-1',staffId:'OWNER',
      items:[{itemCode:'TEST-PILLOW',qty:1},{itemCode:'TEST-BOLSTER',qty:1}]};
    v2Sheet_(ss,'Stock Movements').failAtRow=
      v2Sheet_(ss,'Stock Movements').getLastRow()+2;
    const interruptedBatch=v2OwnerApi(batchReq);
    must(!interruptedBatch.ok&&/INJECTED/.test(interruptedBatch.message),
      'second-item write failure detected');
    must(v2Rows_(v2Sheet_(ss,'Invoices'),15).length===beforeCombinedInvoiceCount,
      'no invoice issued for half-completed batch');
    must(v2Rows_(v2Sheet_(ss,'Stock Movements'),12).length===beforeCombinedMovementCount+1,
      'first item is posted exactly once before interruption');
    const retryCombined=v2OwnerApi(batchReq);
    must(retryCombined.ok&&retryCombined.items.length===2&&
      retryCombined.items[0].duplicate&&retryCombined.items[1].duplicate===false&&
      retryCombined.soRemaining===0,
      'retry recovers second item without dispatching the first again');
    must(v2DispatchRows_(ss).length===beforeCombinedDispatchCount+2,
      'one SJ recorded as two distinct line rows');
    must(v2Rows_(v2Sheet_(ss,'Stock Movements'),12).length===beforeCombinedMovementCount+2,
      'one stock movement for each item, no duplicate');
    const batchInvoices=v2OwnerApi({action:'invoiceSnapshot'}).invoices
      .filter(i=>i.soNo==='SO-PILOT-COMBINED-01');
    must(batchInvoices.length===1&&batchInvoices[0].grandTotal===128000&&
      batchInvoices[0].lines.length===2&&!batchInvoices[0].requiresReview,
      'one final Rp128000 invoice from multi-item single SJ');
    must(v2Rows_(v2Sheet_(ss,'Cash Book'),12).length===beforeCombinedCashCount,
      'multi-item dispatch does not post customer money');
    const repeatCombined=v2OwnerApi(batchReq);
    must(repeatCombined.ok&&repeatCombined.duplicate&&
      v2DispatchRows_(ss).length===beforeCombinedDispatchCount+2&&
      v2Rows_(v2Sheet_(ss,'Invoices'),15).length===beforeCombinedInvoiceCount+1,
      'replayed full batch creates no new dispatch or invoice');
    const tampered=v2OwnerApi({...batchReq,
      items:[{itemCode:'TEST-PILLOW',qty:1},{itemCode:'TEST-BOLSTER',qty:2}]});
    must(!tampered.ok&&/Batch request ID reused/.test(tampered.message),
      'changed payload rejected for existing batch request ID');
    const wrongSJ=v2OwnerApi({...batchReq,requestId:'combined-2'});
    must(!wrongSJ.ok&&/Surat Jalan number already used/.test(wrongSJ.message),
      'SJ cannot be silently reused by another batch');


    // Two SJs for the same two-item SO, both carrying partial quantities.
    const twoStageSO=v2OwnerApi({action:'saveSO',requestId:'batch-two-stage-so',
      soNo:'SO-PILOT-BATCH-PARTIAL',customer:'FICTIONAL TWO-STAGE CUSTOMER',
      status:'Confirmed',orderDate:'2026-12-01',
      items:[{itemCode:'TEST-PILLOW',qty:2,price:50000,adjustment:0},
        {itemCode:'TEST-BOLSTER',qty:2,price:75000,adjustment:0}],shipping:0,other:0});
    must(twoStageSO.ok,'two-stage multi-item SO created');
    const stage1=v2OwnerApi({action:'dispatchBatchConfirm',requestId:'batch-stage-a',
      staffId:'OWNER',soNo:'SO-PILOT-BATCH-PARTIAL',sjNo:'SJ-PILOT-STAGE-A',
      items:[{itemCode:'TEST-PILLOW',qty:1},{itemCode:'TEST-BOLSTER',qty:1}]});
    must(stage1.ok&&stage1.items.length===2&&stage1.soRemaining===2,
      'first SJ ships both item types partially and preserves remaining SO balance');
    must(!v2OwnerApi({action:'invoiceSnapshot'}).invoices.some(i=>i.soNo==='SO-PILOT-BATCH-PARTIAL'),
      'no invoice after partially filled multi-item batch');
    const stage2=v2OwnerApi({action:'dispatchBatchConfirm',requestId:'batch-stage-b',
      staffId:'OWNER',soNo:'SO-PILOT-BATCH-PARTIAL',sjNo:'SJ-PILOT-STAGE-B',
      items:[{itemCode:'TEST-PILLOW',qty:1},{itemCode:'TEST-BOLSTER',qty:1}]});
    must(stage2.ok&&stage2.soRemaining===0&&
      v2OwnerApi({action:'invoiceSnapshot'}).invoices.filter(i=>i.soNo==='SO-PILOT-BATCH-PARTIAL').length===1,
      'second SJ closes remaining items and issues a single invoice');
    inv=v2OwnerApi({action:'invoiceSnapshot'});
    must(inv.invoices.length===5,'one invoice per completed batch SO, no early invoices');


    // Editing an existing SO may add another custom size to the SAME code.
    const pendingOne=v2OwnerApi({action:'saveSO',requestId:'custom-pending-one',
      soNo:'SO-TEST-ADD-SIZE',customer:'FICTIONAL ADD SIZE',status:'Pending',
      orderDate:'2026-12-01',items:[{itemCode:'TEST-PILLOW',qty:1,price:120000,
      adjustment:0,notes:'70X50CM'}],shipping:0,other:0});
    must(pendingOne.ok,'single custom-size line saved on a pending SO');
    const pendingBefore=v2OwnerApi({action:'soSnapshot'}).orders.find(o=>o.no==='SO-TEST-ADD-SIZE');
    const addedSize=v2OwnerApi({action:'saveSO',requestId:'custom-pending-second',
      soId:pendingBefore.id,expectedRevision:pendingBefore.revision,
      soNo:'SO-TEST-ADD-SIZE',customer:'FICTIONAL ADD SIZE',status:'Pending',
      orderDate:'2026-12-01',items:[
        {lineId:pendingBefore.items[0].id,itemCode:'TEST-PILLOW',
          qty:1,price:120000,adjustment:0,notes:'70X50CM'},
        {itemCode:'TEST-PILLOW',qty:2,price:140000,adjustment:0,notes:'75X50CM'}
      ],shipping:0,other:0});
    must(addedSize.ok,'adding new size to existing SO does not overwrite first line');
    const pendingAfter=v2OwnerApi({action:'soSnapshot'}).orders.find(o=>o.no==='SO-TEST-ADD-SIZE');
    must(pendingAfter.items.length===2&&pendingAfter.items[0].id===pendingBefore.items[0].id&&
      pendingAfter.items[1].id!==pendingAfter.items[0].id&&pendingAfter.grandTotal===400000,
      'both sizes survive SO edit with separate prices and line IDs');

    // Custom products: the SAME catalog code is valid in two SO lines
    // with DIFFERENT sizes, prices and notes. Dispatch tracks SO Line ID.
    inventory.appendRow(['TEST-CUSTOM-MATTRESS','Test Custom Mattress','Finished Goods','pc',0,'YES','']);
    inventory.appendRow(['TEST-CUSTOM-PAD','Test Custom Pad','Finished Goods','pc',0,'YES','']);
    must(v2StockIn_({itemCode:'TEST-CUSTOM-MATTRESS',qty:2,staffId:'TEST',
      requestId:'custom-mattress-first-two'}).stockAfter===2,'two custom mattresses packed');
    must(v2StockIn_({itemCode:'TEST-CUSTOM-PAD',qty:3,staffId:'TEST',
      requestId:'custom-pad-three'}).stockAfter===3,'three custom pads packed');
    const customLines=[
      {itemCode:'TEST-CUSTOM-MATTRESS',qty:2,price:7200000,adjustment:-300000,
        adjustmentReason:'Customer discount',notes:'200X200X30CM'},
      {itemCode:'TEST-CUSTOM-MATTRESS',qty:1,price:6500000,adjustment:0,notes:'180X200X30CM'},
      {itemCode:'TEST-CUSTOM-PAD',qty:2,price:580000,adjustment:0,notes:'200X200CM'},
      {itemCode:'TEST-CUSTOM-PAD',qty:1,price:550000,adjustment:0,notes:'180X200CM'}
    ];
    const customSOReq={action:'saveSO',requestId:'custom-size-so',
      soNo:'SO-TEST-CUSTOM-SIZES',customer:'FICTIONAL SIZE ORDER',
      status:'Confirmed',orderDate:'2026-12-01',items:customLines,shipping:0,other:0};
    const customSO=v2OwnerApi(customSOReq);
    must(customSO.ok&&customSO.grandTotal===22310000,'four custom-size SO lines total Rp22,310,000');
    const customBefore=v2OwnerApi({action:'soSnapshot'}).orders
      .find(o=>o.no==='SO-TEST-CUSTOM-SIZES');
    must(customBefore&&customBefore.items.length===4&&
      new Set(customBefore.items.map(l=>l.id)).size===4&&
      customBefore.items.filter(l=>l.itemCode==='TEST-CUSTOM-MATTRESS').length===2,
      'each custom size has an independent persistent SO line ID');
    const duplicateSpec=v2OwnerApi({...customSOReq,requestId:'custom-duplicate-bad',
      soNo:'SO-TEST-CUSTOM-BAD',
      items:[customLines[0],{...customLines[1],notes:'200X200X30CM'}]});
    must(!duplicateSpec.ok&&/specification repeated|same specification/i.test(duplicateSpec.message),
      'same catalog code and same size must be combined, not duplicated');
    const customEdit=v2OwnerApi({...customSOReq,requestId:'custom-size-edit',
      soId:customBefore.id,expectedRevision:customBefore.revision,
      items:customBefore.items.slice().reverse().map(l=>({
        lineId:l.id,itemCode:l.itemCode,qty:l.qty,price:l.price,notes:l.notes,
        adjustment:l.adjustment,adjustmentReason:l.adjustmentReason
      }))});
    must(customEdit.ok,'editing and reordering custom sizes preserves four separate lines');
    const customEdited=v2OwnerApi({action:'soSnapshot'}).orders
      .find(o=>o.no==='SO-TEST-CUSTOM-SIZES');
    must(new Set(customEdited.items.map(l=>l.id)).size===4&&
      customEdited.items.every(l=>customBefore.items.some(p=>p.id===l.id&&p.notes===l.notes)),
      'SO line IDs and specifications survive edit and reorder');
    const customLookup=v2OwnerApi({action:'dispatchLookup',soNo:'SO-TEST-CUSTOM-SIZES'});
    must(customLookup.ok&&customLookup.items.length===4&&
      customLookup.items.every(l=>l.soLineId&&l.remaining===l.ordered),
      'dispatch presents all four custom specifications independently');
    const mat200=customLookup.items.find(l=>l.notes==='200X200X30CM'),
      mat180=customLookup.items.find(l=>l.notes==='180X200X30CM'),
      pad200=customLookup.items.find(l=>l.notes==='200X200CM'),
      pad180=customLookup.items.find(l=>l.notes==='180X200CM');
    must(mat200&&mat180&&pad200&&pad180,'all variants visible');
    must(v2Reservations_(ss,v2AllDispatchStats_(ss)).total.get('TEST-CUSTOM-MATTRESS')===3,
      'reservation counts three mattresses, not six');
    const customStartCount=v2DispatchRows_(ss).length;
    const tooMuchTogether=v2OwnerApi({action:'dispatchBatchConfirm',
      requestId:'custom-overstock-test',soNo:'SO-TEST-CUSTOM-SIZES',
      sjNo:'SJ-TEST-CUSTOM-OVER',staffId:'OWNER',items:[
        {soLineId:mat200.soLineId,itemCode:mat200.itemCode,qty:2},
        {soLineId:mat180.soLineId,itemCode:mat180.itemCode,qty:1}
      ]});
    must(!tooMuchTogether.ok&&/Insufficient physical stock for all sizes/.test(tooMuchTogether.message)&&
      v2DispatchRows_(ss).length===customStartCount,
      'combined stock preflight blocks two sizes consuming the same 2 units twice');
    must(v2StockIn_({itemCode:'TEST-CUSTOM-MATTRESS',qty:1,staffId:'TEST',
      requestId:'custom-mattress-third'}).stockAfter===3,'third mattress packed');
    const customFirst={action:'dispatchBatchConfirm',requestId:'custom-size-sj-1',
      soNo:'SO-TEST-CUSTOM-SIZES',sjNo:'SJ-TEST-CUSTOM-1',staffId:'OWNER',
      items:[
        {itemCode:mat200.itemCode,soLineId:mat200.soLineId,qty:1},
        {itemCode:mat180.itemCode,soLineId:mat180.soLineId,qty:1},
        {itemCode:pad200.itemCode,soLineId:pad200.soLineId,qty:1},
        {itemCode:pad180.itemCode,soLineId:pad180.soLineId,qty:1}
      ]};
    const c1=v2OwnerApi(customFirst);
    must(c1.ok&&c1.soRemaining===2,'first multi-size SJ ships two mattress sizes plus pads');
    const afterCustomFirst=v2OwnerApi({action:'dispatchLookup',soNo:'SO-TEST-CUSTOM-SIZES'});
    must(afterCustomFirst.items.find(l=>l.soLineId===mat200.soLineId).remaining===1&&
      afterCustomFirst.items.find(l=>l.soLineId===mat180.soLineId).remaining===0&&
      afterCustomFirst.items.find(l=>l.soLineId===pad200.soLineId).remaining===1&&
      afterCustomFirst.items.find(l=>l.soLineId===pad180.soLineId).remaining===0,
      'first SJ updates each custom-size line independently');
    must(!v2OwnerApi({action:'invoiceSnapshot'}).invoices.some(i=>i.soNo==='SO-TEST-CUSTOM-SIZES'),
      'first partially fulfilled custom-size SJ does not invoice');
    const customSecond={action:'dispatchBatchConfirm',requestId:'custom-size-sj-2',
      soNo:'SO-TEST-CUSTOM-SIZES',sjNo:'SJ-TEST-CUSTOM-2',staffId:'OWNER',
      items:[
        {itemCode:mat200.itemCode,soLineId:mat200.soLineId,qty:1},
        {itemCode:pad200.itemCode,soLineId:pad200.soLineId,qty:1}
      ]};
    const c2=v2OwnerApi(customSecond);
    must(c2.ok&&c2.soRemaining===0,'final custom-size SJ completes exact outstanding lines');
    const customInv=v2OwnerApi({action:'invoiceSnapshot'}).invoices.filter(i=>i.soNo==='SO-TEST-CUSTOM-SIZES');
    must(customInv.length===1&&customInv[0].grandTotal===22310000&&
      customInv[0].lines.length===4&&
      customInv[0].lines.some(l=>l.notes==='200X200X30CM'&&l.price===7200000)&&
      customInv[0].lines.some(l=>l.notes==='180X200X30CM'&&l.price===6500000),
      'one final invoice preserves both custom mattress sizes and their distinct prices');
    const retryCustom=v2OwnerApi(customSecond);
    must(retryCustom.ok&&retryCustom.duplicate&&
      v2OwnerApi({action:'invoiceSnapshot'}).invoices.filter(i=>i.soNo==='SO-TEST-CUSTOM-SIZES').length===1&&
      v2DispatchRows_(ss).length===customStartCount+6,
      'exact same custom-size SJ retry never duplicates stock or invoice');
    const overline=v2OwnerApi({...customSecond,requestId:'custom-extra-sj',
      sjNo:'SJ-TEST-CUSTOM-EXTRA'});
    must(!overline.ok,'cannot dispatch already fulfilled custom line');
    inv=v2OwnerApi({action:'invoiceSnapshot'});
    must(inv.invoices.length===6,'six completed fictional invoices including custom-size SO');
    must(v2Sheet_(ss,'Purchasing').getParent().getId()===V2_SPLIT_BOOK_IDS.purchasing,'purchase routing');
    must(v2Sheet_(ss,'Cash Book').getParent().getId()===V2_SPLIT_BOOK_IDS.finance,'cash routing');
    must(v2Sheet_(ss,'Dispatches').getParent().getId()===V2_SPLIT_BOOK_IDS.sales,'dispatch routing');
    must(v2Sheet_(ss,'Stock Movements').getParent().getId()===V2_SPLIT_BOOK_IDS.inventory,'stock routing');
    const healthy=v2OwnerApi({action:'pilotAuditSnapshot'});
    must(healthy.ok&&healthy.readyForMonthClose&&healthy.issues.length===0,
      'read-only pilot audit should pass: '+JSON.stringify(healthy.issues));
    const lastCash=v2Sheet_(ss,'Cash Book').rows.pop();
    const detected=v2OwnerApi({action:'pilotAuditSnapshot'});
    must(!detected.ok&&detected.issues.some(i=>i.code==='MISSING_CASH'),
      'pilot audit detects missing cross-book Cash Book entry');
    v2Sheet_(ss,'Cash Book').rows.push(lastCash);
    const restored=v2OwnerApi({action:'pilotAuditSnapshot'});
    must(restored.ok&&restored.issues.length===0,
      'audit clears after the missing cash entry is restored');
    inventory.appendRow(['T-PACK','Bag','Packaging','pc',0,'YES']);
    const pack={action:'savePurchase',requestId:'catalog-buy',supplier:'TEST',invoice:'catalog',itemCode:'T-PACK',stockQty:2,invoiceDate:'2026-12-01'};
    must(v2OwnerApi(pack).ok,'active packaging purchase');
    const bad=v2OwnerApi({...pack,requestId:'wrong-type',itemCode:'TEST-PILLOW'});
    must(!bad.ok,'purchasing rejects finished product');
    const catOrder={action:'saveSO',requestId:'cat-so',customer:'TEST',soNo:'CATALOG-SO',orderDate:'2026-12-01',items:[{itemCode:'TEST-PILLOW',qty:1,price:200}]};
    must(!v2OwnerApi({...catOrder,items:[{itemCode:'T-PACK',qty:1,price:100}]}).ok,'SO rejects packaging');
    const created=v2OwnerApi(catOrder),record=created.orders.find(o=>o.id===created.soId);
    const masterIndex=inventory.rows.findIndex(r=>r[0]==='TEST-PILLOW');
    inventory.rows[masterIndex][5]='NO';
    must(!v2OwnerApi({...catOrder,requestId:'cat-new',soNo:'CAT-NEW'}).ok,'inactive new SO blocked');
    must(v2OwnerApi({...catOrder,soId:record.id,requestId:'cat-edit',expectedRevision:record.revision,
      items:[{...catOrder.items[0],lineId:record.items[0].id}]}).ok,'inactive original SO line editable');
    inventory.rows[masterIndex][5]='YES';
    const savedPack=v2OwnerApi(pack);
    const oldPack=savedPack.purchases.find(p=>p.itemCode==='T-PACK');
    inventory.rows.find(r=>r[0]==='T-PACK')[5]='NO';
    must(v2OwnerApi({...pack,requestId:'cat-edit-pack',purchaseId:oldPack.id,notes:'edited'}).ok,'inactive purchase editable');
    must(!v2OwnerApi({...pack,requestId:'cat-new-pack',invoice:'new-pack'}).ok,'inactive new purchase blocked');

    {
      inventory.appendRow(['M-ROLL','Fabric test','Raw Material','m',0,'YES','','roll']);
      for(const [qty,doc,id] of [[10,'M1','rm1'],[12,'M1','rm2'],[20,'OTHER','rm3']])
        v2StockIn_({itemCode:'M-ROLL',qty,staffId:'TEST',supplierDoc:doc,requestId:id});
      const moves=()=>v2Rows_(v2Sheet_(v2Open_(),'Stock Movements'),12).length;
      const baseline=moves(),line=(lineId,supplierQty,stockQty,unitCost)=>({lineId,itemCode:'M-ROLL',supplierUnit:'roll',supplierQty,stockQty,unitCost});
      const mb={action:'saveInvoicePurchase',requestId:'m-save',invoiceDate:'2026-12-01',invoice:'M1',supplier:'MULTI',terms:'30 days',dueDate:'2026-12-31',lines:[line('one',2,15,100),line('two',1,10,90)]};
      const saved=v2OwnerApi(mb);must(saved.ok,'multi item save '+saved.message);
      const read=()=>v2OwnerData_(v2Open_()).purchases.find(p=>p.id===saved.purchaseId);
      const first=read();must(first.invoiceAmount===290&&first.lines[0].allocations.length===2&&first.lines[1].matchedQty===7,'split receipts and independent units');
      must(v2OwnerApi(mb).duplicate&&!v2OwnerApi({...mb,requestId:'m-other'}).ok,'retries and duplicate reference');
      const receipt=v2OwnerData_(v2Open_()).receipts.find(r=>r.supplierDoc==='OTHER');
      const correction={...mb,purchaseId:saved.purchaseId,requestId:'m-edit',revision:1,lines:[mb.lines[0],{...mb.lines[1],manualOverride:true,receiptIds:[receipt.id]}]};
      must(v2OwnerApi(correction).ok&&read().status==='MATCHED','manual line matching');
      must(JSON.stringify(first.lines[0])===JSON.stringify(read().lines[0]),'preserve other line');
      const bills=()=>v2SupplierBills_(v2Open_()).filter(b=>b.supplier==='MULTI');
      must(bills().length===1&&bills()[0].total===290&&bills()[0].dueDate==='2026-12-31','invoice level AP');
      must(v2OwnerApi({...supReq,requestId:'m-pay',supplier:'MULTI',amount:200,allocations:[{key:bills()[0].key,amount:200}]}).ok&&bills()[0].outstanding===90,'partial supplier payment');
      must(!v2OwnerApi({...correction,revision:2,requestId:'m-low',lines:[mb.lines[1]]}).ok,'reject invoice below allocated payments');
      must(!v2OwnerApi({...correction,requestId:'m-stale'}).ok,'reject stale edit');
      const interrupted={...mb,invoice:'M2',requestId:'m-interrupt',lines:[line('only',1,5,10)]};
      v2Sheet_(v2Open_(),'Purchase Save Requests').failNext=true;
      must(!v2OwnerApi(interrupted).ok&&v2OwnerApi(interrupted).duplicate,'recover interrupted single-item save');
      inventory.appendRow(['M-BAG','Bag','Packaging','pc',0,'YES','','pack']);
      const distinct={...mb,requestId:'m-distinct',invoice:'M3',lines:[line('fabric',3,120,400),{...line('bags',2,48,75),itemCode:'M-BAG',supplierUnit:'pack'}]};
      const two=v2OwnerApi(distinct);must(two.ok,'two distinct purchased items');
      const mixed=v2OwnerData_(v2Open_()).purchases.find(p=>p.id===two.purchaseId);
      must(mixed.lines[1].stockUnit==='pc'&&mixed.invoiceAmount===1350&&mixed.status==='PENDING MATCHING','pack and roll quantities are independent');
      const finish={...supReq,supplier:'MULTI',amount:90,requestId:'m-final',allocations:[{key:bills().find(b=>b.invoice==='M1').key,amount:90}]};
      must(v2OwnerApi(finish).ok&&bills().find(b=>b.invoice==='M1').outstanding===0,'settle remaining balance');
      inventory.appendRow(['HCSSP01','Dacron','Raw Material','ball',0,'YES','','kg']);
      inventory.appendRow(['PEKM03','Padding','Raw Material','roll',0,'YES','','kg']);
      const unitMoves=moves();
      v2StockIn_({itemCode:'HCSSP01',qty:4,staffId:'TEST',supplierDoc:'U1',requestId:'unit-receipt'});
      const invoice={...mb,requestId:'unit-save',invoice:'U1',lines:[
        {...line('dacron',150,10,22000),itemCode:'HCSSP01',supplierUnit:'kg',stockUnit:'ball'},
        {...line('padding',15.7,1,40000),itemCode:'PEKM03',supplierUnit:'kg',stockUnit:'roll',adjustmentMinus:1000}]};
      const us=v2OwnerApi(invoice);must(us.ok,'purchase with independent units');
      const getUnit=()=>v2OwnerData_(v2Open_()).purchases.find(p=>p.id===us.purchaseId);
      must(getUnit().invoiceAmount===3927000&&getUnit().lines[0].matchedQty===4&&getUnit().lines[1].stockUnit==='roll','purchase pricing, adjustments and partial ball receipt');
      const change={...invoice,purchaseId:us.purchaseId,revision:1,requestId:'unit-edit',lines:[{...invoice.lines[0],stockUnit:'pack',stockQty:3},invoice.lines[1]]};
      must(v2OwnerApi(change).ok&&getUnit().lines[0].matchedQty===0&&getUnit().lines[0].stockUnit==='pack'&&getUnit().invoiceAmount===3927000,'editing production units prevents cross-unit matches');
      must(v2OwnerApi(change).duplicate&&v2SupplierBills_(v2Open_()).filter(b=>b.invoice==='U1').length===1,'single payable and duplicate protection');
      must(moves()===unitMoves+1,'only physical receipt increased stock');
      must(unitMoves===baseline,'purchasing leaves movements unchanged');
    }

    {
      const issued=customInv[0], refs=issued.deliveryReferences;
      must(refs.length===2&&refs.includes(customFirst.sjNo)&&refs.includes(customSecond.sjNo),'both contributing SJs frozen at issuance');
      must(issued.customer===customEdited.customer&&issued.lines.every(l=>customEdited.items.some(i=>
        i.id===l.id&&i.itemCode===l.itemCode&&i.notes===l.notes&&i.qty===l.qty&&i.price===l.price&&i.adjustment===l.adjustment)),'invoice preserves order header and every variant');
      const d=v2AllDispatchStats_(ss).dispatches.find(d=>d.sjNo===customSecond.sjNo&&d.itemCode===mat200.itemCode);
      const fix={action:'dispatchCorrect',requestId:'reverse-custom',dispatchId:d.id,qty:d.net,reason:'Fixture full line reversal',staffId:'OWNER'};
      const beforeStock=v2Stock_(ss,v2FindItem_(ss,d.itemCode));
      const undo=v2OwnerApi(fix);
      must(undo.ok&&undo.stockAfter===beforeStock+d.net&&undo.dispatchRemaining===0,'full line reversal restores exact stock');
      must(v2OwnerApi(fix).duplicate&&!v2OwnerApi({...fix,requestId:'over-reverse'}).ok,'retry and over-reversal guard');
      must(v2OwnerApi({action:'invoiceSnapshot'}).invoices.find(i=>i.id===issued.id).requiresReview,'corrected final delivery flags immutable invoice');
      const other=v2OwnerApi({action:'saveSO',requestId:'reserve-two',customer:'TEST',soNo:'RESERVE-TWO',status:'Confirmed',orderDate:'2026-12-01',items:[{itemCode:d.itemCode,qty:1,price:100}]});
      must(other.ok,'second confirmed SO');
      const outstanding=v2OwnerApi({action:'dispatchLookup',soNo:customSecond.soNo}).items.find(l=>l.soLineId===d.soLineId);
      must(outstanding.remaining===d.net&&outstanding.reserved===d.net+1&&outstanding.dispatchable===0,'reserve restored stock across competing confirmed orders');
    }

    {
      inventory.appendRow(['HIST-PILLOW','Historical Pillow','Finished Goods','pc',20,'YES']);
      const histSO=(no,qty)=>v2OwnerApi({action:'saveSO',requestId:no,soNo:no,customer:'TEST HISTORY',status:'Confirmed',orderDate:'2026-12-01',items:[{itemCode:'HIST-PILLOW',qty,price:125}]});
      const h=histSO('HISTORY-ONE',6),o=h.orders.find(o=>o.id===h.soId),l=o.items[0];
      const portion=qty=>[{soId:o.id,no:o.no,revision:o.revision,lines:[{id:l.id,code:l.itemCode,qty}]}];
      const protectedRows=()=>JSON.stringify(Object.keys(V2_SPLIT_SHEET_GROUPS).filter(n=>n!=='SO Changes').map(n=>v2Rows_(v2Sheet_(ss,n),30)));
      const before=protectedRows();
      const record=(key,qty)=>v2RecordHistoricalDelivery_(ss,key,portion(qty),'Pre-go-live delivery');
      must(record('first',2).recorded===1&&record('first',2).recorded===0,'partial reconciliation and idempotency');
      must(v2DispatchChoices_(ss).orders.find(r=>r.no===o.no).remainingQty===4,'partial reconciliation retains remainder');
      let rejected=false;try{record('too-many',5)}catch(e){rejected=true}must(rejected,'reject historical overfulfillment');
      must(record('second',4).recorded===1&&!v2DispatchChoices_(ss).orders.some(r=>r.no===o.no),'completed historical SO absent from dispatch');
      must(protectedRows()===before,'all stock and financial registers identical');
      must(!v2Reservations_(ss,v2AllDispatchStats_(ss)).total.get('HIST-PILLOW'),'historical reservation released');
      must(!v2InvoiceSnapshot_(ss).orders.find(r=>r.soId===o.id).full,'historical completion does not queue an automatic invoice');
      const fresh=histSO('HISTORY-NEW',2);
      must(v2Reservations_(ss,v2AllDispatchStats_(ss)).total.get('HIST-PILLOW')===2,'new confirmed order reserves normally');
      const rq={action:'dispatchBatchConfirm',requestId:'hist-future',soNo:'HISTORY-NEW',sjNo:'SJ-HIST-NEW',staffId:'OWNER',items:[{itemCode:'HIST-PILLOW',soLineId:fresh.orders.find(x=>x.id===fresh.soId).items[0].id,qty:2}]};
      must(v2OwnerApi(rq).ok&&v2OwnerApi(rq).ok&&v2Stock_(ss,v2FindItem_(ss,'HIST-PILLOW'))===18,'future dispatch deducts exactly once');
    }

    {
      const credential='ab'.repeat(32),fingerprint=v2Hash_(credential).slice(0,32);
      const lookup={action:'itemLookup',deviceToken:credential,itemCode:'TEST-DACRON'};
      must(!v2StaffApi(lookup).ok,'unregistered browser denied');
      const ownerIdentity=Session.getActiveUser;Session.getActiveUser=()=>({getEmail:()=>''});
      let denied=false;try{v2ManageStaffDevice({action:'activate',fingerprint})}catch(e){denied=true}
      must(denied,'only owner may activate a tablet');Session.getActiveUser=ownerIdentity;
      must(v2ManageStaffDevice({action:'activate',fingerprint}).active,'first activation');
      must(v2StaffApi(lookup).ok&&!v2StaffApi({...lookup,deviceToken:fingerprint}).ok,'credential required even with public pairing ID');
      const receipt={...lookup,action:'stockIn',staffId:'TEST',requestId:'paired-in',qty:3,supplierDoc:'PAIRED-GR'};
      const entered=v2StaffApi(receipt);must(entered.ok&&v2StaffApi(receipt).duplicate,'lost reply retry does not duplicate receipt');
      must(v2StaffApi({...receipt,action:'stockOut',requestId:'paired-out',supplierDoc:'',qty:1}).ok,'paired tablet material usage');
      v2ManageStaffDevice({action:'revoke'});
      must(!v2StaffApi(lookup).ok&&!v2StaffApi(receipt).ok,'revoked tablet cannot look up or submit');
    }
    {
      const period='2026-12', snapshot=()=>v2FinanceSnapshot_(ss,period);
      const before=snapshot(), old=before.expenses[0];
      must(before.operatingExpenses===15000,'existing utility payment');
      const payment={action:'recordExpense',expenseDate:'2026-12-08',period,accountId:'DEMO-CASH',description:'Fixture',amount:100};
      const other='OTHER_CASH_OUTFLOW',nonop='NON_OPERATING_EXPENSE';
      const line=(category,type,amount=100)=>({category,type,amount});
      const send=(requestId,...splits)=>v2OwnerApi({...payment,requestId,splits});
      for(const code of ['DRAW','PRINCIPAL','ASSET']){
        const result=send('pay-'+code,line(code,other));
        must(result.ok&&result.totalExpenses===15000,code+' excluded from expenses '+result.message);
      }
      must(!send('wrong-type',line('DRAW','OPERATING_EXPENSE')).ok,'reject incorrect classification');
      must(!send('bad-split',line('INTEREST',nonop,99)).ok,'reject unbalanced split');
      const interest=send('pay-interest',line('INTEREST',nonop));
      must(interest.nonOperatingExpenses===100,'interest expense');
      const mixed=[line('INTEREST',nonop,25),line('PRINCIPAL',other,75)];
      v2Sheet_(ss,'Expense Events').failNext=true;
      must(!send('pay-mixed',...mixed).ok,'interrupt after cash write');
      const paid=send('pay-mixed',...mixed);
      must(paid.duplicate&&paid.periodOut-before.periodOut===500&&paid.otherOutflows===375&&paid.totalExpenses===15125,'mixed retry');
      must(paid.byCategory.reduce((sum,c)=>sum+c.total,0)===15500,'category reconciliation');
      must(JSON.stringify(paid.expenses.find(e=>e.id===old.id))===JSON.stringify(old),'preserve earlier expense');
      const edit={action:'reclassifyExpense',requestId:'edit-interest',expenseId:interest.expenseId,expectedRevision:1,splits:[line('DRAW',other)],reason:'Correction',period};
      must(v2OwnerApi(edit).totalExpenses===15025&&v2OwnerApi(edit).duplicate&&snapshot().periodOut===paid.periodOut,'audited correction');
      const cancel={action:'voidExpense',requestId:'void-mixed',expenseId:paid.expenseId,reason:'Correction',period};
      must(v2OwnerApi(cancel).otherOutflows===400&&v2OwnerApi(cancel).duplicate&&snapshot().periodIn===before.periodIn&&snapshot().periodOut-before.periodOut===400&&v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(r=>r[7]===paid.expenseId&&r[6]==='EXPENSE_VOID').length===1,'single reversal');
      const moved=v2OwnerApi({action:'transferAccounts',requestId:'transfer-funds',period,transferDate:'2026-12-08',fromAccount:'DEMO-CASH',toAccount:'DEMO-BANK-A',amount:50});
      must(moved.transferTotal===50&&moved.netMovement===before.netMovement-400&&moved.totalExpenses===15000,'balanced transfer');
    }
    {
      const period='2026-12';
      const summary=()=>v2FinanceSnapshot_(ss,period);
      const start=summary();
      const record=(category,direction='OUT',extra={})=>v2OwnerApi({
        action:'recordExpense',requestId:'occ-'+category,description:'Fixture',expenseDate:'2026-12-12',
        amount:200,accountId:'DEMO-CASH',period,direction,splits:[{category,amount:200}],...extra
      });
      for(const code of ['WAGES','POWER','INTERNET','TRAVEL','DELIVERY']){
        must(record(code).ok,'daily transaction '+code);
      }
      must(record('CAPEX').capitalExpenditure===200&&summary().totalExpenses===start.totalExpenses+1000,'capital spending');
      must(!record('RECEIPT','OUT').ok&&!record('WAGES','IN',{requestId:'wrong-in'}).ok,'direction restrictions');
      must(!record('RECEIPT','IN',{reference:'customer-pay-1'}).ok&&!record('OTHER','OUT',{reference:'supplier-pay-1'}).ok,'generated references blocked');
      const income={transactionType:'NON_SALES',splits:[]};
      const receipt=record('RECEIPT','IN',income);
      must(receipt.otherIncome===200&&record('RECEIPT','IN',income).duplicate,'receipt retry');
      must(!v2OwnerApi({action:'reclassifyExpense',expenseId:receipt.expenseId,requestId:'cross-dir',reason:'test',expectedRevision:1,splits:[{category:'WAGES',amount:200}]}).ok,'cannot change direction');
      const undo={action:'voidExpense',period,expenseId:receipt.expenseId,reason:'error',requestId:'undo-receipt'};
      must(v2OwnerApi(undo).ok&&v2OwnerApi(undo).duplicate&&summary().periodIn===start.periodIn,'void excludes both sides');
      const report=record('RECEIPT','IN',{...income,requestId:'new-receipt'});
      must(report.customerPayments>0&&report.supplierPayments>0,'automatic payment sources');
      must(report.periodIn===report.customerPayments+report.otherIncome,'money in reconciles');
      must(report.periodOut===report.supplierPayments+report.totalExpenses+report.otherOutflows+report.capitalExpenditure,'money out reconciles');
      must(report.accounts.reduce((n,a)=>n+a.periodIn-a.periodOut,0)===report.netMovement,'account reconciliation');
      must(!report.openingBalanceKnown&&report.cash.every(c=>c.balance===undefined),'no invented balances');
      const account=v2Sheet_(ss,'Payment Accounts').rows.find(r=>r[0]==='DEMO-CASH');
      account.splice(4,3,'2026-12-01',50000,'VERIFIED');
      const balance=summary().cash.find(c=>c.accountId==='DEMO-CASH').balance;
      const activity=report.accounts.find(a=>a.id==='DEMO-CASH');
      must(balance===50000+activity.periodIn-activity.periodOut,'verified opening balance');
    }
    {
      const period='2027-01',date='2027-01-04';
      const before=v2FinanceSnapshot_(ss,'2026-12');
      const invoke=body=>v2OwnerApi({...body,period});
      const transfer={action:'transferAccounts',transferDate:date,requestId:'bank-move',amount:10000000,fromAccount:'DEMO-BANK-A',toAccount:'DEMO-CASH'};
      must(!invoke({...transfer,toAccount:transfer.fromAccount}).ok,'same account rejected');
      const moved=invoke(transfer);
      must(moved.ok&&invoke(transfer).duplicate&&moved.periodIn===0&&moved.periodOut===0&&moved.totalExpenses===0&&moved.netMovement===0,'exclude transfer');
      must(moved.accounts.find(a=>a.id===transfer.fromAccount).periodOut===10000000&&moved.accounts.find(a=>a.id===transfer.toAccount).periodIn===10000000,'include both transfer legs by account');
      const other=(transactionType,extra={})=>invoke({action:'recordExpense',requestId:'other-'+transactionType,expenseDate:date,amount:100,description:'Fixture',accountId:'DEMO-CASH',transactionType,...extra});
      for(const type of ['CAPITAL','BORROW','BANK_INTEREST','PRIVE','REPAY','FIXED_ASSET','NON_SALES']){
        const saved=other(type);
        must(saved.ok&&other(type).duplicate,'automatic direction '+type+' '+saved.message);
      }
      const payment=before.refundable.find(x=>x.amount>=1000);
      const refund={supplierPaymentId:payment.id,reference:'return-1'};
      must(!other('SUPPLIER_REFUND').ok,'refund link required');
      const apBefore=JSON.stringify(v2SupplierBills_(ss));
      const result=other('SUPPLIER_REFUND',refund);
      must(result.ok&&result.refundTotal===100&&other('SUPPLIER_REFUND',refund).duplicate,'linked refund '+result.message);
      must(!other('SUPPLIER_REFUND',{...refund,requestId:'second-refund'}).ok,'duplicate refund reference');
      must(!other('SUPPLIER_REFUND',{...refund,requestId:'over-refund',reference:'return-2',amount:payment.amount}).ok,'cumulative refund cap');
      must(JSON.stringify(v2SupplierBills_(ss))===apBefore,'refund does not repost A/P');
      must(result.otherIncome===200&&result.periodIn===500&&result.periodOut===300&&result.totalExpenses===0,'exception totals');
      must(v2FinanceSnapshot_(ss,'2026-12').netMovement===before.netMovement,'cross month isolation');
      const expense=invoke({action:'recordExpense',expenseDate:date,requestId:'split-fee',amount:150,accountId:'DEMO-CASH',description:'Fixture',splits:[{category:'WAGES',amount:100},{category:'INTEREST',amount:50}]});
      must(expense.totalExpenses===150&&expense.nonOperatingExpenses===50,'expense split');
      const settlement={...customerReq,requestId:'settle-original',paymentType:'FULL',amount:120000,allocations:[{soNo:'SO-PILOT-01',amount:120000}]};
      const settled=invoke(settlement);
      must(settled.ok&&invoke(settlement).duplicate,'settle after DP '+settled.message);
      const linked=v2FinanceSnapshot_(ss,'2026-12').cash.filter(c=>c.documents.includes('SO-PILOT-01')&&c.sourceType==='CUSTOMER_PAYMENT');
      must(linked.reduce((n,c)=>n+c.amount,0)===200000,'DP and settlement linked');
      const cancel={action:'voidPayment',paymentId:settled.paymentId,requestId:'cancel-settlement',reason:'Fixture'};
      must(invoke(cancel).ok&&invoke(cancel).duplicate&&v2FinanceSnapshot_(ss,'2026-12').netMovement===before.netMovement,'payment cancellation propagates');
    }
    const financeAudit=v2OwnerApi({action:'pilotAuditSnapshot'});
    must(financeAudit.ok&&!financeAudit.issues.some(i=>i.module==='Finance'),'finance audit');
    return {ok:true,registeredTabs:pre.checked,invoiceCount:inv.invoices.length,
      cashEntries:v2Rows_(v2Sheet_(ss,'Cash Book'),12).length,
      finishedStock:v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW')),
      purchasedAmount:bill.total,originalReceivable:inv.invoices.find(x=>x.soNo==='SO-PILOT-01').dueNow,
      supplierOutstanding:supplierPayment.bills.find(x=>x.key===bill.key).outstanding,
      testCases:['external cash totals, exception types, refund limits, linked settlement and cancellation','OCC directions, categories, generated payment guards, verified running balances and monthly reconciliation','classified expenses, other outflows, balanced transfers, mixed retries, corrections and voids','catalog category restrictions and inactive historical SO/purchase edits','purchase/receipt','SO and stock','customer DP and Cash Book',
        'auto invoice','expense','supplier A/P payment','idempotent retry',
        'cross-book payment interruption recovery','dispatch/invoice interruption recovery','read-only reconciliation and missing-cash detection','adjustment reason persists and is required for new changes','owner dashboard routing and access restriction','SO dispatch picker filters pending/completed orders and excludes prices','three-stage multi-item partial dispatch, correct remaining stock, final-only invoice, idempotent retries','one SJ with multiple items, interrupted stock write recovery and tamper protection','two multi-item partial SJs trigger invoice only after final delivery','fast SO startup: single catalog read and lightweight payment account list','same-SKU custom-size SO lines, partial shipment, final invoice and combined-stock guard','adding a second size to an existing SO retains the original line']};
  `;
  return new Function('SpreadsheetApp','Utilities','Session','LockService','PropertiesService',
    'HtmlService','ContentService','Logger','ScriptApp',sourceCode+'\n'+suite)(SpreadsheetApp,Utilities,Session,LockService,PropertiesService,HtmlService,ContentService,Logger,ScriptApp);
}
