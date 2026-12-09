/** PADOVA V2 — owner-only supplier payments and Accounts Payable (TEST ONLY).
 * Purchase lines are the single source of invoiced obligations. This module
 * never changes stock or invents a payable when a purchase amount is missing.
 */
const V2_SUPPLIER_HEADER={
  'Supplier Payments':['Payment ID','Payment No','Client Request ID','Payment Date','Supplier','Amount','Account ID','Method','Reference','Notes','Status','Allocation Revision','Allocation Plan JSON','Recorded At','Recorded By','Payload Hash','Void Request ID','Void Reason','Reallocate Request ID','Reallocate Hash'],
  'Supplier Payment Allocations':['Allocation ID','Payment ID','Bill Key','Supplier','Supplier Invoice No','Amount','Revision','Recorded At'],
  'Supplier Payment Events':['Event ID','Client Request ID','Changed At','Subject ID','Action','Before JSON','After JSON','Reason','Changed By'],
  'Supplier Invoice Terms':['Bill Key','Supplier','Supplier Invoice No','Due Date','Terms Note','Revision','Changed At','Changed By','Client Request ID','Payload Hash']
};
function v2InitSupplierTabs_(ss){
  Object.keys(V2_SUPPLIER_HEADER).forEach(name=>{
    let sh=ss.getSheetByName(name);if(!sh)sh=ss.insertSheet(name);
    const headers=V2_SUPPLIER_HEADER[name],actual=sh.getRange(1,1,1,headers.length).getDisplayValues()[0];
    headers.forEach((h,i)=>{if(actual[i]&&actual[i]!==h)throw Error('Unexpected '+name+' header '+(i+1));if(!actual[i])sh.getRange(1,i+1).setValue(h)});
  });
}
function v2SupplierKey_(supplier,invoice){return 'AP-'+v2Hash_(v2Ref_(supplier)+'\u001f'+v2Ref_(invoice)).slice(0,24)}
function v2SupplierPaymentRows_(ss){return v2Rows_(v2Sheet_(ss,'Supplier Payments'),20)}
function v2SupplierAllocRows_(ss){return v2Rows_(v2Sheet_(ss,'Supplier Payment Allocations'),8)}
function v2SupplierAllocations_(ss,id,revision){return v2SupplierAllocRows_(ss).filter(r=>String(r[1])===id&&Number(r[6])===revision).map(r=>({key:String(r[2]),supplier:String(r[3]),invoice:String(r[4]),amount:Number(r[5])||0}))}
function v2SupplierEvent_(ss,request,subject,action,before,after,reason){
  const sh=v2Sheet_(ss,'Supplier Payment Events');
  const prior=v2Rows_(sh,9).find(r=>String(r[1])===request);
  if(prior){if(String(prior[3])!==subject||String(prior[4])!==action||String(prior[7])!==reason||String(prior[6])!==JSON.stringify(after))throw Error('Supplier event request conflict');return prior}
  sh.appendRow([v2Id_('SPE'),request,new Date(),subject,action,JSON.stringify(before),JSON.stringify(after),reason,V2_OWNER_EMAIL]);
}
function v2SupplierTermsMap_(ss){return new Map(v2Rows_(v2Sheet_(ss,'Supplier Invoice Terms'),10).filter(r=>String(r[0])).map(r=>[String(r[0]),{date:v2FinanceDate_(r[3]),note:String(r[4]||''),revision:Number(r[5])||1}]))}
function v2SupplierBills_(ss){
  const map=new Map(),terms=v2SupplierTermsMap_(ss);
  v2Rows_(v2Sheet_(ss,'Purchasing'),20).filter(r=>String(r[0])).forEach(r=>{
    const supplier=String(r[1]||'').trim(),invoice=String(r[2]||'').trim();if(!supplier||!invoice)return;
    const key=v2SupplierKey_(supplier,invoice);let b=map.get(key);
    if(!b){b={key,supplier,invoice,date:v2FinanceDate_(r[3]),total:0,unknownLines:0,lineCount:0,purchaseIds:[],dateConflict:false,paid:0};map.set(key,b)}
    const date=v2FinanceDate_(r[3]);if(b.date!==date)b.dateConflict=true;
    b.purchaseIds.push(String(r[0]));if(String(r[19]).startsWith('MULTI:')){
      const header=JSON.parse(String(r[19]).slice(6));b.lineCount+=header.lines.length;b.headerTerms=header.terms;b.headerDue=header.dueDate;
    }else b.lineCount++;
    if(r[10]===''||r[10]===null||r[10]===undefined||!Number.isSafeInteger(Number(r[10]))||Number(r[10])<0)b.unknownLines++;
    else b.total+=Number(r[10]);
  });
  const bills=[...map.values()];
  const paid=new Map(),active=new Map(v2SupplierPaymentRows_(ss).filter(r=>v2Ref_(r[10])==='ACTIVE').map(r=>[String(r[0]),Number(r[11])||1]));
  v2SupplierAllocRows_(ss).forEach(r=>{if(active.get(String(r[1]))===Number(r[6])){const key=String(r[2]);paid.set(key,(paid.get(key)||0)+Number(r[5]))}});
  const today=Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd');
  bills.forEach(b=>{
    const term=terms.get(b.key);b.dueDate=term?term.date:b.headerDue||'';b.termsNote=term?term.note:b.headerTerms||'';b.termRevision=term?.revision||0;
    b.paid=paid.get(b.key)||0;b.complete=b.unknownLines===0;
    b.outstanding=b.complete?Math.max(0,b.total-b.paid):null;
    b.overallocated=b.complete?Math.max(0,b.paid-b.total):0;
    b.status=!b.complete?'AMOUNT MISSING':b.outstanding<=0?'PAID':b.dueDate&&b.dueDate<today?'OVERDUE':b.paid>0?'PARTIAL':'UNPAID';
  });
  return bills.sort((a,b)=>b.date.localeCompare(a.date)||a.supplier.localeCompare(b.supplier));
}
function v2SupplierAvailable_(ss,excludePaymentId){
  const bills=v2SupplierBills_(ss).map(b=>({...b,paid:0}));const used=new Map();
  v2SupplierPaymentRows_(ss).filter(r=>v2Ref_(r[10])==='ACTIVE'&&String(r[0])!==excludePaymentId).forEach(r=>v2SupplierAllocations_(ss,String(r[0]),Number(r[11])||1).forEach(a=>used.set(a.key,(used.get(a.key)||0)+a.amount)));
  bills.forEach(b=>{b.paid=used.get(b.key)||0;b.outstanding=b.complete?Math.max(0,b.total-b.paid):null});return bills;
}
function v2SupplierPlan_(ss,supplier,raw,amount,excludeId,override,reason){
  if(!Array.isArray(raw)||raw.length>30)throw Error('Maximum 30 supplier invoice allocations');
  const bills=v2SupplierAvailable_(ss,excludeId),seen=new Set();let allocated=0;
  const plan=raw.map(a=>{
    const key=String(a.key||''),bill=bills.find(b=>b.key===key),part=v2PayAmount_(a.amount,'supplier allocation');
    if(!bill)throw Error('Supplier invoice no longer exists; review Purchasing');
    if(v2Ref_(bill.supplier)!==v2Ref_(supplier))throw Error('A supplier payment cannot cover another supplier');
    if(seen.has(key))throw Error('Add each supplier invoice once');seen.add(key);
    if(!bill.complete)throw Error('Enter missing purchase costs before allocating to '+bill.invoice);
    if(!override&&part>bill.outstanding)throw Error('Allocation exceeds invoice balance; owner override with reason required');
    allocated+=part;return {key,supplier:bill.supplier,invoice:bill.invoice,amount:part};
  });
  if(allocated>amount)throw Error('Allocated amount cannot exceed cash paid');
  if(override&&!v2SafeText_(reason,200))throw Error('Owner override reason required');
  return plan;
}
function v2SupplierEnsureAlloc_(ss,id,revision,plan){
  const old=v2SupplierAllocations_(ss,id,revision);
  if(old.some(a=>!plan.some(p=>p.key===a.key&&p.amount===a.amount&&p.invoice===a.invoice))||old.length>plan.length)throw Error('Conflicting supplier allocation revision');
  const sh=v2Sheet_(ss,'Supplier Payment Allocations');
  plan.forEach(p=>{if(!old.some(a=>a.key===p.key))sh.appendRow([v2Id_('SPA'),id,p.key,p.supplier,p.invoice,p.amount,revision,new Date()])});
}
function v2SupplierPaymentNumber_(ss){
  const used=new Set(v2SupplierPaymentRows_(ss).map(r=>v2Ref_(r[1])));let n=0;
  used.forEach(no=>{const m=no.match(/^SP-V2-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let no;do{no='SP-V2-'+String(++n).padStart(4,'0')}while(used.has(no));return no;
}
function v2SupplierSnapshot_(ss){
  const bills=v2SupplierBills_(ss),accounts=v2PayAccounts_(ss),raw=v2SupplierPaymentRows_(ss);
  const payments=raw.map(r=>{
    const id=String(r[0]),revision=Number(r[11])||1,amount=Number(r[5])||0,allocations=v2SupplierAllocations_(ss,id,revision);
    return {id,no:String(r[1]),date:v2FinanceDate_(r[3]),supplier:String(r[4]),amount,accountId:String(r[6]),method:String(r[7]),reference:String(r[8]||''),notes:String(r[9]||''),status:v2Ref_(r[10]),revision,allocations,unallocated:amount-allocations.reduce((n,a)=>n+a.amount,0),voidReason:String(r[17]||'')};
  }).reverse();
  const known=bills.filter(b=>b.complete),incomplete=bills.filter(b=>!b.complete);
  return {bills,accounts,payments,suppliers:[...new Set(bills.map(b=>b.supplier))].sort(),
    knownOutstanding:known.reduce((n,b)=>n+b.outstanding,0),overdue:known.filter(b=>b.status==='OVERDUE').reduce((n,b)=>n+b.outstanding,0),
    incompleteInvoices:incomplete.length,unallocatedAdvances:payments.filter(p=>p.status==='ACTIVE').reduce((n,p)=>n+p.unallocated,0),
    supplierCredits:payments.filter(p=>p.status==='ACTIVE').reduce((n,p)=>n+p.unallocated,0)+known.reduce((n,b)=>n+b.overallocated,0),
    apFullyVerified:incomplete.length===0};
}
function v2SupplierPay_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),date=v2Date_(body.paymentDate),supplier=v2SafeText_(body.supplier,120),amount=v2PayAmount_(body.amount,'supplier payment'),account=String(body.accountId||''),method=v2Ref_(body.method),reference=v2SafeText_(body.reference,120),notes=v2SafeText_(body.notes,200),override=body.override===true,reason=v2SafeText_(body.overrideReason,200);
  if(!supplier||!v2PayAccounts_(ss).some(a=>a.id===account))throw Error('Choose supplier and active cash/bank account');
  if(!['CASH','BANK TRANSFER','OTHER'].includes(method))throw Error('Choose a payment method');
  const input=Array.isArray(body.allocations)?body.allocations.map(a=>({key:String(a.key||''),amount:v2PayAmount_(a.amount,'supplier allocation')})):[];
  const hash=v2Hash_(JSON.stringify({date,supplier,amount,account,method,reference,notes,override,reason,input}));
  const sh=v2Sheet_(ss,'Supplier Payments'),prior=v2SupplierPaymentRows_(ss).find(r=>String(r[2])===req);
  if(prior&&String(prior[15])!==hash)throw Error('Supplier payment request ID reused with different data');
  const id=prior?String(prior[0]):'SUPPAY-'+req,no=prior?String(prior[1]):v2SupplierPaymentNumber_(ss);
  if(prior&&v2Ref_(prior[10])==='VOID')return Object.assign({ok:true,duplicate:true,paymentId:id,paymentNo:no},v2SupplierSnapshot_(ss));
  const plan=prior?JSON.parse(String(prior[12]||'[]')):v2SupplierPlan_(ss,supplier,input,amount,'',override,reason);
  if(!prior)sh.appendRow([id,no,req,date,supplier,amount,account,method,reference,notes,'ACTIVE',1,JSON.stringify(plan),new Date(),V2_OWNER_EMAIL,hash,'','','','']);
  v2SupplierEnsureAlloc_(ss,id,1,plan);
  v2PayCash_(ss,req,date,account,'OUT',amount,'SUPPLIER_PAYMENT',id,supplier,reference,'Supplier payment — '+no);
  v2SupplierEvent_(ss,req,id,'PAY',null,{no,supplier,amount,account,plan},'');
  return Object.assign({ok:true,duplicate:!!prior,paymentId:id,paymentNo:no},v2SupplierSnapshot_(ss));
})}
function v2SupplierReallocate_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.paymentId||''),reason=v2SafeText_(body.reason,200);
  if(!reason)throw Error('Explain allocation correction');
  const sh=v2Sheet_(ss,'Supplier Payments'),rows=v2SupplierPaymentRows_(ss),i=rows.findIndex(r=>String(r[0])===id),r=rows[i];
  if(!r||v2Ref_(r[10])!=='ACTIVE')throw Error('Active supplier payment not found');
  const revision=Number(r[11])||1,override=body.override===true,overrideReason=v2SafeText_(body.overrideReason,200);
  const plan=v2SupplierPlan_(ss,String(r[4]),body.allocations,Number(r[5]),id,override,overrideReason);
  const hash=v2Hash_(JSON.stringify({id,plan,reason,override,overrideReason}));
  if(String(r[18])===req){if(String(r[19])!==hash)throw Error('Reallocation request ID conflict');return Object.assign({ok:true,duplicate:true},v2SupplierSnapshot_(ss))}
  const event=v2Rows_(v2Sheet_(ss,'Supplier Payment Events'),9).find(e=>String(e[1])===req);
  if(event){
    if(String(event[3])!==id||String(event[4])!=='REALLOCATE'||String(event[7])!==reason||String(event[6])!==JSON.stringify(plan))throw Error('Conflicting reallocation retry');
    if(revision===Number(body.expectedRevision)){
      v2SupplierEnsureAlloc_(ss,id,revision+1,plan);
      sh.getRange(i+2,12).setValue(revision+1);sh.getRange(i+2,13).setValue(JSON.stringify(plan));
    }else if(revision!==Number(body.expectedRevision)+1||String(r[12])!==JSON.stringify(plan))throw Error('Newer allocation superseded this request');
    sh.getRange(i+2,19,1,2).setValues([[req,hash]]);
    return Object.assign({ok:true,duplicate:true},v2SupplierSnapshot_(ss));
  }
  if(Number(body.expectedRevision)!==revision)throw Error('Supplier payment has changed; refresh before editing');
  const next=revision+1,old=v2SupplierAllocations_(ss,id,revision);
  v2SupplierEnsureAlloc_(ss,id,next,plan);
  v2SupplierEvent_(ss,req,id,'REALLOCATE',old,plan,reason);
  sh.getRange(i+2,12).setValue(next);sh.getRange(i+2,13).setValue(JSON.stringify(plan));
  sh.getRange(i+2,19,1,2).setValues([[req,hash]]);
  return Object.assign({ok:true,duplicate:false},v2SupplierSnapshot_(ss));
})}
function v2SupplierVoid_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.paymentId||''),reason=v2SafeText_(body.reason,200);
  if(!reason)throw Error('Explain bookkeeping reversal');
  const sh=v2Sheet_(ss,'Supplier Payments'),rows=v2SupplierPaymentRows_(ss),i=rows.findIndex(r=>String(r[0])===id),r=rows[i];
  if(!r)throw Error('Supplier payment not found');
  if(v2Ref_(r[10])==='VOID'&&String(r[16])!==req)throw Error('Already voided');
  if(!['ACTIVE','VOID'].includes(v2Ref_(r[10])))throw Error('Invalid supplier payment status');
  const already=v2Rows_(v2Sheet_(ss,'Cash Book'),12).some(c=>String(c[1])===req);
  v2PayCash_(ss,req,v2FinanceDate_(r[3]),String(r[6]),'IN',Number(r[5]),'SUPPLIER_PAYMENT_VOID',id,String(r[4]),String(r[8]),'Bookkeeping reversal: '+reason);
  sh.getRange(i+2,11).setValue('VOID');sh.getRange(i+2,17,1,2).setValues([[req,reason]]);
  v2SupplierEvent_(ss,req,id,'VOID',{status:'ACTIVE'},{status:'VOID'},reason);
  return Object.assign({ok:true,duplicate:already},v2SupplierSnapshot_(ss));
})}
function v2SupplierDue_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),key=String(body.key||''),due=String(body.dueDate||'').trim(),note=v2SafeText_(body.note,200),reason=v2SafeText_(body.reason,200);
  if(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))throw Error('Enter valid YYYY-MM-DD due date');
  if(!reason)throw Error('Reason for due-date entry/change required');
  const bill=v2SupplierBills_(ss).find(b=>b.key===key);if(!bill)throw Error('Supplier invoice not found');
  const sh=v2Sheet_(ss,'Supplier Invoice Terms'),rows=v2Rows_(sh,10),i=rows.findIndex(r=>String(r[0])===key),old=rows[i],revision=Number(old?.[5])||0;
  const hash=v2Hash_(JSON.stringify({key,due,note,reason}));
  if(old&&String(old[8])===req){if(String(old[9])!==hash)throw Error('Due-date request ID conflict');return Object.assign({ok:true,duplicate:true},v2SupplierSnapshot_(ss))}
  if(Number(body.expectedRevision)!==revision)throw Error('Invoice terms changed; refresh before editing');
  const next=revision+1,after={due,note,revision:next};
  v2SupplierEvent_(ss,req,key,'DUE_DATE',old?{due:v2FinanceDate_(old[3]),note:String(old[4]||''),revision}:null,after,reason);
  const record=[key,bill.supplier,bill.invoice,due,note,next,new Date(),V2_OWNER_EMAIL,req,hash];
  if(i<0)sh.appendRow(record);else sh.getRange(i+2,1,1,record.length).setValues([record]);
  return Object.assign({ok:true,duplicate:false},v2SupplierSnapshot_(ss));
})}
/** Protect recorded supplier allocations when editing an underlying purchase. */
function v2SupplierValidatePurchaseEdit_(ss,oldPurchase,newSupplier,newInvoice,newAmount){
  const bills=v2SupplierBills_(ss),oldKey=oldPurchase?v2SupplierKey_(oldPurchase.supplier,oldPurchase.invoice):null,newKey=v2SupplierKey_(newSupplier,newInvoice);
  if(oldKey&&oldKey!==newKey&&bills.some(b=>b.key===oldKey&&b.paid>0))throw Error('This supplier invoice has payments. Reallocate/void payments before changing its supplier or invoice number.');
  const target=bills.find(b=>b.key===newKey),other=target?target.total-(oldKey===newKey&&oldPurchase&&oldPurchase.invoiceAmount!==''?Number(oldPurchase.invoiceAmount)||0:0):0;
  if(target&&target.paid>0&&(newAmount===''||newAmount===null||newAmount===undefined))throw Error('Cannot remove purchase costs while supplier payments are allocated');
  if(target&&target.paid>0&&other+Number(newAmount)<target.paid)throw Error('Purchase total would be less than payments already allocated; correct supplier payments first.');
}
