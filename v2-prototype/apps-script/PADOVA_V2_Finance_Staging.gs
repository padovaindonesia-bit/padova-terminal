/** PADOVA V2 — owner-only expense, transfer and generated Cash Book foundation. */
const V2_FINANCE_HEADER={
  'Expense Categories':['Category Code','Category Name','Active','Note'],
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
    ['OTHER','Operasional lain-lain','YES','Editable demo category']
  ].forEach(r=>sh.appendRow(r));
}
function v2FinanceDate_(value){return value instanceof Date?Utilities.formatDate(value,'Asia/Jakarta','yyyy-MM-dd'):String(value||'').slice(0,10)}
function v2FinanceCategories_(ss){return v2Rows_(v2Sheet_(ss,'Expense Categories'),4).filter(r=>v2Ref_(r[2])==='YES').map(r=>({code:v2Ref_(r[0]),name:String(r[1])}))}
function v2FinanceSplits_(ss,expenseId,revision){return v2Rows_(v2Sheet_(ss,'Expense Splits'),6).filter(r=>String(r[1])===expenseId&&Number(r[4])===revision).map(r=>({category:v2Ref_(r[2]),amount:Number(r[3])||0}))}
function v2FinanceExpenseRows_(ss){return v2Rows_(v2Sheet_(ss,'Expenses'),18)}
function v2FinanceTransferRows_(ss){return v2Rows_(v2Sheet_(ss,'Transfers'),14)}
function v2FinancePlan_(ss,raw,amount){
  const categories=new Set(v2FinanceCategories_(ss).map(c=>c.code));
  if(!categories.has('UNCATEGORIZED'))throw Error('The UNCATegorized category must remain active');
  const source=Array.isArray(raw)&&raw.length?raw:[{category:'UNCATEGORIZED',amount}];
  if(source.length>20)throw Error('At most 20 expense category lines');
  const seen=new Set(),result=source.map(s=>{
    const category=v2Ref_(s.category),line=v2PayAmount_(s.amount,'category amount');
    if(!categories.has(category))throw Error('Choose an active expense category');
    if(seen.has(category))throw Error('Use each category once');seen.add(category);
    return {category,amount:line};
  });
  if(result.reduce((n,s)=>n+s.amount,0)!==amount)throw Error('Category amounts must equal the paid amount');
  return result;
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
function v2FinanceExpense_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),date=v2Date_(body.expenseDate),payee=v2SafeText_(body.payee,120),description=v2SafeText_(body.description,200),amount=v2PayAmount_(body.amount,'expense amount'),account=String(body.accountId||''),reference=v2SafeText_(body.reference,120),notes=v2SafeText_(body.notes,200);
  if(!description)throw Error('Expense description is required');
  if(!v2PayAccounts_(ss).some(a=>a.id===account))throw Error('Choose an active cash or bank account');
  const plan=v2FinancePlan_(ss,body.splits,amount);
  const fingerprint=v2Hash_(JSON.stringify({date,payee,description,amount,account,reference,notes,plan}));
  const sh=v2Sheet_(ss,'Expenses'),rows=v2FinanceExpenseRows_(ss),prior=rows.find(r=>String(r[2])===req);
  if(prior&&String(prior[15])!==fingerprint)throw Error('Expense request ID reused with different data');
  const id=prior?String(prior[0]):'EXP-'+req,no=prior?String(prior[1]):v2FinanceExpenseNumber_(ss);
  if(!prior)sh.appendRow([id,no,req,date,payee,description,amount,account,reference,notes,'ACTIVE',1,JSON.stringify(plan),new Date(),V2_OWNER_EMAIL,fingerprint,'','']);
  v2FinanceEnsureSplits_(ss,id,1,plan);
  v2PayCash_(ss,req,date,account,'OUT',amount,'OPERATING_EXPENSE',id,payee,reference,description);
  v2FinanceEvent_(ss,req,id,'RECORD',null,{no,date,payee,description,amount,account,plan},'');
  return Object.assign({ok:true,expenseNo:no,expenseId:id,duplicate:!!prior},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceReclassify_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.expenseId||''),reason=v2SafeText_(body.reason,200),sh=v2Sheet_(ss,'Expenses');
  if(!reason)throw Error('Explain category correction');
  const rows=v2FinanceExpenseRows_(ss),index=rows.findIndex(r=>String(r[0])===id),row=rows[index];
  if(!row||v2Ref_(row[10])!=='ACTIVE')throw Error('Active expense not found');
  const events=v2Rows_(v2Sheet_(ss,'Expense Events'),9),already=events.find(r=>String(r[1])===req);
  const priorRevision=Number(row[11])||1,expected=Number(body.expectedRevision),plan=v2FinancePlan_(ss,body.splits,Number(row[6]));
  if(already){
    const saved=JSON.parse(String(already[6]||'{}'));
    if(String(already[3])!==id||String(already[4])!=='RECLASSIFY'||String(already[7])!==reason||Number(saved.revision)!==expected+1||JSON.stringify(saved.plan)!==JSON.stringify(plan))throw Error('Category request ID conflict');
    // The audit event is written before changing the active revision. A retry
    // can finish an interrupted edit without creating more cash or events.
    if(priorRevision===expected){
      v2FinanceEnsureSplits_(ss,id,saved.revision,plan);
      sh.getRange(index+2,12).setValue(saved.revision);sh.getRange(index+2,13).setValue(JSON.stringify(plan));
    }
    return Object.assign({ok:true,duplicate:true},v2FinanceSnapshot_(ss,body.period));
  }
  if(expected!==priorRevision)throw Error('Expense categories have changed. Refresh first');
  const old=v2FinanceSplits_(ss,id,priorRevision),newRevision=priorRevision+1;
  v2FinanceEnsureSplits_(ss,id,newRevision,plan);
  v2FinanceEvent_(ss,req,id,'RECLASSIFY',{revision:priorRevision,plan:old},{revision:newRevision,plan},reason);
  sh.getRange(index+2,12).setValue(newRevision);sh.getRange(index+2,13).setValue(JSON.stringify(plan));
  return Object.assign({ok:true,duplicate:false},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceVoidExpense_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.expenseId||''),reason=v2SafeText_(body.reason,200),sh=v2Sheet_(ss,'Expenses');
  if(!reason)throw Error('Reason for bookkeeping reversal is required');
  const rows=v2FinanceExpenseRows_(ss),index=rows.findIndex(r=>String(r[0])===id),r=rows[index];
  if(!r)throw Error('Expense record not found');
  if(v2Ref_(r[10])==='VOID'&&String(r[16])!==req)throw Error('Expense was already voided');
  if(v2Ref_(r[10])!=='ACTIVE'&&v2Ref_(r[10])!=='VOID')throw Error('Invalid expense state');
  const cashWasPresent=v2Rows_(v2Sheet_(ss,'Cash Book'),12).some(c=>String(c[1])===req);
  v2PayCash_(ss,req,v2FinanceDate_(r[3]),String(r[7]),'IN',Number(r[6]),'EXPENSE_VOID',id,String(r[4]),String(r[8]),'Bookkeeping reversal: '+reason);
  sh.getRange(index+2,11).setValue('VOID');sh.getRange(index+2,17).setValue(req);sh.getRange(index+2,18).setValue(reason);
  v2FinanceEvent_(ss,req,id,'VOID',{status:'ACTIVE'},{status:'VOID'},reason);
  return Object.assign({ok:true,duplicate:cashWasPresent},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceTransfer_(body){return v2Lock_(ss=>{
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
function v2FinanceVoidTransfer_(body){return v2Lock_(ss=>{
  const req=v2ValidRequest_(body.requestId),id=String(body.transferId||''),reason=v2SafeText_(body.reason,200),sh=v2Sheet_(ss,'Transfers');
  if(!reason)throw Error('Explain the transfer correction');
  const rows=v2FinanceTransferRows_(ss),index=rows.findIndex(r=>String(r[0])===id),r=rows[index];
  if(!r||!['ACTIVE','VOID'].includes(v2Ref_(r[8])))throw Error('Active transfer not found');
  if(v2Ref_(r[8])==='VOID'&&String(r[12])!==req)throw Error('Transfer was already voided');
  const already=v2Rows_(v2Sheet_(ss,'Cash Book'),12).some(c=>String(c[1])===req+'-IN');
  v2PayCash_(ss,req+'-IN',v2FinanceDate_(r[2]),String(r[3]),'IN',Number(r[5]),'TRANSFER_VOID_IN',id,String(r[4]),String(r[7]),reason);
  v2PayCash_(ss,req+'-OUT',v2FinanceDate_(r[2]),String(r[4]),'OUT',Number(r[5]),'TRANSFER_VOID_OUT',id,String(r[3]),String(r[7]),reason);
  sh.getRange(index+2,9).setValue('VOID');sh.getRange(index+2,13).setValue(req);sh.getRange(index+2,14).setValue(reason);
  return Object.assign({ok:true,duplicate:already},v2FinanceSnapshot_(ss,body.period));
})}
function v2FinanceSnapshot_(ss,period){
  const month=String(period||Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM'));
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Use YYYY-MM reporting month');
  const accounts=v2PayAccounts_(ss),categories=v2FinanceCategories_(ss);
  const expenses=v2FinanceExpenseRows_(ss).map(r=>{
    const id=String(r[0]),revision=Number(r[11])||1,amount=Number(r[6])||0;
    return {id,no:String(r[1]),date:v2FinanceDate_(r[3]),payee:String(r[4]||''),description:String(r[5]),amount,accountId:String(r[7]),reference:String(r[8]||''),notes:String(r[9]||''),status:v2Ref_(r[10]),revision,splits:v2FinanceSplits_(ss,id,revision),voidReason:String(r[17]||'')};
  }).reverse();
  const transfers=v2FinanceTransferRows_(ss).map(r=>({id:String(r[0]),date:v2FinanceDate_(r[2]),from:String(r[3]),to:String(r[4]),amount:Number(r[5]),description:String(r[6]||''),reference:String(r[7]||''),status:v2Ref_(r[8]),voidReason:String(r[13]||'')})).reverse();
  const cash=v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(r=>v2Ref_(r[10])==='POSTED').map(r=>({id:String(r[0]),date:v2FinanceDate_(r[2]),accountId:String(r[3]),direction:v2Ref_(r[4]),amount:Number(r[5])||0,sourceType:String(r[6]),sourceId:String(r[7]),counterparty:String(r[8]||''),reference:String(r[9]||''),notes:String(r[11]||'')})).reverse();
  const accountActivity=accounts.map(a=>{
    const own=cash.filter(c=>c.accountId===a.id),inflow=own.filter(c=>c.direction==='IN').reduce((n,c)=>n+c.amount,0),outflow=own.filter(c=>c.direction==='OUT').reduce((n,c)=>n+c.amount,0);
    const periodEntries=own.filter(c=>c.date.slice(0,7)===month);
    return {...a,recordedNet:inflow-outflow,periodIn:periodEntries.filter(c=>c.direction==='IN').reduce((n,c)=>n+c.amount,0),periodOut:periodEntries.filter(c=>c.direction==='OUT').reduce((n,c)=>n+c.amount,0)};
  });
  const operating=expenses.filter(e=>e.status==='ACTIVE'&&e.date.slice(0,7)===month),byCategory=categories.map(c=>({...c,total:operating.reduce((n,e)=>n+e.splits.filter(s=>s.category===c.code).reduce((m,s)=>m+s.amount,0),0)}));
  const currentCash=cash.filter(c=>c.date.slice(0,7)===month),monthIn=currentCash.filter(c=>c.direction==='IN').reduce((n,c)=>n+c.amount,0),monthOut=currentCash.filter(c=>c.direction==='OUT').reduce((n,c)=>n+c.amount,0);
  return {accounts:accountActivity,categories,expenses,transfers,cash:currentCash.slice(0,100),period:month,periodIn:monthIn,periodOut:monthOut,netMovement:monthIn-monthOut,operatingExpenses:operating.reduce((n,e)=>n+e.amount,0),byCategory,openingBalanceKnown:false};
}
