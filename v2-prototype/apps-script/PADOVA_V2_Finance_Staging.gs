/** PADOVA V2 — owner-only expense, transfer and generated Cash Book foundation. */
const V2_FINANCE_HEADER={
  'Expense Categories':['Category Code','Category Name','Active','Note','Classification'],
  'Expenses':['Expense ID','Expense No','Client Request ID','Expense Date','Paid To','Description','Amount','Account ID','Reference','Notes','Status','Category Revision','Category Plan JSON','Recorded At','Recorded By','Payload Hash','Void Request ID','Void Reason'],
  'Expense Splits':['Split ID','Expense ID','Category Code','Amount','Revision','Recorded At'],
  'Expense Events':['Event ID','Client Request ID','Recorded At','Expense ID','Action','Before JSON','After JSON','Reason','Recorded By'],
  'Transfers':['Transfer ID','Client Request ID','Transfer Date','From Account','To Account','Amount','Description','Reference','Status','Payload Hash','Recorded At','Recorded By','Void Request ID','Void Reason']
};
function v2InitFinanceTabs_(ss){
  Object.keys(V2_FINANCE_HEADER).forEach(name=>{
    let sh=ss.getSheetByName(name);if(!sh)sh=ss.insertSheet(name);
    const labels=V2_FINANCE_HEADER[name],actual=sh.getRange(1,1,1,labels.length).getDisplayValues()[0];
    labels.forEach((label,i)=>{if(actual[i]&&actual[i]!==label)throw Error('Unexpected '+name+' header '+(i+1));if(!actual[i])sh.getRange(1,i+1).setValue(label)});
  });
  const sh=v2Sheet_(ss,'Expense Categories');
  if(sh.getLastRow()===1)[
    ['UNCATEGORIZED','Belum dikategorikan','YES','Review later; not a confirmed expense classification'],
    ['PAYROLL','Gaji & upah','YES','Editable demo category'],
    ['UTILITIES','Listrik, air & internet','YES','Editable demo category'],
    ['TRANSPORT','Transport & pengiriman','YES','Editable demo category'],
    ['RENT','Sewa','YES','Editable demo category'],
    ['MARKETING','Pemasaran','YES','Editable demo category'],
    ['SUPPLIES','Perlengkapan operasional','YES','Editable demo category'],
    ['OTHER','Operasional lain-lain','YES','Editable demo category'],
    ['INTEREST', 'Loan Interest', 'YES', '', 'NON_OPERATING_EXPENSE'],
    ['BANK_FEES', 'Bank Charges & Penalties', 'YES', '', 'NON_OPERATING_EXPENSE'],
    ['LOSS', 'Incidental Losses', 'YES', '', 'NON_OPERATING_EXPENSE'],
    ['OTHER_NONOP', 'Other Non-operating Expenses', 'YES', '', 'NON_OPERATING_EXPENSE'],
    ['DRAW', 'Owner Withdrawals', 'YES', '', 'OTHER_CASH_OUTFLOW'],
    ['PRINCIPAL', 'Loan Principal Repayments', 'YES', '', 'OTHER_CASH_OUTFLOW'],
    ['ASSET', 'Equipment / Fixed Asset Purchases', 'YES', '', 'OTHER_CASH_OUTFLOW'],
    ['OTHER_OUT', 'Other Non-expense Cash Outflows', 'YES', '', 'OTHER_CASH_OUTFLOW'],
    ['POWER','Utilities','YES','','OPERATING_EXPENSE'],
    ['TRAVEL','Transportation','YES','','OPERATING_EXPENSE'],
    ['WAGES', 'Wages', 'YES', '', 'OPERATING_EXPENSE'],
    ['SALARY', 'Salary', 'YES', '', 'OPERATING_EXPENSE'],
    ['WELFARE', 'Staff Welfare', 'YES', '', 'OPERATING_EXPENSE'],
    ['INTERNET', 'Internet', 'YES', '', 'OPERATING_EXPENSE'],
    ['DELIVERY', 'Shipping/Delivery', 'YES', '', 'OPERATING_EXPENSE'],
    ['TAX', 'Tax', 'YES', '', 'OPERATING_EXPENSE'],
    ['REPAIRS', 'Repairs & Maintenance', 'YES', '', 'OPERATING_EXPENSE'],
    ['RECEIPT', 'Other Receipt', 'YES', '', 'OTHER_RECEIPT'],
    ['CAPEX', 'Equipment Purchase', 'YES', '', 'CAPITAL_EXPENDITURE']
  ].forEach(r=>sh.appendRow(r));
}
function v2FinanceDate_(value){return value instanceof Date?Utilities.formatDate(value,'Asia/Jakarta','yyyy-MM-dd'):String(value||'').slice(0,10)}
// Exceptions are a closed list. Legacy category codes remain readable for prior postings.
const V2_OTHER_TRANSACTIONS=[
  ['PRIVE','Owner Withdrawal / Prive','EQUITY_WITHDRAWAL'],
  ['CAPITAL','Additional Owner Capital','EQUITY_CONTRIBUTION'],
  ['BORROW','Loan Received','LIABILITY_INCREASE'],
  ['REPAY','Loan Principal Repayment','LIABILITY_REDUCTION'],
  ['BANK_INTEREST','Bank Interest Received','OTHER_INCOME'],
  ['FIXED_ASSET','Fixed Asset Purchase','ASSET_ACQUISITION'],
  ['SUPPLIER_REFUND','Supplier Refund','SUPPLIER_REFUND'],
  ['NON_SALES','Other Non-Sales Income','OTHER_INCOME']
].map(([code,name,type])=>({code,name,type,exception:true}));
function v2FinanceIncoming_(type){
  return ['OTHER_RECEIPT','EQUITY_CONTRIBUTION','LIABILITY_INCREASE','OTHER_INCOME','SUPPLIER_REFUND'].includes(type);
}
function v2FinanceLinks_(ss){
  const links=new Map();
  function collect(payments,allocations,status,revision,invoice){
    const refs=new Map();
    for(const row of allocations){
      const key=row[1]+'|'+row[revision];
      if(!refs.has(key))refs.set(key,new Set());
      refs.get(key).add(String(row[invoice]));
    }
    for(const row of payments){
      const documents=[...(refs.get(row[0]+'|'+row[status+1])||[])];
      links.set(String(row[0]),{id:String(row[0]),name:[row[1],...documents].join(' · '),supplier:status===10,
        active:row[status]==='ACTIVE',amount:Number(row[5]),party:String(row[4]),date:v2FinanceDate_(row[3])});
    }
  }
  collect(v2PayRows_(ss),v2PayAllocationRows_(ss),11,5,3);
  collect(v2SupplierPaymentRows_(ss),v2SupplierAllocRows_(ss),10,6,4);
  return links;
}
function v2FinanceRefunds_(entries,links){
  for(const e of entries){
    if(e.status==='VOID'||e.splits[0].type!=='SUPPLIER_REFUND')continue;
    const payment=links.get(e.splits[0].paymentId);
    if(payment)payment.amount-=e.amount;
  }
  return [...links.values()].filter(p=>p.supplier&&p.active&&p.amount>0);
}
function v2FinanceCategories_(ss){return p2Categories_(p2OriginalCategories_(ss))}
function p2OriginalCategories_(ss){
  const seen=new Set();
  return v2Rows_(v2Sheet_(ss,'Expense Categories'),6).filter(r=>v2Ref_(r[2])==='YES').map(r=>{
    const code=v2Ref_(r[0]),type=v2Ref_(r[4])||'OPERATING_EXPENSE';
    if(!code||V2_OTHER_TRANSACTIONS.some(t=>t.code===code)||seen.has(code)||!['OPERATING_EXPENSE','NON_OPERATING_EXPENSE','OTHER_CASH_OUTFLOW','CAPITAL_EXPENDITURE','OTHER_RECEIPT'].includes(type))
      throw Error('Check category code and classification for '+code);
    seen.add(code);
    const historical=r[5]==='HISTORY_ONLY'||!['OPERATING_EXPENSE','NON_OPERATING_EXPENSE'].includes(type);
    return {code,name:String(historical?r[1]:r[5]||r[1]),type,historical,direction:type==='OTHER_RECEIPT'?'IN':'OUT'};
  });
}
// The current plan and each audit event freeze the allocation at posting time.
function v2FinanceSavedPlan_(row){
  const plan=JSON.parse(row[12]).map(s=>({...s,type:s.type||'OPERATING_EXPENSE'}));
  if(plan.reduce((sum,s)=>sum+s.amount,0)!==Number(row[6]))throw Error('Check allocations for '+row[1]);
  return plan;
}
function v2FinanceSource_(plan){
  const types=new Set(plan.map(s=>s.type||'OPERATING_EXPENSE'));
  return types.size===1?[...types][0]:'MIXED_OUTFLOW';
}
function v2FinanceSplits_(ss,expenseId,revision){return v2Rows_(v2Sheet_(ss,'Expense Splits'),6).filter(r=>String(r[1])===expenseId&&Number(r[4])===revision).map(r=>({category:v2Ref_(r[2]),amount:Number(r[3])||0}))}
function v2FinanceExpenseRows_(ss){return v2Rows_(v2Sheet_(ss,'Expenses'),18)}
function v2FinanceTransferRows_(ss){return v2Rows_(v2Sheet_(ss,'Transfers'),14)}
function v2FinancePlan_(ss,raw,amount){
  const categories=new Map(v2FinanceCategories_(ss).map(c=>[c.code,c.type]));
  const source=Array.isArray(raw)&&raw.length?raw:[{category:'UNCATEGORIZED',amount}];
  if(source.length>20)throw Error('At most 20 expense category lines');
  const seen=new Set(),result=source.map(s=>{
    const category=v2Ref_(s.category),line=v2PayAmount_(s.amount,'category amount');
    if(!categories.has(category))throw Error('Choose an active expense category');
    if(seen.has(category))throw Error('Use each category once');seen.add(category);
    const type=categories.get(category);
    if(s.type&&s.type!==type)throw Error('Category classification changed. Refresh first');
    return {category,amount:line,type};
  });
  if(result.reduce((n,s)=>n+s.amount,0)!==amount)throw Error('Category amounts must equal the paid amount');
  v2FinanceDirection_(result);
  return result;
}
function v2FinanceDirection_(plan){
  const receipts=plan.filter(line=>v2FinanceIncoming_(line.type)).length;
  if(receipts&&receipts!==plan.length)throw Error('Use one direction per transaction');
  return receipts?'IN':'OUT';
}
// Source modules own customer receipts, supplier settlements and internal transfers.
function v2FinanceGuard_(ss,direction,date,account,amount,reference,req){
  const ref=v2Ref_(reference);
  const incoming=direction==='IN';
  const paymentType=incoming?'CUSTOMER_PAYMENT':'SUPPLIER_PAYMENT';
  const ledger=v2Rows_(v2Sheet_(ss,'Cash Book'),12);
  const reversed=new Set(ledger.filter(c=>String(c[6]).includes('_VOID')).map(c=>c[7]));
  const reserved=/^(SO|INV|PAY|SUPPAY|RCPT|TRF|CASH|SPAY|PUR)-/;
  if(ref&&reserved.test(ref))throw Error('Use the original payment or transfer module for this reference');
  for(const row of ledger){
    if(row[1]===req)throw Error('Cash request ID already used');
    if(reversed.has(row[7])||row[10]!=='POSTED'||row[4]!==direction)continue;
    const generated=row[6]===paymentType||String(row[6]).startsWith('TRANSFER_');
    const matches=ref&&[row[0],row[1],row[7],row[9]].some(value=>v2Ref_(value)===ref);
    const sameMovement=row[3]===account&&Number(row[5])===amount&&v2FinanceDate_(row[2])===date;
    if((generated&&(matches||sameMovement))||(matches&&sameMovement))
      throw Error('Matching movement already in Cash Book. Check the original entry.');
  }
  if(!ref)return;
  const payments=v2Rows_(v2Sheet_(ss,incoming?'Payments':'Supplier Payments'),12);
  const allocations=v2Rows_(v2Sheet_(ss,incoming?'Payment Allocations':'Supplier Payment Allocations'),8);
  if(payments.some(r=>[r[0],r[1],r[8]].some(value=>v2Ref_(value)===ref))||
     allocations.some(r=>v2Ref_(r[incoming?3:4])===ref))
    throw Error('This reference belongs to a payment. Use its source module.');
}
function v2FinanceEnsureSplits_(ss,id,revision,plan){
  const prior=v2FinanceSplits_(ss,id,revision);
  if(prior.some(s=>!plan.some(p=>p.category===s.category&&p.amount===s.amount)))throw Error('Conflicting category revision');
  const sh=v2Sheet_(ss,'Expense Splits');
  plan.forEach(p=>{if(!prior.some(x=>x.category===p.category))sh.appendRow([v2Id_('ESPL'),id,p.category,p.amount,revision,new Date()])});
}
function v2FinanceEvent_(ss,requestId,expenseId,action,before,after,reason){
  const sh=v2Sheet_(ss,'Expense Events');
  if(!v2Rows_(sh,9).some(r=>String(r[1])===requestId))sh.appendRow([v2Id_('EEV'),requestId,new Date(),expenseId,action,JSON.stringify(before),JSON.stringify(after),reason,V2_OWNER_EMAIL]);
}
function v2FinanceExpenseNumber_(ss){
  const used=new Set(v2FinanceExpenseRows_(ss).map(r=>v2Ref_(r[1])));let n=0;
  used.forEach(no=>{const m=no.match(/^EXP-V2-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let value;do{value='EXP-V2-'+String(++n).padStart(4,'0')}while(used.has(value));return value;
}
function v2FinanceExpense_(body){return v2Lock_(body,ss=>{
  const req=v2ValidRequest_(body.requestId),date=v2Date_(body.expenseDate),payee=v2SafeText_(body.payee,120),description=v2SafeText_(body.description,200),amount=v2PayAmount_(body.amount,'expense amount'),account=String(body.accountId||''),reference=v2SafeText_(body.reference,120),notes=v2SafeText_(body.notes,200);
  if(!description)throw Error('Transaction description is required');
  if(!v2PayAccounts_(ss).some(a=>a.id===account))throw Error('Choose an active cash or bank account');
  const sh=v2Sheet_(ss,'Expenses'),rows=v2FinanceExpenseRows_(ss),prior=rows.find(r=>String(r[2])===req);
  const exceptional=V2_OTHER_TRANSACTIONS.find(t=>t.code===body.transactionType);
  if(body.transactionType&&!exceptional)throw Error('Unknown transaction type');
  let plan;
  if(exceptional){
    if(body.splits?.length)throw Error('Use one exceptional transaction type');
    const line={category:exceptional.code,amount,type:exceptional.type};
    if(line.type==='SUPPLIER_REFUND'){
      line.paymentId=String(body.supplierPaymentId||'');
      if(!reference||!line.paymentId)return {ok:false,unposted:true,message:'Choose the supplier payment and enter the refund reference.'};
      if(!prior){
        const entries=rows.map(r=>({status:r[10],amount:Number(r[6]),reference:r[8],splits:v2FinanceSavedPlan_(r)}));
        const payment=v2FinanceRefunds_(entries,v2FinanceLinks_(ss)).find(p=>p.id===line.paymentId);
        if(!payment||payment.amount<amount||date<payment.date)return {ok:false,unposted:true,message:'Check refund date and remaining payment amount.'};
        if(entries.some(e=>e.status!=='VOID'&&e.splits[0].paymentId===line.paymentId&&v2Ref_(e.reference)===v2Ref_(reference)))
          return {ok:false,unposted:true,message:'Refund already recorded for this payment and reference.'};
      }
    }
    plan=[line];
  }else{
    if(!body.splits?.length)throw Error('Select an expense category');
    plan=v2FinancePlan_(ss,body.splits,amount);
    if(!prior&&plan.some(l=>['OTHER_OUT','RECEIPT'].includes(l.category)))throw Error('Choose a specific transaction type');
  }
  const direction=v2FinanceDirection_(plan);
  if(body.direction&&direction!==body.direction)throw Error('Choose a category for this direction');
  if(plan.some(s=>s.category==='PRIVATE_TRIP')&&!/^(Owner|Manager)$/.test(payee))throw Error('Enter Owner or Manager as recipient for personal transport.');
  const fingerprint=v2Hash_(JSON.stringify({date,payee,description,amount,account,reference,notes,plan}));
  if(prior&&String(prior[15])!==fingerprint){
    const legacy=plan.map(({category,amount})=>({category,amount}));
    if(v2FinanceSource_(plan)!=='OPERATING_EXPENSE'||String(prior[15])!==v2Hash_(JSON.stringify({date,payee,description,amount,account,reference,notes,plan:legacy})))
      throw Error('Expense request ID reused with different data');
  }
  const id=prior?String(prior[0]):'EXP-'+req,no=prior?String(prior[1]):v2FinanceExpenseNumber_(ss);
  if(!prior){
    try{v2FinanceGuard_(ss,direction,date,account,amount,reference,req)}
    catch(error){return {ok:false,unposted:true,message:error.message}}
  }
  if(!prior)sh.appendRow([id,no,req,date,payee,description,amount,account,reference,notes,'POSTING',1,JSON.stringify(plan),new Date(),V2_OWNER_EMAIL,fingerprint,'','']);
  v2FinanceEnsureSplits_(ss,id,1,plan);
  v2PayCash_(ss,req,date,account,direction,amount,v2FinanceSource_(plan),id,payee,reference,description);
  v2FinanceEvent_(ss,req,id,'RECORD',null,{no,date,payee,description,amount,account,plan},'');
  if(!prior||prior[10]==='POSTING')sh.getRange(prior?rows.indexOf(prior)+2:sh.getLastRow(),11).setValue('ACTIVE');
  return Object.assign({ok:true,expenseNo:no,expenseId:id,duplicate:!!prior},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceReclassify_(body){return v2Lock_(body,ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.expenseId||''),reason=v2SafeText_(body.reason,200),sh=v2Sheet_(ss,'Expenses');
  if(!reason)throw Error('Explain category correction');
  const rows=v2FinanceExpenseRows_(ss),index=rows.findIndex(r=>String(r[0])===id),row=rows[index];
  if(!row||v2Ref_(row[10])!=='ACTIVE')throw Error('Active expense not found');
  const events=v2Rows_(v2Sheet_(ss,'Expense Events'),9),already=events.find(r=>String(r[1])===req);
  const priorRevision=Number(row[11])||1,expected=Number(body.expectedRevision),plan=v2FinancePlan_(ss,body.splits,Number(row[6]));
  if(V2_OTHER_TRANSACTIONS.some(t=>t.type===v2FinanceSavedPlan_(row)[0].type)||plan.some(l=>['OTHER_OUT','RECEIPT'].includes(l.category)))throw Error('Void and replace this transaction to change its type');
  if(v2FinanceDirection_(plan)!==v2FinanceDirection_(v2FinanceSavedPlan_(row)))throw Error('A correction cannot change cash direction');
  if(already){
    const saved=JSON.parse(String(already[6]||'{}'));
    if(String(already[3])!==id||String(already[4])!=='RECLASSIFY'||String(already[7])!==reason||Number(saved.revision)!==expected+1||JSON.stringify(saved.plan)!==JSON.stringify(plan))throw Error('Category request ID conflict');
    // The audit event is written before changing the active revision. A retry
    // can finish an interrupted edit without creating more cash or events.
    if(priorRevision===expected){
      v2FinanceEnsureSplits_(ss,id,saved.revision,plan);
      sh.getRange(index+2,12,1,2).setValues([[saved.revision,JSON.stringify(plan)]]);
    }
    return Object.assign({ok:true,duplicate:true},v2FinanceSnapshot_(ss,body.period));
  }
  if(expected!==priorRevision)throw Error('Expense categories have changed. Refresh first');
  const old=v2FinanceSavedPlan_(row),newRevision=priorRevision+1;
  v2FinanceEnsureSplits_(ss,id,newRevision,plan);
  v2FinanceEvent_(ss,req,id,'RECLASSIFY',{revision:priorRevision,plan:old},{revision:newRevision,plan},reason);
  sh.getRange(index+2,12,1,2).setValues([[newRevision,JSON.stringify(plan)]]);
  return Object.assign({ok:true,duplicate:false},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceVoidExpense_(body){return v2Lock_(body,ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.expenseId||''),reason=v2SafeText_(body.reason,200),sh=v2Sheet_(ss,'Expenses');
  if(!reason)throw Error('Reason for bookkeeping reversal is required');
  const rows=v2FinanceExpenseRows_(ss),index=rows.findIndex(r=>String(r[0])===id),r=rows[index];
  if(!r)throw Error('Expense record not found');
  if(v2Ref_(r[10])==='VOID'&&String(r[16])!==req)throw Error('Expense was already voided');
  if(v2Ref_(r[10])!=='ACTIVE'&&v2Ref_(r[10])!=='VOID')throw Error('Invalid expense state');
  const incoming=v2FinanceDirection_(v2FinanceSavedPlan_(r))==='IN';
  const voidType=incoming?'RECEIPT_VOID':'EXPENSE_VOID';
  const reversal=v2Rows_(v2Sheet_(ss,'Cash Book'),12).find(c=>c[7]===id&&c[6]===voidType);
  if(reversal&&(reversal[1]!==req||reversal[11]!=='Bookkeeping reversal: '+reason))throw Error('Reversal already recorded. Retry original request');
  const cashWasPresent=!!reversal;
  v2PayCash_(ss,req,v2VoidDate_(r[3]),String(r[7]),incoming?'OUT':'IN',Number(r[6]),voidType,id,String(r[4]),String(r[8]),'Bookkeeping reversal: '+reason);
  sh.getRange(index+2,17,1,2).setValues([[req,reason]]);sh.getRange(index+2,11).setValue('VOID');
  v2FinanceEvent_(ss,req,id,'VOID',{status:'ACTIVE'},{status:'VOID'},reason);
  return Object.assign({ok:true,duplicate:cashWasPresent},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceTransfer_(body){return v2Lock_(body,ss=>{
  const req=v2ValidRequest_(body.requestId),date=v2Date_(body.transferDate),from=String(body.fromAccount||''),to=String(body.toAccount||''),amount=v2PayAmount_(body.amount,'transfer amount'),description=v2SafeText_(body.description,200),reference=v2SafeText_(body.reference,120);
  const accounts=v2PayAccounts_(ss).map(a=>a.id);
  if(!accounts.includes(from)||!accounts.includes(to)||from===to)throw Error('Choose two different active accounts');
  const hash=v2Hash_(JSON.stringify({date,from,to,amount,description,reference})),sh=v2Sheet_(ss,'Transfers'),rows=v2FinanceTransferRows_(ss),index=rows.findIndex(r=>String(r[1])===req),existing=rows[index];
  if(existing&&String(existing[9])!==hash)throw Error('Transfer request ID reused with different data');
  const id=existing?String(existing[0]):'TRF-'+req;
  // An old offline retry must never reactivate a transfer already reversed.
  if(existing&&v2Ref_(existing[8])==='VOID')return Object.assign({ok:true,duplicate:true},v2FinanceSnapshot_(ss,body.period));
  if(!existing)sh.appendRow([id,req,date,from,to,amount,description,reference,'POSTING',hash,new Date(),V2_OWNER_EMAIL,'','']);
  v2PayCash_(ss,req+'-OUT',date,from,'OUT',amount,'TRANSFER_OUT',id,to,reference,description);
  v2PayCash_(ss,req+'-IN',date,to,'IN',amount,'TRANSFER_IN',id,from,reference,description);
  sh.getRange((index>=0?index:sh.getLastRow()-2)+2,9).setValue('ACTIVE');
  return Object.assign({ok:true,duplicate:!!existing},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceVoidTransfer_(body){return v2Lock_(body,ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.transferId||''),reason=v2SafeText_(body.reason,200),sh=v2Sheet_(ss,'Transfers');
  if(!reason)throw Error('Explain the transfer correction');
  const rows=v2FinanceTransferRows_(ss),index=rows.findIndex(r=>String(r[0])===id),r=rows[index];
  if(!r||!['ACTIVE','VOID'].includes(v2Ref_(r[8])))throw Error('Active transfer not found');
  if(v2Ref_(r[8])==='VOID'&&String(r[12])!==req)throw Error('Transfer was already voided');
  const reversals=v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(c=>c[7]===id&&String(c[6]).startsWith('TRANSFER_VOID_'));
  if(reversals.some(c=>c[1]!==req+'-'+c[4]||c[11]!==reason))throw Error('Retry the original transfer reversal');
  const already=reversals.length>0;
  v2PayCash_(ss,req+'-IN',v2VoidDate_(r[2]),String(r[3]),'IN',Number(r[5]),'TRANSFER_VOID_IN',id,String(r[4]),String(r[7]),reason);
  v2PayCash_(ss,req+'-OUT',v2VoidDate_(r[2]),String(r[4]),'OUT',Number(r[5]),'TRANSFER_VOID_OUT',id,String(r[3]),String(r[7]),reason);
  sh.getRange(index+2,13,1,2).setValues([[req,reason]]);sh.getRange(index+2,9).setValue('VOID');
  return Object.assign({ok:true,duplicate:already},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceSnapshot_(ss,period){
  const month=String(period||Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM'));
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Use YYYY-MM reporting month');
  const accounts=v2PayAccounts_(ss),categories=v2FinanceCategories_(ss);
  const expenses=v2FinanceExpenseRows_(ss).map(r=>{
    const id=String(r[0]),revision=Number(r[11])||1,amount=Number(r[6])||0;
    return {id,no:String(r[1]),date:v2FinanceDate_(r[3]),payee:String(r[4]||''),description:String(r[5]),amount,accountId:String(r[7]),reference:String(r[8]||''),notes:String(r[9]||''),status:v2Ref_(r[10]),revision,splits:v2FinanceSavedPlan_(r),voidReason:String(r[17]||'')};
  }).reverse();
  const transfers=v2FinanceTransferRows_(ss).map(r=>({id:String(r[0]),date:v2FinanceDate_(r[2]),from:String(r[3]),to:String(r[4]),amount:Number(r[5]),description:String(r[6]||''),reference:String(r[7]||''),status:v2Ref_(r[8]),voidReason:String(r[13]||'')})).reverse();
  const ledger=v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(r=>v2Ref_(r[10])==='POSTED').map(r=>({id:String(r[0]),date:v2FinanceDate_(r[2]),accountId:String(r[3]),direction:v2Ref_(r[4]),amount:Number(r[5])||0,sourceType:String(r[6]),sourceId:String(r[7]),counterparty:String(r[8]||''),reference:String(r[9]||''),notes:String(r[11]||'')})).reverse();
  const originalDates=new Map(ledger.filter(c=>!c.sourceType.includes('_VOID')).map(c=>[c.sourceId,c.date]));
  const deferred=new Map(),reversed=new Set();
  for(const c of ledger.filter(c=>c.sourceType.includes('_VOID'))){
    if(originalDates.get(c.sourceId)===c.date)reversed.add(c.sourceId);
    else{deferred.set(c.sourceId,c.date);c.adjustment=true}
  }
  const manual=new Map(expenses.map(e=>[e.id,e]));
  const links=v2FinanceLinks_(ss);
  const refundable=v2FinanceRefunds_(expenses,links);
  const categoryNames=new Map(categories.concat(V2_OTHER_TRANSACTIONS).map(c=>[c.code,c.name]));
  const cash=ledger.filter(c=>!reversed.has(c.sourceId)).reverse().sort((a,b)=>a.date.localeCompare(b.date));
  const running=new Map();
  for(const row of v2Rows_(v2Sheet_(ss,'Payment Accounts'),7)){
    if(row[6]==='VERIFIED'&&Number.isFinite(row[5])&&row[4])
      running.set(String(row[0]),{start:v2FinanceDate_(row[4]),balance:row[5]});
  }
  for(const c of cash){
    const entry=manual.get(c.sourceId);
    c.category=entry?entry.splits.map(s=>categoryNames.get(s.category)||s.category).join(' + '):
      ['CUSTOMER_PAYMENT','PAYMENT_VOID'].includes(c.sourceType)?'Sales Collection':c.sourceType.startsWith('SUPPLIER_PAYMENT')?'Supplier Payment':'Account Transfer';
    c.isTransfer=c.sourceType.startsWith('TRANSFER_');
    c.categories=entry?entry.splits.map(s=>categoryNames.get(s.category)||s.category):[c.category];
    c.source=entry?'Manual':c.isTransfer?'Account Transfer':c.sourceType==='CUSTOMER_PAYMENT'?'Customer Payment':'Supplier Payment';
    const link=links.get(entry?.splits[0].paymentId||c.sourceId);
    c.documents=[entry?.no,link?.name,c.isTransfer?c.sourceId:''].filter(Boolean).join(' · ');
    if(['KASBON_ADVANCE','KASBON_REPAYMENT','ACCOUNT_ADJUSTMENT'].includes(c.sourceType)){
      c.category=c.sourceType.replace(/_/g,' ');c.categories=[c.category];c.source='Management';
      if(c.sourceType==='ACCOUNT_ADJUSTMENT')c.adjustment=true;
    }else if(c.adjustment){c.category='Prior-period adjustment · '+c.category;c.source='Adjustment';c.documents+=' · reversal of '+c.sourceId}
    c.manual=!!entry&&!c.adjustment;
    c.editable=entry?.status==='ACTIVE'&&entry.splits.every(s=>['OPERATING_EXPENSE','NON_OPERATING_EXPENSE'].includes(s.type));
    c.description=entry?entry.description:c.notes||c.counterparty;
    const opening=running.get(c.accountId);
    if(opening&&c.date>=opening.start){
      opening.balance+=c.direction==='IN'?c.amount:-c.amount;
      c.balance=opening.balance;
    }
  }
  cash.reverse();
  const posted=new Set(cash.map(c=>c.sourceId));
  const accountActivity=accounts.map(a=>{
    const own=cash.filter(c=>c.accountId===a.id),inflow=own.filter(c=>c.direction==='IN').reduce((n,c)=>n+c.amount,0),outflow=own.filter(c=>c.direction==='OUT').reduce((n,c)=>n+c.amount,0);
    const periodEntries=own.filter(c=>c.date.slice(0,7)===month);
    return {...a,recordedNet:inflow-outflow,periodIn:periodEntries.filter(c=>c.direction==='IN').reduce((n,c)=>n+c.amount,0),periodOut:periodEntries.filter(c=>c.direction==='OUT').reduce((n,c)=>n+c.amount,0)};
  });
  const totals={OPERATING_EXPENSE:0,NON_OPERATING_EXPENSE:0,OTHER_CASH_OUTFLOW:0,CAPITAL_EXPENDITURE:0,OTHER_RECEIPT:0};
  for(const t of V2_OTHER_TRANSACTIONS)totals[t.type]=0;
  const groups=new Map(), names=new Map(categories.map(c=>[c.code,c.name]));
  for(const entry of expenses){
    const effective=deferred.get(entry.id);
    if(!posted.has(entry.id)||entry.status!=='ACTIVE'&&!effective)continue;
    const factor=Number(entry.date.slice(0,7)===month)-Number(effective?.slice(0,7)===month);
    if(!factor)continue;
    for(const line of entry.splits){
      const {type,category}=line,amount=factor*line.amount;
      if(!Object.hasOwnProperty.call(totals,type))throw Error('Unknown classification for '+entry.no);
      totals[type]+=amount;
      const key=type+'/'+category;
      if(!groups.has(key))groups.set(key,{type,code:category,name:names.get(category)||category,total:0});
      groups.get(key).total+=amount;
    }
  }
  const transferTotal=transfers.filter(t=>posted.has(t.id)&&(t.status==='ACTIVE'||deferred.has(t.id))&&t.date.slice(0,7)===month).reduce((sum,t)=>sum+t.amount,0);
  const currentCash=cash.filter(c=>c.date.slice(0,7)===month);
  const external=currentCash.filter(c=>!c.isTransfer&&!c.adjustment);
  const adjustmentNet=currentCash.filter(c=>!c.isTransfer&&c.adjustment).reduce((n,c)=>n+(c.direction==='IN'?c.amount:-c.amount),0);
  const monthIn=external.filter(c=>c.direction==='IN').reduce((n,c)=>n+c.amount,0);
  const monthOut=external.filter(c=>c.direction==='OUT').reduce((n,c)=>n+c.amount,0);
  return {exceptionTypes:V2_OTHER_TRANSACTIONS,refundable,otherIncome:totals.OTHER_INCOME,
    capitalContributions:totals.EQUITY_CONTRIBUTION,loanReceipts:totals.LIABILITY_INCREASE,refundTotal:totals.SUPPLIER_REFUND,
    accounts:accountActivity,categories,expenses,transfers,cash:currentCash,period:month,periodIn:monthIn,periodOut:monthOut,adjustmentNet,netMovement:monthIn-monthOut+adjustmentNet,operatingExpenses:totals.OPERATING_EXPENSE,
    nonOperatingExpenses:totals.NON_OPERATING_EXPENSE,totalExpenses:totals.OPERATING_EXPENSE+totals.NON_OPERATING_EXPENSE,
    otherOutflows:totals.OTHER_CASH_OUTFLOW+totals.EQUITY_WITHDRAWAL+totals.LIABILITY_REDUCTION,capitalExpenditure:totals.CAPITAL_EXPENDITURE+totals.ASSET_ACQUISITION,otherReceipts:totals.OTHER_RECEIPT,
    customerPayments:currentCash.filter(c=>c.sourceType==='CUSTOMER_PAYMENT').reduce((n,c)=>n+c.amount,0),
    supplierPayments:currentCash.filter(c=>c.sourceType==='SUPPLIER_PAYMENT').reduce((n,c)=>n+c.amount,0),
    transferTotal,byCategory:[...groups.values()],openingBalanceKnown:running.size>0};
}

