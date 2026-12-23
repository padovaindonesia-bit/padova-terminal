/**
 * PADOVA V2 — Four Workbook Pilot Integrity Check (READ ONLY).
 * All accounting figures remain subject to validation; this checker detects
 * missing or duplicate links that can arise from interrupted writes between
 * independent Google Sheets. It never writes, fixes or deletes transactions.
 * Owner-only: do not expose via the staff API.
 */
function v2PilotAuditSnapshot_(ss) {
  const issues=[],counts={customerPayments:0,supplierPayments:0,expenses:0,transfers:0,dispatches:0,invoices:0,cashEntries:0};
  const add=(severity,module,code,ref,message)=>{
    issues.push({severity,module,code,ref:String(ref||''),message});
  };
  const ledger=v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(r=>String(r[0]||''));
  counts.cashEntries=ledger.length;
  const cashByReq=new Map();
  ledger.forEach(r=>{
    const req=String(r[1]||'');
    if(!req)add('ERROR','Finance','MISSING_CASH_REQUEST',r[0],'Cash entry lacks its unique request ID');
    if(cashByReq.has(req))add('ERROR','Finance','DUPLICATE_CASH_REQUEST',req,'More than one Cash Book entry uses the same request ID');
    else cashByReq.set(req,r);
  });
  const expectCash=(req,sourceType,sourceId,direction,amount,account,module,ref)=>{
    const row=cashByReq.get(String(req));
    if(!row){
      add('ERROR',module,'MISSING_CASH',ref,'Expected '+sourceType+' '+direction+' entry not found in Cash Book');
      return;
    }
    if(String(row[6])!==sourceType||String(row[7])!==String(sourceId)||
       v2Ref_(row[4])!==direction||Number(row[5])!==Number(amount)||
       String(row[3])!==String(account)||v2Ref_(row[10])!=='POSTED'){
      add('ERROR',module,'CASH_MISMATCH',ref,'Posted Cash Book entry does not match the source record');
    }
  };
  v2PayRows_(ss).filter(r=>String(r[0])).forEach(r=>{
    counts.customerPayments++;
    const id=String(r[0]),no=String(r[1]),req=String(r[2]),status=v2Ref_(r[11]);
    expectCash(req,'CUSTOMER_PAYMENT',id,'IN',r[5],r[6],'Sales',no);
    if(status==='VOID')expectCash(r[16],'PAYMENT_VOID',id,'OUT',r[5],r[6],'Sales',no);
    else if(status!=='ACTIVE')add('ERROR','Sales','PAYMENT_STATUS',no,'Customer payment has an unrecognized status');
  });
  v2SupplierPaymentRows_(ss).filter(r=>String(r[0])).forEach(r=>{
    counts.supplierPayments++;
    const id=String(r[0]),no=String(r[1]),req=String(r[2]),status=v2Ref_(r[10]);
    expectCash(req,'SUPPLIER_PAYMENT',id,'OUT',r[5],r[6],'Purchasing',no);
    if(status==='VOID')expectCash(r[16],'SUPPLIER_PAYMENT_VOID',id,'IN',r[5],r[6],'Purchasing',no);
    else if(status!=='ACTIVE')add('ERROR','Purchasing','SUPPLIER_PAYMENT_STATUS',no,'Supplier payment has an unrecognized status');
  });
  const originalSources=new Map();
  for(const event of v2Rows_(v2Sheet_(ss,'Expense Events'),9)){
    if(event[4]==='RECORD')originalSources.set(event[3],v2FinanceSource_(JSON.parse(event[6]).plan));
  }
  const supplierPaid=new Map(v2SupplierPaymentRows_(ss).filter(r=>r[10]==='ACTIVE').map(r=>[String(r[0]),Number(r[5])]));
  v2FinanceExpenseRows_(ss).filter(r=>String(r[0])).forEach(r=>{
    counts.expenses++;
    const id=String(r[0]),no=String(r[1]),req=String(r[2]),status=v2Ref_(r[10]);
    const source=originalSources.get(id)||'OPERATING_EXPENSE';
    const incoming=v2FinanceIncoming_(source);
    if(source==='SUPPLIER_REFUND'&&status!=='VOID'){
      const payment=v2FinanceSavedPlan_(r)[0].paymentId;
      const remaining=(supplierPaid.get(payment)||0)-Number(r[6]);
      if(remaining<0)add('ERROR','Finance','REFUND_LINK',no,'Check linked supplier payment and refund total');
      supplierPaid.set(payment,remaining);
    }
    expectCash(req,source,id,incoming?'IN':'OUT',r[6],r[7],'Finance',no);
    if(status==='VOID')expectCash(r[16],incoming?'RECEIPT_VOID':'EXPENSE_VOID',id,incoming?'OUT':'IN',r[6],r[7],'Finance',no);
    else if(status!=='ACTIVE')add('ERROR','Finance','EXPENSE_STATUS',no,'Expense has an unrecognized status');
  });
  v2FinanceTransferRows_(ss).filter(r=>String(r[0])).forEach(r=>{
    counts.transfers++;
    const id=String(r[0]),req=String(r[1]),status=v2Ref_(r[8]);
    expectCash(req+'-OUT','TRANSFER_OUT',id,'OUT',r[5],r[3],'Finance',id);
    expectCash(req+'-IN','TRANSFER_IN',id,'IN',r[5],r[4],'Finance',id);
    if(status==='VOID'){
      expectCash(String(r[12])+'-IN','TRANSFER_VOID_IN',id,'IN',r[5],r[3],'Finance',id);
      expectCash(String(r[12])+'-OUT','TRANSFER_VOID_OUT',id,'OUT',r[5],r[4],'Finance',id);
    }else if(status==='POSTING')add('REVIEW','Finance','TRANSFER_INCOMPLETE',id,'Transfer still marked POSTING; retry same request before month-end close');
    else if(status!=='ACTIVE')add('ERROR','Finance','TRANSFER_STATUS',id,'Transfer has an unrecognized status');
  });
  const stock=v2Rows_(v2Sheet_(ss,'Stock Movements'),12);
  const dispatchMoves=stock.filter(r=>String(r[4])==='DISPATCH_OUT'&&v2Ref_(r[10])==='POSTED');
  v2DispatchRows_(ss).filter(r=>String(r[0])).forEach(r=>{
    counts.dispatches++;
    const id=String(r[0]),matches=dispatchMoves.filter(m=>String(m[8])===id);
    if(matches.length!==1||v2Code_(matches[0]?.[3])!==v2Code_(r[6])||
       Number(matches[0]?.[6])!==Number(r[7])){
      add('ERROR','Inventory','DISPATCH_MOVEMENT_MISMATCH',id,'Dispatch must have exactly one matching physical stock deduction');
    }
  });
  // The original movement is immutable even if an owner later corrects it.
  // Alert on orphan dispatch movements, not only missing movements.
  const dispatchIds=new Set(v2DispatchRows_(ss).map(r=>String(r[0])));
  dispatchMoves.forEach(r=>{
    if(!dispatchIds.has(String(r[8])))add('ERROR','Inventory','ORPHAN_DISPATCH_MOVEMENT',r[8],'Stock deduction does not match a known dispatch');
  });
  try{v2Integrity_(ss,add,ledger)}catch(e){add('ERROR','Integrity','CHECK_FAILED','',e.message)}
  try{const invoiceState=v2InvoiceSnapshot_(ss);
  counts.invoices=invoiceState.invoices.length;
  invoiceState.orders.forEach(o=>{
    if(o.full&&!o.invoiceIssued)add('REVIEW','Sales','INVOICE_NOT_ISSUED',o.soNo,'Final dispatch complete but invoice was not issued');
  });
  invoiceState.invoices.filter(i=>i.requiresReview).forEach(i=>
    add('REVIEW','Sales','ISSUED_INVOICE_REVIEW',i.invoiceNo,i.reviewReason));
  }catch(e){add('ERROR','Invoices','SNAPSHOT_FAILED','',e.message)}
  const mappings=checkPadovaV2FourWorkbookPilot();
  for(const issue of mappings.failures)add('ERROR','Configuration','MAPPING',issue.tab,issue.error);
  const byLevel={WARNING:issues.filter(i=>i.severity==='WARNING').length,ERROR:issues.filter(x=>x.severity==='ERROR').length,
                 REVIEW:issues.filter(x=>x.severity==='REVIEW').length};
  return {mappings,release:V2_RELEASE,pending:v2Pending_()?.body.requestId||'',closed:v2Closed_(),ok:byLevel.ERROR===0,readyForMonthClose:!byLevel.ERROR&&!byLevel.REVIEW,
    checkedAt:Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd HH:mm:ss'),
    workbooks:4,counts,byLevel,issues};
}


function v2Seal_(ss,end){
  const data=[];
  for(const [name,col,width] of [['Sales Orders',4,13],['Invoices',4,15],['Purchasing',3,20],['Stock Movements',2,12],['Cash Book',2,12],['Dispatches',2,13],['Expenses',3,13],['Payments',3,13],['Supplier Payments',3,13],['Transfers',2,10]]){
    const rows=v2Rows_(v2Sheet_(ss,name),width).filter(r=>r[0]&&v2FinanceDate_(r[col]).slice(0,7)<=end);
    // Status changes from a linked later reversal are allowed.
    const status={Payments:11,'Supplier Payments':10,Transfers:8,Expenses:10}[name];
    for(const r of rows)if(status!==undefined)r[status]='';
    data.push(rows);
    if(name==='Sales Orders'){
      const set=new Set(rows.map(r=>r[0]));
      data.push(v2SOLineRows_(ss).filter(r=>set.has(r[1])));
    }
  }
  return v2Hash_(JSON.stringify(data));
}
function v2Integrity_(ss,add,ledger){
  const read=(n,w)=>v2Rows_(v2Sheet_(ss,n),w).filter(r=>r[0]);
  const heads=read('Sales Orders',13),lines=read('SO Lines',11),changes=read('SO Changes',10),
    payments=read('Payments',21),suppliers=read('Supplier Payments',20),stock=read('Stock Movements',12),
    invoices=read('Invoices',15),moves=read('Dispatches',13),expenses=read('Expenses',18),transfers=read('Transfers',14);
  const error=(code,id,msg)=>add('ERROR','Integrity',code,id,msg);
  const control=v2Props_().getProperty(V2_CLOSE);
  if(control){
    const c=JSON.parse(control);
    if(v2Seal_(ss,c.through)!==c.seal)error('CLOSED_PERIOD_CHANGED',c.through,'Compare with signed close before continuing.');
  }
  if(v2Pending_())error('PENDING_WRITE',v2Pending_().body.requestId,'Resume the original transaction.');
  for(const [name,rows,keys] of [['Sales Orders',heads,[0,1,11]],['Lines',lines,[0]],['Invoices',invoices,[0,1,2]],['Dispatches',moves,[0,1]],['Payments',payments,[0,1,2]],['Supplier Payments',suppliers,[0,1,2]],['Stock Movements',stock,[0,1]],['Expenses',expenses,[0,1,2]],['Transfers',transfers,[0,1]],['Cash Book',ledger,[0]],['Purchases',read('Purchasing',20),[0,16]],['SO Changes',changes,[0,1]],['Item Master',read('Item Master',7),[0]]]){
    for(const key of keys){
      const seen=new Set();
      for(const r of rows){
        if(!r[key])continue;
        if(seen.has(r[key]))error('DUPLICATE_ID',r[key],name+' column '+(key+1));
        seen.add(r[key]);
      }
    }
  }
  const ids=new Set(heads.map(h=>h[0])),paid=new Map(),sources=new Set([...payments,...suppliers,...expenses,...transfers].map(r=>r[0]));
  const management=p2Log_();
  if(management)for(const r of v2Rows_(management,3)){
    const e=JSON.parse(r[2]);sources.add(e.id);
    const matches=ledger.filter(c=>c[7]===e.id);
    if(e.cash?(matches.length!==1||matches[0][6]!==e.cash||matches[0][3]!==e.account||(matches[0][4]==='IN'?1:-1)*matches[0][5]!==e.delta):matches.length)
      error('MANAGEMENT_CASH',e.id,'Check management event against ledger');
  }
  for(const l of lines)if(!ids.has(l[1]))error('ORPHAN_LINE',l[0],'Missing order');
  for(const c of ledger)if(!sources.has(c[7]))error('ORPHAN_CASH',c[0],'Missing source');
  for(const [rows,tab,events,col,rev,status] of [[payments,'Payment Allocations','Payment Changes',4,12,11],[suppliers,'Supplier Payment Allocations','Supplier Payment Events',5,11,10]]){
    const allocations=read(tab,col+3),audit=read(events,9);
    for(const a of allocations)if(!rows.some(p=>p[0]===a[1]))error('ORPHAN_ALLOCATION',a[0],tab);
    for(const p of rows){
      const active=p[status]==='ACTIVE',a=allocations.filter(x=>x[1]===p[0]&&Number(x[col+1])===Number(p[rev]));
      if(!audit.some(e=>e[1]===p[2]&&e[3]===p[0]))error('MISSING_PAYMENT_EVENT',p[1],events);
      if(a.reduce((n,x)=>n+Number(x[col]),0)>p[5])error('OVERALLOCATED',p[1],tab);
      if(active&&col===4)for(const x of a){
        if(!ids.has(x[2]))error('MISSING_ORDER',p[1],x[3]);
        paid.set(x[2],(paid.get(x[2])||0)+Number(x[4]));
      }
      const reversals=ledger.filter(c=>c[7]===p[0]&&String(c[6]).includes('_VOID'));
      if(active?(reversals.length||p[16]):(!p[16]||reversals.length!==1||!audit.some(e=>e[1]===p[16]&&e[3]===p[0]&&e[4]==='VOID')))
        error('VOID_INCOMPLETE',p[1],'Inspect original cancellation ID, reversal and audit event.');
    }
  }
  const expLog=read('Expense Events',9),invLog=read('Invoice Events',8);
  for(const r of expenses)if(!expLog.some(x=>x[3]===r[0]&&x[1]===r[2]))error('EXPENSE_EVENT',r[1],'Missing record event');
  const all=v2AllDispatchStats_(ss),catalog=read('Item Master',7),reserved=v2Reservations_(ss,all).total;
  for(const h of heads){
    const a=lines.filter(l=>l[1]===h[0]&&l[8]!=='REMOVED'),amount=paid.get(h[0])||0;
    if(!a.length)error('EMPTY_ORDER',h[1],'Header without active lines');
    if(!changes.some(e=>e[1]===h[11]&&e[3]===h[0]))error('MISSING_SO_EVENT',h[1],'Missing current revision');
    if(amount&&v2Ref_(h[2])==='CANCELLED')error('CANCELLED_PAID',h[1],'Resolve allocations');
    const total=a.reduce((n,l)=>n+l[3]*l[6]+Number(l[7]),Number(h[6])+Number(h[7]));
    if(total<amount)error('NEGATIVE_DUE',h[1],'Payment exceeds order by Rp'+(amount-total));
    for(const l of a)if(v2LineShipped_(all,h[0],l[0],l[2],a)>l[3])error('OVERDELIVERED',h[1],l[2]);
  }
  if(stock.length>=1800||catalog.length>=180)add('REVIEW','Inventory','FORMULA_LIMIT','Current Stock','Check bounded legacy formulas before the next close');
  for(const m of stock)if(!catalog.some(i=>i[0]===m[3])||!['IN','OUT'].includes(m[5])||!(m[6]>0))error('INVALID_MOVEMENT',m[0],m[3]);
  for(const i of catalog){
    const free=stock.filter(m=>m[3]===i[0]&&m[10]==='POSTED').reduce((a,m)=>a+(m[5]==='IN'?1:-1)*m[6],Number(i[4])||0),r=reserved.get(v2Code_(i[0]))||0;
    const expected=heads.filter(h=>v2Ref_(h[2])==='CONFIRMED').reduce((n,h)=>{
      const active=lines.filter(l=>l[1]===h[0]&&l[8]!=='REMOVED');
      return n+active.filter(l=>l[2]===i[0]).reduce((sum,l)=>sum+l[3]-v2LineShipped_(all,h[0],l[0],l[2],active),0);
    },0);
    if(expected!==r)error('RESERVATION_MISMATCH',i[0],'Expected '+expected+', reserved '+r);
    if(free<0)error('NEGATIVE_STOCK',i[0],String(free));
    else if(r>free)add('WARNING','Production','TO_PRODUCE',i[0],(r-free)+' '+i[3]+' needed · on hand '+free+' · reserved '+r);
  }
  for(const d of all.dispatches){
    if(!ids.has(d.soId)||d.net<0||!d.posted||d.soLineId&&!lines.some(l=>l[0]===d.soLineId&&l[1]===d.soId&&l[2]===d.itemCode))error('INVALID_DISPATCH',d.id,d.soNo);
    if(!d.sjNo||d.sjNo==='0')add('REVIEW','Dispatch','PAPER_REFERENCE',d.soNo,'Check physical document number');
  }
  for(const i of invoices){
    if(!ids.has(i[2])||!invLog.some(r=>r[2]===i[0]))error('INVOICE_LINK',i[1],'Missing order or issue event');
    const original=JSON.parse(i[9]).deliveryReferences||[],related=all.dispatches.filter(d=>d.soId===i[2]);
    if(i[5]==='AUTO_FINAL_DISPATCH'&&!related.some(d=>d.lastEdit)&&original.some(ref=>!related.some(d=>d.sjNo===String(ref))))add('REVIEW','Dispatch','INVOICE_REFERENCE',i[1],'Compare delivery documents');
  }
  for(const bill of v2SupplierBills_(ss))if(bill.overallocated)error('SUPPLIER_OVERPAID',bill.invoice,'Overallocated '+bill.overallocated);
  for(const t of transfers.concat(expenses)){
    const status=t.length===14?t[8]:t[10];
    if(status==='ACTIVE'&&ledger.some(c=>c[7]===t[0]&&String(c[6]).includes('_VOID')))error('PARTIAL_REVERSAL',t[0],'Retry original request');
  }
  const purchases=v2OwnerData_(ss);
  for(const p of purchases.purchases)if(p.status!=='MATCHED')add('WARNING','Purchasing','UNMATCHED_PURCHASE',p.invoice,p.status);
  for(const r of purchases.receipts){
    if(r.allocatedQty>r.netQty)error('OVERMATCHED',r.id,r.itemCode);
    if(r.availableQty>0)add('WARNING','Inventory','UNMATCHED_RECEIPT',r.id,r.itemCode+' '+r.availableQty);
  }
}
