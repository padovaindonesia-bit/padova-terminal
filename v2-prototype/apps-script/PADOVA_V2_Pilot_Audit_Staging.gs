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
  const invoiceState=v2InvoiceSnapshot_(ss);
  counts.invoices=invoiceState.invoices.length;
  invoiceState.orders.forEach(o=>{
    if(o.full&&!o.invoiceIssued)add('REVIEW','Sales','INVOICE_NOT_ISSUED',o.soNo,'Final dispatch complete but invoice was not issued');
  });
  invoiceState.invoices.filter(i=>i.requiresReview).forEach(i=>
    add('REVIEW','Sales','ISSUED_INVOICE_REVIEW',i.invoiceNo,i.reviewReason));
  const byLevel={ERROR:issues.filter(x=>x.severity==='ERROR').length,
                 REVIEW:issues.filter(x=>x.severity==='REVIEW').length};
  return {ok:byLevel.ERROR===0,readyForMonthClose:issues.length===0,
    checkedAt:Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd HH:mm:ss'),
    workbooks:4,counts,byLevel,issues};
}
