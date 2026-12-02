/* PADOVA V2 cross-workbook fixture test.
 * No internet, no Google authorization, no real Sheets writes.
 * runPadovaFourWorkbookPilot(sourceCode) takes the five Apps Script module
 * sources in order; executes them with four in-memory spreadsheet mocks.
 */
function runPadovaFourWorkbookPilot(sourceCode) {
  const check=(value,label)=>{if(!value)throw Error('FAIL: '+label)};
  const ids={
    sales:'1scW1W2eiNUsSB_XMyZ7MfSIW38ZTZV-Oy0ghjY-S0NI',
    inventory:'1Pc7C-1SdEbOMLAVWgPy00C1jPqnD0sVzApknj-zfq_U',
    purchasing:'1iwK40fRjOoZ4AyMEbc1hiT277R7eVVYqOLfyVrOJfo0',
    finance:'1rhsql3xnvGtnx3P5SGW9t8Q3CQc-d5J1nJF_5xPfRP8'
  };
  let uuid=0;
  class Sheet {
    constructor(name,parent){this.name=name;this.parent=parent;this.rows=[];this.failNext=false}
    getParent(){return this.parent}
    getLastRow(){return this.rows.length}
    appendRow(row){
      if(this.failNext){this.failNext=false;throw Error('INJECTED interruption in '+this.name)}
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
  const fakeDigest=s=>Array.from({length:32},(_,i)=>(((String(s).charCodeAt(i%Math.max(1,String(s).length))||0)+i*13)%127));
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
  const PropertiesService={getScriptProperties:()=>({getProperty(){return ''},setProperty(){}})};
  const HtmlService={createHtmlOutputFromFile:name=>({name,setTitle(){return this}}),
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
    return {ok:true,registeredTabs:pre.checked,invoiceCount:inv.invoices.length,
      cashEntries:v2Rows_(v2Sheet_(ss,'Cash Book'),12).length,
      finishedStock:v2Stock_(ss,v2FindItem_(ss,'TEST-PILLOW')),
      purchasedAmount:bill.total,originalReceivable:inv.invoices.find(x=>x.soNo==='SO-PILOT-01').dueNow,
      supplierOutstanding:supplierPayment.bills.find(x=>x.key===bill.key).outstanding,
      testCases:['purchase/receipt','SO and stock','customer DP and Cash Book',
        'auto invoice','expense','supplier A/P payment','idempotent retry',
        'cross-book payment interruption recovery','dispatch/invoice interruption recovery','read-only reconciliation and missing-cash detection','adjustment reason persists and is required for new changes','owner dashboard routing and access restriction','SO dispatch picker filters pending/completed orders and excludes prices']};
  `;
  return new Function('SpreadsheetApp','Utilities','Session','LockService','PropertiesService',
    'HtmlService','ContentService','Logger',sourceCode+'\n'+suite)(SpreadsheetApp,Utilities,Session,LockService,PropertiesService,HtmlService,ContentService,Logger);
}
