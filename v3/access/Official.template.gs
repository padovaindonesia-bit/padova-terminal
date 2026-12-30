const V3_FIELD=false;
const V2_STAGING_SPREADSHEET_ID = '__BOOK_inventory__';
const V2_SPLIT_BOOK_IDS = Object.freeze({
  sales: '__BOOK_sales__',
  inventory: '__BOOK_inventory__',
  purchasing: '__BOOK_purchasing__',
  finance: '__BOOK_finance__'
});
const V2_SPLIT_SHEET_GROUPS = Object.freeze({
  'Sales Orders':'sales','SO Lines':'sales','SO Changes':'sales',
  'Dispatches':'sales','Payments':'sales',
  'Payment Allocations':'sales','Payment Changes':'sales',
  'Invoices':'sales','Invoice Lines':'sales','Invoice Events':'sales',
  'Item Master':'inventory','Current Stock':'inventory',
  'Goods Receipts':'inventory','Receipt Reversals':'inventory',
  'Stock Movements':'inventory','Test Checks':'inventory',
  'Purchasing':'purchasing','Purchase Receipt Links':'purchasing',
  'Purchase Save Requests':'purchasing',
  'Supplier Payments':'purchasing','Supplier Payment Allocations':'purchasing',
  'Supplier Payment Events':'purchasing','Supplier Invoice Terms':'purchasing',
  'Payment Accounts':'finance','Cash Book':'finance',
  'Expense Categories':'finance','Expenses':'finance',
  'Expense Splits':'finance','Expense Events':'finance','Transfers':'finance'
});
const V2_OWNER_EMAIL = '__OFFICIAL_OWNER__';
const V2_HEADER = {
  'Goods Receipts': ['Receipt ID','Received Date','Item Code','Qty Received','Unit','Supplier','Supplier Doc Ref','Recorded By','Status','Linked Purchase ID','Notes','Client Request ID'],
  'Receipt Reversals': ['Reversal ID','Date','Receipt ID','Item Code','Qty','Supplier Doc Ref','Staff ID','Client Request ID'],
  'Stock Movements': ['Movement ID','Request ID','Movement Date','Item Code','Movement Type','Direction','Qty','Unit','Source Ref','Recorded By','Status','Reason'],
  'Purchase Receipt Links': ['Link ID','Purchase ID','Receipt ID','Item Code','Matched Qty','Linked At','Purchase Revision'],
  'Purchasing': ['Purchase ID','Supplier','Supplier Invoice No','Invoice Date','Item Code','Invoice Qty','Invoice Unit','Stock Qty','Stock Unit','Unit Cost','Invoice Amount','Goods Receipt ID','Payment Status','Notes','Match Status','Updated At','Client Request ID','Revision','Payload Hash','Match Mode'],
  'Purchase Save Requests': ['Client Request ID','Purchase ID','Payload Hash','Saved At','Revision'],
  'Sales Orders': ['SO ID','SO No','Status','Customer','Order Date','Notes','Shipping Charge','Other Charge','Payment Terms','Revision','Updated At','Client Request ID','Payload Hash'],
  'SO Lines': ['SO Line ID','SO ID','Item Code','Ordered Qty','Unit','Notes','Unit Price','Adjustment (+/-)','Line Status','Updated At','Adjustment Reason'],
  'SO Changes': ['Change ID','Client Request ID','Changed At','SO ID','SO No','Revision','Action','Before JSON','After JSON','Changed By'],
  'Dispatches': ['Dispatch ID','Client Request ID','Dispatched At','SO ID','SO No','Surat Jalan No','Item Code','Qty','Unit','Recorded By','Status','Evidence URL','Notes']
};
// These editor functions are ALSO visible to google.script.run when HTML is
// hosted here. Always enforce the owner's signed-in identity on the server.
function provisionPadovaV2TestDevice(){v2AuthorizeOwner_();return v2ProvisionStagingDevice_()}
function v2AuthorizeOwner_(){
  const email=String(webPrincipal_()||'').trim().toLowerCase();
  if(email!==V2_OWNER_EMAIL)throw Error('Only the Padova owner can perform this action');
}

/** Run once from the owner-controlled Apps Script editor on a staging copy. */


/**
 * Owner-only provisioning. Run from script editor, then privately enter the
 * resulting token on the test device. Never place the token in GitHub or URLs.
 */
function v2ProvisionStagingDevice_(){
  throw Error('Use Staff tablet activation on the V3 owner dashboard');
}
function v2ManageStaffDevice(body){
  v2AuthorizeOwner_();
  const properties=PropertiesService.getScriptProperties(),key='V3_STAFF_BROWSER_V1';
  if(body?.action==='status')return {active:Boolean(properties.getProperty(key))};
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    if(body?.action==='revoke')properties.deleteProperty(key);
    else if(body?.action==='activate'){
      const fingerprint=String(body.fingerprint||'').replace(/[ -]/g,'').toLowerCase();
      if(!/^[a-f0-9]{32}$/.test(fingerprint))throw Error('Enter the 32-character tablet ID');
      properties.setProperty(key,fingerprint);
    }else throw Error('Unknown tablet action');
    return {active:Boolean(properties.getProperty(key))};
  }finally{lock.releaseLock()}
}

function v2StaffApi(body){
  try{
    if(!body||typeof body!=='object')throw Error('Invalid request');
    if(websiteRole_!=='staff')v2AuthorizeStaff_(body.deviceToken);
    if(body.action==='deviceStatus')return {ok:true};
    if(v2Pending_())throw Error('Owner recovery required');
    if(body.action==='stockChoices'){
      if(!['RAW_MATERIAL','FINISHED_GOODS'].includes(body.itemType))throw Error('Choose a stock activity');
      const items=v2Rows_(v2Sheet_(v2Open_(),'Item Master'),7).filter(r=>r[0]&&v2Ref_(r[5])==='YES')
        .map(v2CatalogItem_).filter(i=>i.itemType===body.itemType)
        .map(i=>({code:i.itemCode,name:i.itemName}));
      return {ok:true,items};
    }
    if(body.action==='itemLookup'){
      const ss=v2Open_(),item=v2FindItem_(ss,body.itemCode);
      if(body.itemType&&body.itemType!==item.itemType)throw Error('Item does not match selected activity');
      const stats=v2ItemStats_(ss,item);
      return {ok:true,itemCode:item.itemCode,itemName:item.itemName,itemType:item.itemType,unit:item.unit,stockAfter:stats.stock,todayQty:item.itemType==='FINISHED_GOODS'?stats.todayFinished:stats.todayMaterial};
    }
    if(body.action==='dispatchChoices')return Object.assign({ok:true},v2DispatchChoices_(v2Open_()));
    if(body.action==='dispatchLookup')return Object.assign({ok:true},v2DispatchLookup_(v2Open_(),body.soNo));
    if(!body.requestId||!body.staffId)throw Error('Request ID and staff ID required');
    if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(String(body.requestId))){
      throw Error('Invalid request ID');
    }
    if(body.action==='dispatchBatchConfirm')return Object.assign({ok:true},v2DispatchBatch_(body,false));
    if(body.action==='dispatchConfirm')return Object.assign({ok:true},v2Dispatch_(body,false));
    const result=body.action==='stockIn'?v2StockIn_(body):body.action==='stockOut'?v2StockOut_(body):null;
    if(!result)throw Error('Unsupported staff action');
    return Object.assign({ok:true},result);
  }catch(err){return {ok:false,message:String(err&&err.message||err)}}
}

function v2Json_(value){return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON)}
function v2Hash_(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(s)).map(function(b){return ('0'+(b&255).toString(16)).slice(-2)}).join('')}
function v2AuthorizeStaff_(token){
  const expected=PropertiesService.getScriptProperties().getProperty('V3_STAFF_BROWSER_V1');
  if(!expected||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||
     v2Hash_(token).slice(0,32)!==expected)throw Error('Device not authorized');
}
// Staff-entered references are text, never spreadsheet formulas. Keep the
// visible supplier reference as entered; strip only the safe apostrophe when
// comparing it with a previously stored reference.
function v2SafeText_(input,maxLength){
  const value=String(input??'').trim();
  if(value.length>(maxLength||100))throw Error('Entered text is too long');
  if(/[\r\n\t]/.test(value))throw Error('Use a single line of text');
  return /^[=+\-@]/.test(value)?"'"+value:value;
}
/**
 * A request-scoped workbook adapter. All existing module functions retain
 * their (ss, sheetName) contract while getSheetByName/insertSheet are routed.
 * Cache one spreadsheet handle per workbook per request; never try to store
 * mutable/global handles between Apps Script executions.
 * Unrecognized sheets fail closed and can NEVER fall back to the old sandbox.
 */
function v2Open_(){
  const cache={};
  function bookFor_(name){
    const group=V2_SPLIT_SHEET_GROUPS[String(name||'')];
    if(!group)throw Error('Unregistered PADOVA sheet: '+name);
    const id=V2_SPLIT_BOOK_IDS[group];
    if(!id)throw Error('PADOVA workbook not configured: '+group);
    if(!cache[id]){
      const book=SpreadsheetApp.openById(id);
      if(!book||book.getId()!==id)throw Error('PADOVA workbook mismatch: '+group);
      cache[id]=book;
    }
    return cache[id];
  }
  return {
    getId:()=>V2_STAGING_SPREADSHEET_ID,
    getSheetByName:name=>bookFor_(name).getSheetByName(name),
    insertSheet:name=>bookFor_(name).insertSheet(name)
  };
}
function v2Sheet_(ss,name){
  const sheet=ss.getSheetByName(name);
  if(!sheet)throw Error('Missing PADOVA sheet: '+name);
  return sheet;
}
/**
 * Owner-run, READ-ONLY preflight for the four-book pilot.
 * Checks all registered destinations, workbook IDs and their expected
 * column headings. It never writes to Sheets or changes the current app.
 * Returns a compact set of actionable failures before opening any pilot UI.
 */
function checkPadovaV2FourWorkbookPilot(){
  v2AuthorizeOwner_();
  const ss=v2Open_(),failures=[],checked=[];
  Object.keys(V2_SPLIT_SHEET_GROUPS).forEach(function(name){
    try{
      const sheet=v2Sheet_(ss,name);
      const group=V2_SPLIT_SHEET_GROUPS[name];
      const expectedId=V2_SPLIT_BOOK_IDS[group];
      const actualId=sheet.getParent().getId();
      if(actualId!==expectedId)throw Error('Wrong workbook: '+actualId);
      const expected=V2_HEADER[name]||
        (typeof V2_PAYMENT_HEADER!=='undefined'?V2_PAYMENT_HEADER[name]:null)||
        (typeof V2_INVOICE_HEADER!=='undefined'?V2_INVOICE_HEADER[name]:null)||
        (typeof V2_FINANCE_HEADER!=='undefined'?V2_FINANCE_HEADER[name]:null)||
        (typeof V2_SUPPLIER_HEADER!=='undefined'?V2_SUPPLIER_HEADER[name]:null);
      if(expected){
        const actual=sheet.getRange(1,1,1,expected.length).getDisplayValues()[0];
        expected.forEach(function(label,index){
          if(actual[index]!==label)throw Error('Header '+(index+1)+' expected '+label+', found '+actual[index]);
        });
      }
      checked.push({tab:name,workbook:group,rows:sheet.getLastRow()});
    }catch(e){failures.push({tab:name,error:String(e.message||e)})}
  });
  return {ok:failures.length===0,registered:checked.length+failures.length,
    checked:checked.length,failures:failures};
}
function v2Rows_(sheet,n){if(sheet.reportRows)return sheet.reportRows(n);const last=sheet.getLastRow();return last<2?[]:sheet.getRange(2,1,last-1,n).getValues()}
function v2Id_(prefix){return prefix+'-'+Utilities.getUuid()}
function v2Qty_(q){const n=Number(q);if(!Number.isFinite(n)||n<=0)throw Error('Quantity must be greater than zero');return n}
function v2Code_(s){return String(s||'').trim().toUpperCase()}
function v2Ref_(s){return String(s||'').trim().replace(/^'(?=[=+\-@])/,'').toUpperCase()}
function v2Lock_(body,action){
  if(!action){action=body;body={}}
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    v2Props_().setProperty('P2_DIRTY','1');v2Props_().setProperty('V3_REV',Utilities.getUuid());
    if(body.deviceToken)v2AuthorizeStaff_(body.deviceToken);
    const ss=v2Open_(),pending=v2Pending_();
    if(pending){
      if(body.action==='resumePhase1'){
        v2AuthorizeOwner_();
        if(body.requestId!==pending.body.requestId)throw Error('Refresh diagnostics before recovery');
      }else if(v2RequestHash_(body)!==pending.hash)throw Error('Pending transaction. Owner must resume it in diagnostics.');
      const recovered=v2Replay_(ss,pending);v3SyncBills_(ss);return recovered;
    }
    v2PeriodGuard_(ss,body);
    const result=action(ss);
    if(['savePurchase','saveInvoicePurchase','paySupplier','voidSupplierPayment','reallocateSupplierPayment','setSupplierDue'].includes(body.action))v3SyncBills_(ss);
    SpreadsheetApp.flush();return result
  }
  finally{try{v2Props_().setProperty('V3_REV',Utilities.getUuid())}finally{lock.releaseLock()}}
}
function v2FindItem_(ss,code,masterRows,allowInactive){
  // A snapshot can safely reuse one read-only catalog result across all SO lines.
  // Mutating actions still use a fresh Sheet read when no catalog is supplied.
  const item=(masterRows||v2Rows_(v2Sheet_(ss,'Item Master'),7)).find(r=>v2Code_(r[0])===v2Code_(code));
  if(!item||(!allowInactive&&v2Ref_(item[5])!=='YES'))throw Error('Item not active or not found');
  return v2CatalogItem_(item);
}
function v2CatalogItem_(item){
  const type=v2Code_(item[2]).replace(/[ -]/g,'_');
  const itemType=['FINISHED_GOODS','FINISHED_GOOD','FINISHED_PRODUCT'].includes(type)?'FINISHED_GOODS':
    ['RAW_MATERIAL','RAW_MATERIALS','MATERIAL','PACKAGING'].includes(type)?'RAW_MATERIAL':'';
  if(!itemType)throw Error('Item type must be Raw Material or Finished Goods');
  return {itemCode:String(item[0]),itemName:String(item[1]),itemType,active:v2Ref_(item[5])==='YES',category:type==='PACKAGING'?'PACKAGING':itemType,unit:String(item[3]),opening:Number(item[4])||0};
}
function v2Movement_(ss,requestId){return v2Rows_(v2Sheet_(ss,'Stock Movements'),12).find(r=>String(r[1])===String(requestId))}
function v2ItemStats_(ss,item){
  const code=v2Code_(item.itemCode);
  const today=Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd');
  const result={stock:Number(item.opening)||0,todayFinished:0,todayMaterial:0};
  v2Rows_(v2Sheet_(ss,'Stock Movements'),12).forEach(function(r){
    if(v2Code_(r[3])!==code||r[10]!=='POSTED')return;
    const qty=Number(r[6])||0;
    result.stock+=(r[5]==='IN'?1:-1)*qty;
    const date=r[2] instanceof Date?Utilities.formatDate(r[2],'Asia/Jakarta','yyyy-MM-dd'):String(r[2]||'').slice(0,10);
    if(date===today){
      if(r[4]==='PRODUCTION_FINISHED')result.todayFinished+=qty;
      if(r[4]==='PRODUCTION_CORRECTION_OUT')result.todayFinished-=qty;
      if(r[4]==='MATERIAL_ISSUE')result.todayMaterial+=qty;
      if(r[4]==='MATERIAL_ISSUE_CORRECTION_IN')result.todayMaterial-=qty;
    }
  });
  return result;
}
function v2Stock_(ss,item){return v2ItemStats_(ss,item).stock}
function v2AppendMovement_(ss,requestId,item,type,direction,qty,source,staff,reason){
  const previous=v2Movement_(ss,requestId);
  if(previous){
    if(previous[4]!==type||v2Code_(previous[3])!==v2Code_(item.itemCode)||Number(previous[6])!==qty)throw Error('Request ID reused for a different stock transaction');
    return {id:String(previous[0]),duplicate:true,stock:v2Stock_(ss,item)};
  }
  const current=v2Stock_(ss,item);
  if(direction==='OUT'&&current<qty)throw Error('Insufficient stock');
  const id=v2Id_('MOV');
  v2Sheet_(ss,'Stock Movements').appendRow([id,requestId,new Date(),item.itemCode,type,direction,qty,item.unit,source,staff,'POSTED',reason||'']);
  return {id,duplicate:false,stock:current+(direction==='IN'?qty:-qty)};
}
function v2ReceiptByRequest_(ss,req){return v2Rows_(v2Sheet_(ss,'Goods Receipts'),12).find(r=>String(r[11])===String(req))}
function v2StockIn_(body){return v2Lock_(body,function(ss){
  const item=v2FindItem_(ss,body.itemCode),qty=v2Qty_(body.qty),req=String(body.requestId),staff=v2SafeText_(body.staffId,80),doc=v2SafeText_(body.supplierDoc,120);
  if(body.itemType&&body.itemType!==item.itemType)throw Error('Item category changed; look up the item again');
  if(item.itemType==='FINISHED_GOODS'){
    if(!Number.isInteger(qty))throw Error('Finished goods must be recorded in whole units');
    if(doc)throw Error('Finished production does not use a supplier invoice number');
    const day=Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd');
    const movement=v2AppendMovement_(ss,req,item,'PRODUCTION_FINISHED','IN',qty,'PROD-'+day,staff,'Finished and packed');
    return {movementId:movement.id,duplicate:movement.duplicate,stockAfter:movement.stock,movementType:'PRODUCTION_FINISHED'};
  }
  // A raw-material MASUK without a supplier reference is never a new receipt:
  // it can only correct raw material recorded as used earlier *today*.
  // This keeps receipt stock and production corrections separate, while
  // preserving the staff's familiar MASUK/KELUAR controls.
  if(!doc){
    const prior=v2Movement_(ss,req);
    if(prior){
      if(prior[4]!=='MATERIAL_ISSUE_CORRECTION_IN'||v2Code_(prior[3])!==v2Code_(item.itemCode)||Number(prior[6])!==qty){
        throw Error('Request ID already used for another action');
      }
      return {movementId:String(prior[0]),duplicate:true,stockAfter:v2Stock_(ss,item),movementType:'MATERIAL_ISSUE_CORRECTION_IN'};
    }
    if(qty>v2ItemStats_(ss,item).todayMaterial){
      throw Error('Supplier invoice or sales order reference is required for receipts; material correction exceeds usage recorded today');
    }
    const day=Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd');
    const correction=v2AppendMovement_(ss,req,item,'MATERIAL_ISSUE_CORRECTION_IN','IN',qty,'MATERIAL-'+day,staff,'Same-day material usage correction');
    return {movementId:correction.id,duplicate:correction.duplicate,stockAfter:correction.stock,movementType:'MATERIAL_ISSUE_CORRECTION_IN'};
  }
  const previous=v2Movement_(ss,req);
  if(previous&&(previous[4]!=='GOODS_RECEIPT'||v2Code_(previous[3])!==v2Code_(item.itemCode)||Number(previous[6])!==qty))throw Error('Request ID already used for a different transaction');
  let receipt=v2ReceiptByRequest_(ss,req);
  if(previous&&!receipt)throw Error('Previous receipt record missing; ask owner to review');
  if(receipt&&v2Ref_(receipt[6])!==v2Ref_(doc))throw Error('Request ID reused with a different supplier reference');
  if(!receipt){
    const id=v2Id_('GR');
    receipt=[id,new Date(),item.itemCode,qty,item.unit,'',doc,staff,'ACTIVE','','',req];
    v2Sheet_(ss,'Goods Receipts').appendRow(receipt);
  }
  const movement=v2AppendMovement_(ss,req,item,'GOODS_RECEIPT','IN',Number(receipt[3]),String(receipt[0]),staff,'');
  return {receiptId:String(receipt[0]),movementId:movement.id,duplicate:movement.duplicate,stockAfter:movement.stock};
})}
// Retain this internal name for older regression fixtures. The stock-in
// handler decides the movement type from Item Master, never from staff input.
function v2Receive_(body){return v2StockIn_(body)}

function v2ReversedQty_(ss,receiptId){return v2Rows_(v2Sheet_(ss,'Receipt Reversals'),8).filter(r=>String(r[2])===String(receiptId)).reduce((n,r)=>n+Number(r[4]||0),0)}
function v2AllocatedQty_(ss,receiptId){return v2OwnerData_(ss).receipts.find(r=>r.id===String(receiptId))?.allocatedQty||0}
function v2OutReceipt_(ss,body,item,qty){
  const req=String(body.requestId),reference=v2Ref_(body.supplierDoc),staff=v2SafeText_(body.staffId,80);
  // Crash recovery: a movement may have been written before its reversal rows.
  const existing=v2Movement_(ss,req);
  if(existing){
    if(existing[4]!=='CORRECTION_OUT'||v2Code_(existing[3])!==v2Code_(item.itemCode)||Number(existing[6])!==qty)throw Error('Request ID already used for another action');
    const priorPlan=JSON.parse(String(existing[8]||'[]'));
    const receiptRows=v2Rows_(v2Sheet_(ss,'Goods Receipts'),12);
    if(priorPlan.some(a=>!receiptRows.some(r=>String(r[0])===String(a.receiptId)&&v2Ref_(r[6])===reference))){
      throw Error('Request ID reused with a different supplier reference');
    }
    v2EnsureReversals_(ss,priorPlan,item,body);
    return {duplicate:true,movementId:String(existing[0]),stockAfter:v2Stock_(ss,item)};
  }
  let remaining=qty;
  const activeAllocations=new Map(v2OwnerData_(ss).receipts.map(r=>[r.id,r.allocatedQty]));
  const lines=v2Rows_(v2Sheet_(ss,'Goods Receipts'),12).filter(r=>v2Code_(r[2])===v2Code_(item.itemCode)&&v2Ref_(r[6])===reference).reverse();
  const allocation=[];
  for(const r of lines){
    const available=Number(r[3])-v2ReversedQty_(ss,r[0])-(activeAllocations.get(String(r[0]))||0);
    const take=Math.min(remaining,Math.max(0,available));
    if(take>0){allocation.push({receiptId:String(r[0]),qty:take});remaining-=take}
    if(remaining<=0)break;
  }
  if(remaining>0)throw Error('No sufficient unmatched receipt for this invoice and item; ask owner to review');
  // The posted movement stores the full reversal plan. Should subsequent sheet
  // writes fail, a retry uses this same plan rather than deducting again.
  const movement=v2AppendMovement_(ss,req,item,'CORRECTION_OUT','OUT',qty,JSON.stringify(allocation),staff,'Receipt correction');
  v2EnsureReversals_(ss,allocation,item,body);
  return {movementId:movement.id,duplicate:movement.duplicate,stockAfter:movement.stock,reversedReceiptIds:allocation.map(a=>a.receiptId)};
}
function v2EnsureReversals_(ss,allocation,item,body){
  const req=String(body.requestId),staff=v2SafeText_(body.staffId,80),doc=v2SafeText_(body.supplierDoc,120);
  const sheet=v2Sheet_(ss,'Receipt Reversals');
  const done=v2Rows_(sheet,8).filter(r=>String(r[7])===req);
  allocation.forEach(function(a){
    if(!done.some(r=>String(r[2])===String(a.receiptId))){
      sheet.appendRow([v2Id_('REV'),new Date(),a.receiptId,item.itemCode,a.qty,doc,staff,req]);
    }
  });
}
function v2StockOut_(body){return v2Lock_(body,function(ss){
  const item=v2FindItem_(ss,body.itemCode),qty=v2Qty_(body.qty),req=String(body.requestId),staff=v2SafeText_(body.staffId,80);
  if(body.itemType&&body.itemType!==item.itemType)throw Error('Item category changed; look up the item again');
  if(item.itemType==='FINISHED_GOODS'){
    if(!Number.isInteger(qty))throw Error('Finished goods correction must use whole units');
    if(v2Ref_(body.supplierDoc))throw Error('Finished production correction does not use supplier documents');
    const prior=v2Movement_(ss,req);
    if(prior){
      if(prior[4]!=='PRODUCTION_CORRECTION_OUT'||v2Code_(prior[3])!==v2Code_(item.itemCode)||Number(prior[6])!==qty){
        throw Error('Request ID already used for another action');
      }
      return {movementId:String(prior[0]),duplicate:true,stockAfter:v2Stock_(ss,item)};
    }
    const available=v2ItemStats_(ss,item).todayFinished;
    if(qty>available)throw Error('Production correction exceeds finished goods recorded today');
    const date=Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd');
    const change=v2AppendMovement_(ss,req,item,'PRODUCTION_CORRECTION_OUT','OUT',qty,'PROD-'+date,staff,'Same-day production entry correction');
    return {movementId:change.id,duplicate:change.duplicate,stockAfter:change.stock,movementType:'PRODUCTION_CORRECTION_OUT'};
  }
  if(v2Ref_(body.supplierDoc))return v2OutReceipt_(ss,body,item,qty);
  const existing=v2Movement_(ss,req);
  if(existing){
    if(existing[4]!=='MATERIAL_ISSUE'||v2Code_(existing[3])!==v2Code_(item.itemCode)||Number(existing[6])!==qty){
      throw Error('Request ID already used for a different stock transaction');
    }
    return {movementId:String(existing[0]),duplicate:true,stockAfter:v2Stock_(ss,item)};
  }
  const movement=v2AppendMovement_(ss,req,item,'MATERIAL_ISSUE','OUT',qty,'',staff,'');
  return {movementId:movement.id,duplicate:movement.duplicate,stockAfter:movement.stock};
})}

/**
 * Dispatch foundation: physical departures are separate from reservations,
 * preparation, delivery acknowledgement, and sales/invoice recognition.
 * The only physical stock source remains POSTED Stock Movements.
 */
function v2SO_(ss,number){
  const ref=v2Ref_(number);
  if(!ref)throw Error('Masukkan nomor Sales Order');
  const rows=v2Rows_(v2Sheet_(ss,'Sales Orders'),6);
  const matches=rows.filter(r=>v2Ref_(r[1])===ref||v2Ref_(r[0])===ref);
  if(matches.length!==1)throw Error(matches.length?'Nomor SO tidak unik':'Sales Order tidak ditemukan');
  const r=matches[0];
  return {id:String(r[0]),no:String(r[1]),status:v2Ref_(r[2]),customer:String(r[3]||'')};
}
function v2SOLineRows_(ss){return v2Rows_(v2Sheet_(ss,'SO Lines'),11)}
function v2SOActiveLines_(ss,id){return v2SOLineRows_(ss).filter(r=>String(r[1])===id&&v2Ref_(r[8])!=='REMOVED')}
/** SO Line ID is the fulfillment identity. An Item Code is only the inventory identity. */
function v2LineShipped_(all,soId,lineId,code,activeLines){
  const peers=(activeLines||[]).filter(r=>v2Code_(r[2])===v2Code_(code));
  const own=all.dispatches.filter(d=>String(d.soId)===String(soId)&&String(d.soLineId||'')===String(lineId));
  const legacy=all.dispatches.filter(d=>String(d.soId)===String(soId)&&
    !d.soLineId&&v2Code_(d.itemCode)===v2Code_(code));
  if(peers.length>1&&legacy.some(d=>d.net!==0))
    throw Error('Legacy dispatch for duplicate item code cannot identify size; owner must reconcile SO lines');
  return own.concat(peers.length===1?legacy:[]).reduce((n,d)=>n+Number(d.net||0),all.historical?.get(soId+'|'+lineId)||0);
}
function v2SONumberSuggestion_(ss,orderRows){
  const used=new Set((orderRows||v2Rows_(v2Sheet_(ss,'Sales Orders'),13)).map(r=>v2Ref_(r[1])));
  let largest=0;
  used.forEach(no=>{const m=no.match(/^SO-V3-(\d+)$/);if(m)largest=Math.max(largest,Number(m[1]))});
  let suggestion;
  do{largest++;suggestion='SO-V3-'+String(largest).padStart(3,'0')}while(used.has(suggestion));
  return suggestion;
}
function v2SORecord_(ss,row,all,masterRows,soRows){
  const id=String(row[0]);
  const rows=soRows||v2SOActiveLines_(ss,id);
  const active=rows.filter(r=>String(r[1])===id&&v2Ref_(r[8])!=='REMOVED');
  const lines=active.map(r=>{
    const item=v2FindItem_(ss,r[2],masterRows,true),qty=Number(r[3]),price=Number(r[6])||0,adjustment=Number(r[7])||0;
    const shipped=v2LineShipped_(all,id,String(r[0]),item.itemCode,active);
    return {id:String(r[0]),itemCode:item.itemCode,itemName:item.itemName,unit:item.unit,qty,price,adjustment,notes:String(r[5]||''),adjustmentReason:String(r[10]||''),historicalQty:all.historical?.get(id+'|'+r[0])||0,shipped,remaining:qty-shipped,lineTotal:qty*price+adjustment};
  });
  const shipping=Number(row[6])||0,other=Number(row[7])||0;
  return {id,no:String(row[1]),status:v2Ref_(row[2]),customer:String(row[3]||''),date:row[4] instanceof Date?Utilities.formatDate(row[4],'Asia/Jakarta','yyyy-MM-dd'):String(row[4]||''),notes:String(row[5]||''),shipping,other,paymentTerms:String(row[8]||''),revision:Number(row[9])||0,items:lines,grandTotal:lines.reduce((n,l)=>n+l.lineTotal,0)+shipping+other};
}
function v2SOSnapshot_(ss,all,masterRows){
  all=all||v2AllDispatchStats_(ss);
  masterRows=masterRows||v2Rows_(v2Sheet_(ss,'Item Master'),7);
  const soRows=v2SOLineRows_(ss);
  const orderRows=v2Rows_(v2Sheet_(ss,'Sales Orders'),13);
  const items=masterRows.filter(r=>v2Ref_(r[5])==='YES')
    .map(v2CatalogItem_)
    .filter(i=>i.itemType==='FINISHED_GOODS')
    .map(i=>({code:i.itemCode,name:i.itemName,unit:i.unit,category:i.category}));
  const linesByOrder=new Map(), dispatchByOrder=new Map();
  for(const row of soRows){
    const id=String(row[1]);
    if(!linesByOrder.has(id))linesByOrder.set(id,[]);
    linesByOrder.get(id).push(row);
  }
  for(const dispatch of all.dispatches){
    const id=String(dispatch.soId);
    if(!dispatchByOrder.has(id))dispatchByOrder.set(id,[]);
    dispatchByOrder.get(id).push(dispatch);
  }
  const orders=orderRows.map(row=>{
    const id=String(row[0]);
    return v2SORecord_(ss,row,{dispatches:dispatchByOrder.get(id)||[],historical:all.historical},masterRows,linesByOrder.get(id)||[]);
  }).reverse();
  return {items,orders,suggestedNo:v2SONumberSuggestion_(ss,orderRows)};
}
function v2SOMoney_(value,label,allowNegative){
  if(value===''||value===null||value===undefined)return 0;
  const n=Number(value);
  if(!Number.isFinite(n)||(!allowNegative&&n<0)||Math.abs(n)>1e12)throw Error('Invalid '+label);
  return n;
}
// Inspect the exact browser request before allowing an uncertain save to resume.
function v2CheckPendingSO_(body){
  const ss=v2Open_(),req=String(body.requestId||''),no=v2Ref_(body.soNo);
  if(!req||!no)throw Error('Missing pending request ID or SO number');
  const headers=v2Rows_(v2Sheet_(ss,'Sales Orders'),13);
  const changes=v2Rows_(v2Sheet_(ss,'SO Changes'),10);
  const byRequest=headers.filter(r=>String(r[11])===req);
  const byNumber=headers.filter(r=>v2Ref_(r[1])===no);
  const audit=changes.filter(r=>String(r[1])===req);
  const linked=byRequest.length===1&&byNumber.length===1&&byNumber[0]===byRequest[0]&&
    audit.length===1&&String(audit[0][3])===String(byRequest[0][0])&&v2Ref_(audit[0][4])===no;
  const cleanEdit=body.soId&&byNumber.length===1&&String(byNumber[0][0])===String(body.soId)&&
    Number(byNumber[0][9])===Number(body.expectedRevision);
  const absent=!byRequest.length&&!audit.length&&(body.soId?cleanEdit:!byNumber.length);
  const payments=body.paymentRequestId?v2Rows_(v2Sheet_(ss,'Payments'),21)
    .filter(r=>String(r[2])===String(body.paymentRequestId)):[];
  const legacy=body.phase==='so'&&!body.soId&&byRequest.length===1&&byNumber.length===1&&byRequest[0]===byNumber[0]&&
    !audit.length&&!payments.length&&!v2SOLineRows_(ss).some(l=>l[1]===byRequest[0][0]);
  const safe=legacy||(v2Pending_()?.body.requestId===req&&body.phase==='so')||!!((linked||(absent&&body.phase==='so'))&&payments.length<=1&&(!payments.length||linked));
  return {ok:true,safe,detail:'SO '+body.soNo+' · '+req+' · matching headers '+byRequest.length+
    ', SO Changes '+audit.length+', payment requests '+payments.length+
    (safe?'. Use RETRY PENDING STEP.':'. Stop and reconcile before retrying.')};
}
function v2SaveSO_(body){return v2Lock_(body,function(ss){
  const req=String(body.requestId||'');
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(req))throw Error('Invalid request ID');
  const no=v2SafeText_(body.soNo,60),customer=v2SafeText_(body.customer,120),date=v2Date_(body.orderDate),notes=v2SafeText_(body.notes,200);
  const status=v2Ref_(body.status||'Pending');
  if(!no||!customer||!['PENDING','CONFIRMED','CANCELLED'].includes(status))throw Error('SO number, customer and valid status required');
  const shipping=v2SOMoney_(body.shipping,'shipping'),other=v2SOMoney_(body.other,'other charge');
  const terms=v2Ref_(body.paymentTerms||'');
  if(!['','FULL','DP'].includes(terms))throw Error('Payment terms must be Full, DP or blank');
  if(!Array.isArray(body.items)||!body.items.length||body.items.length>30)throw Error('Add 1–30 order items');
  const masterRows=v2Rows_(v2Sheet_(ss,'Item Master'),7);
  const lineRows=v2SOLineRows_(ss);
  const inactiveLines=[];
  const desired=body.items.map(l=>{
    const item=v2FindItem_(ss,l.itemCode,masterRows,true),code=v2Code_(item.itemCode),qty=v2Qty_(l.qty),price=v2SOMoney_(l.price,'item price'),adjustment=v2SOMoney_(l.adjustment,'item adjustment',true);
    if(!item.active)inactiveLines.push(l);
    if(item.itemType!=='FINISHED_GOODS'||!Number.isInteger(qty))throw Error('SO items must be finished goods in whole units');
    if(qty*price+adjustment<0)throw Error('Line total cannot be negative');
    const adjustmentReason=v2SafeText_(l.adjustmentReason,160);
    if(adjustment!==0&&!adjustmentReason){
      // Historic orders may predate the dedicated adjustment reason field.
      // Do not block an unrelated edit unless the adjustment itself changes.
      const originalId=String(body.soId||'');
      const old=lineRows.find(r=>String(r[1])===originalId&&
        (l.lineId?String(r[0])===String(l.lineId):v2Code_(r[2])===code));
      if(!old||Number(old[7])!==adjustment)throw Error('Explain the discount or extra charge for '+item.itemName);
    }
    const lineId=v2SafeText_(l.lineId||'',90);
    return {code:item.itemCode,unit:item.unit,qty,price,adjustment,
      notes:v2SafeText_(l.notes,160),adjustmentReason:adjustmentReason,
      ...(lineId?{lineId}:{})};
  });
  // A custom product may appear more than once when its specifications differ.
  // Identical codes must have distinct, nonempty notes so dispatchers can distinguish variants.
  const codes=new Map();
  desired.forEach(l=>{const code=v2Code_(l.code);codes.set(code,(codes.get(code)||0)+1)});
  const variantKeys=new Set();
  desired.forEach(l=>{
    if(codes.get(v2Code_(l.code))<2)return;
    if(!v2Ref_(l.notes))throw Error('Enter a different size/specification for each repeated product: '+l.code);
    const key=v2Code_(l.code)+'|'+v2Ref_(l.notes);
    if(variantKeys.has(key))throw Error('Same product and same specification repeated; combine those quantities: '+l.code);
    variantKeys.add(key);
  });
  const total=desired.reduce((n,l)=>n+l.qty*l.price+l.adjustment,0)+shipping+other;
  if(total<0)throw Error('SO total cannot be negative');
  const headerSheet=v2Sheet_(ss,'Sales Orders'),lineSheet=v2Sheet_(ss,'SO Lines');
  const rows=v2Rows_(headerSheet,13),editId=String(body.soId||'');
  const index=editId?rows.findIndex(r=>String(r[0])===editId):-1;
  if(editId&&index<0)throw Error('SO to edit not found');
  const requestRows=v2Rows_(v2Sheet_(ss,'SO Changes'),10);
  const payloadHash=v2Hash_(JSON.stringify({editId,no:v2Ref_(no),customer,date,notes,status,shipping,other,terms,desired}));
  const repeated=requestRows.find(r=>String(r[1])===req);
  if(repeated){
    const saved=rows.find(r=>String(r[0])===String(repeated[3]));
    if(!saved||![payloadHash,v2Hash_(JSON.stringify({editId,no:v2Ref_(no),customer,date,notes,status,shipping,other,terms,desired:desired.map(({adjustmentReason,...rest})=>rest)}))].includes(String(saved[12])))throw Error('Request ID reused with changed data');
    return Object.assign({ok:true,duplicate:true},v2SOSnapshot_(ss));
  }
  for(const line of inactiveLines){
    if(!editId||!line.lineId||!lineRows.some(r=>String(r[1])===editId&&String(r[0])===line.lineId&&
      v2Code_(r[2])===v2Code_(line.itemCode)&&v2Ref_(r[8])!=='REMOVED'))throw Error('Select an active finished product');
  }
  // Pre-journal release could stop after a new header. Never infer missing content.
  const legacy=rows.filter(r=>r[11]===req);
  if(legacy.length){
    const h=legacy[0];
    if(!editId&&legacy.length===1&&Number(h[9])===1&&h[12]===payloadHash&&v2Ref_(h[1])===v2Ref_(no)&&
       !lineRows.some(l=>l[1]===h[0])&&!requestRows.some(e=>e[3]===h[0])&&!v2Closed_()&&
       !v2DispatchRows_(ss).some(d=>d[3]===h[0])&&!v2InvoiceRows_(ss).some(i=>i[2]===h[0])&&
       !v2PayAllocationRows_(ss).some(a=>a[2]===h[0])){
      const records=desired.map(l=>[v2Id_('SOL'),h[0],l.code,l.qty,l.unit,l.notes,l.price,l.adjustment,'ACTIVE',new Date(),l.adjustmentReason]);
      h[4]=date;
      return v2Prepare_(ss,body,{kind:'order',header:h,records,remove:[],before:null});
    }
    throw Error('Unfinished older order. Compare original ID, contents and related records before recovery.');
  }
  if(rows.some((r,i)=>i!==index&&v2Ref_(r[1])===v2Ref_(no)))throw Error('SO number already exists');
  const existing=index>=0?rows[index]:null;
  if(existing&&v2Ref_(existing[1])!==v2Ref_(no))throw Error('SO number cannot change after issuance');
  const revision=existing?(Number(existing[9])||0):0;
  if(existing&&Number(body.expectedRevision)!==revision)throw Error('SO was changed since opening; refresh before saving');
  const all=v2AllDispatchStats_(ss);
  const dispatched=all.dispatches.filter(d=>d.soId===editId).reduce((n,d)=>n+d.net,0);
  if(status==='CANCELLED'&&dispatched>0)throw Error('Cannot cancel an SO with dispatched goods; correct the dispatch first');
  const oldWithRows=lineRows.map((r,i)=>({row:r,index:i+2}))
    .filter(x=>String(x.row[1])===(existing?editId:''));
  const oldActive=oldWithRows.filter(x=>v2Ref_(x.row[8])!=='REMOVED');
  const matched=new Set();
  const planned=desired.map(l=>{
    let old=null;
    if(l.lineId){
      old=oldActive.find(x=>String(x.row[0])===l.lineId);
      if(!old)throw Error('Sales Order line not found for edit; refresh the SO');
    }else if(existing){
      const candidates=oldActive.filter(x=>v2Code_(x.row[2])===v2Code_(l.code));
      const requested=desired.filter(x=>v2Code_(x.code)===v2Code_(l.code));
      if(candidates.length===1&&requested.length===1)old=candidates[0];
      else if(candidates.length&&requested.some(x=>x.lineId&&
        candidates.some(c=>String(c.row[0])===x.lineId))){
        // Another explicit line ID claims the existing variant: this is a NEW size.
        old=null;
      }else if(candidates.length)throw Error('Refresh Sales Order; repeated products must carry their individual SO line IDs');
    }
    if(old&&matched.has(String(old.row[0])))throw Error('Each SO line must be matched only once');
    if(old)matched.add(String(old.row[0]));
    return {line:l,old};
  });
  for(const x of oldActive){
    const previous=x.row;
    const shipped=v2LineShipped_(all,editId,String(previous[0]),previous[2],oldActive.map(y=>y.row));
    const next=planned.find(p=>p.old&&String(p.old.row[0])===String(previous[0]))?.line;
    if(shipped>0&&(!next||next.qty<shipped||v2Code_(next.code)!==v2Code_(previous[2])||
      v2Ref_(next.notes)!==v2Ref_(previous[5])))
      throw Error('Cannot remove, change specifications, or reduce a line below already-dispatched quantity');
  }
  const id=existing?String(existing[0]):v2Id_('SO');
  const before=existing?v2SORecord_(ss,existing,all,masterRows,lineRows):null;
  const updated=new Date(),newRevision=revision+1;
  const header=[id,no,status.charAt(0)+status.slice(1).toLowerCase(),customer,date,notes,shipping,other,terms==='FULL'?'Full':terms,newRevision,updated,req,payloadHash];
  if(existing){
    const allocated=v2PayActive_(ss).flatMap(p=>p.allocations).filter(a=>a.soId===id).reduce((n,a)=>n+a.amount,0);
    if(allocated&&(status==='CANCELLED'||v2Ref_(customer)!==v2Ref_(existing[3])||total<allocated)){
      const due=status==='CANCELLED'||v2Ref_(customer)!==v2Ref_(existing[3])?allocated:allocated-total;
      throw Error('Allocated Rp'+allocated.toLocaleString('id-ID')+'. Resolve Rp'+due.toLocaleString('id-ID')+' in Receive Payments → Correct allocation before changing this order.');
    }
    if(status==='CANCELLED'&&before.items.some(l=>l.shipped>0))throw Error('Delivered order cannot be cancelled');
  }
  const records=planned.map(({line:l,old})=>[old?String(old.row[0]):v2Id_('SOL'),id,l.code,l.qty,l.unit,l.notes,l.price,l.adjustment,'ACTIVE',updated,l.adjustmentReason]);
  const remove=oldActive.filter(x=>!matched.has(String(x.row[0]))).map(x=>x.row[0]);
  return v2Prepare_(ss,body,{kind:'order',header,records,remove,before});

})}
function v2DispatchRows_(ss){return v2Rows_(v2Sheet_(ss,'Dispatches'),13)}
function v2DispatchMovements_(ss){return v2Rows_(v2Sheet_(ss,'Stock Movements'),12).filter(r=>r[10]==='POSTED'&&['DISPATCH_OUT','DISPATCH_CORRECTION_IN','DISPATCH_CORRECTION_OUT'].includes(r[4]))}
function v2DispatchNet_(id,movements){
  return movements.filter(r=>String(r[8])===String(id)).reduce((qty,r)=>qty+(r[5]==='OUT'?Number(r[6]||0):-Number(r[6]||0)),0);
}
function v2AllDispatchStats_(ss){
  const moves=v2DispatchMovements_(ss);
  const dispatches=v2DispatchRows_(ss).map(function(r){
    const posted=moves.some(m=>m[4]==='DISPATCH_OUT'&&String(m[8])===String(r[0]));
    const net=posted?v2DispatchNet_(r[0],moves):0;
    const match=String(r[12]||'').match(/(?:^|\|)SO_LINE:(SOL-[A-Za-z0-9-]+)$/);
    return {batch:/^BAT-.*-L[0-9]+$/.test(r[1])?String(r[1]).replace(/-L[0-9]+$/,''):String(r[0]),notes:'',id:String(r[0]),requestId:String(r[1]),date:r[2],soId:String(r[3]),soNo:String(r[4]),sjNo:String(r[5]),itemCode:String(r[6]),soLineId:match?match[1]:'',qty:Number(r[7])||0,unit:String(r[8]),staff:String(r[9]),evidenceUrl:String(r[11]||''),posted,net};
  });
  const historical=new Map();
  for(const r of v2Rows_(v2Sheet_(ss,'SO Changes'),10)){
    if(r[6]==='DISPATCH_EDIT'){
      for(const u of JSON.parse(r[8]).updates){
        const d=dispatches.find(x=>x.id===u.id);
        if(d)Object.assign(d,{sjNo:u.sjNo,date:u.date,notes:u.notes,evidenceUrl:u.evidenceUrl,cancelled:u.cancelled,lastEdit:r[1]});
      }
    }
    if(r[6]!=='HISTORICAL_DELIVERY')continue;
    for(const l of JSON.parse(r[8]).lines){
      const key=r[3]+'|'+l.id;
      historical.set(key,(historical.get(key)||0)+l.qty);
    }
  }
  return {dispatches,moves,historical};
}
function v2Reservations_(ss,all){
  const orders=v2Rows_(v2Sheet_(ss,'Sales Orders'),6).filter(r=>v2Ref_(r[2])==='CONFIRMED'),lines=v2SOLineRows_(ss);
  const total=new Map(),bySO=new Map();
  orders.forEach(so=>{
    const active=lines.filter(l=>String(l[1])===String(so[0])&&v2Ref_(l[8])!=='REMOVED');
    active.forEach(l=>{
      const code=v2Code_(l[2]),shipped=v2LineShipped_(all,String(so[0]),String(l[0]),code,active);
      const remain=Math.max(0,Number(l[3]||0)-shipped);
      total.set(code,(total.get(code)||0)+remain);
      const key=String(so[0])+'|'+code;
      bySO.set(key,(bySO.get(key)||0)+remain);
    });
  });
  return {total,bySO};
}
/**
 * Price-free dispatch picker, safe for token-authorized staff.
 * Lists only confirmed SOs with at least one undelivered line.
 * The dispatch write independently verifies SO, item and stock.
 */
function v2DispatchChoices_(ss){
  const all=v2AllDispatchStats_(ss),lines=v2SOLineRows_(ss);
  const orders=v2Rows_(v2Sheet_(ss,'Sales Orders'),6)
    .filter(r=>v2Ref_(r[2])==='CONFIRMED')
    .map(r=>{
      const id=String(r[0]),active=lines.filter(l=>String(l[1])===id&&v2Ref_(l[8])!=='REMOVED');
      const remaining=active.map(l=>Number(l[3]||0)-v2LineShipped_(all,id,String(l[0]),l[2],active));
      return {no:String(r[1]),customer:String(r[3]||''),
        remainingLines:remaining.filter(q=>q>0).length,
        remainingQty:remaining.reduce((n,q)=>n+Math.max(0,q),0)};
    })
    .filter(o=>o.no&&o.remainingLines>0).reverse();
  return {orders};
}
function v2DispatchLookup_(ss,soNo){
  const so=v2SO_(ss,soNo),all=v2AllDispatchStats_(ss),reservation=v2Reservations_(ss,all);
  const lines=v2SOActiveLines_(ss,so.id);
  if(!lines.length)throw Error('Sales Order belum memiliki baris barang');
  const items=lines.map(r=>{
    const item=v2FindItem_(ss,r[2]);
    if(item.itemType!=='FINISHED_GOODS')throw Error('SO dispatch only supports Finished Goods');
    const ordered=Number(r[3]);
    if(!Number.isInteger(ordered)||ordered<=0||v2Ref_(r[4])!==v2Ref_(item.unit))throw Error('Invalid SO quantity or operational unit');
    const shipped=v2LineShipped_(all,so.id,String(r[0]),item.itemCode,lines);
    const remaining=ordered-shipped;
    if(remaining<0)throw Error('Dispatch exceeds SO; owner must review');
    const onHand=v2Stock_(ss,item),reserved=reservation.total.get(v2Code_(item.itemCode))||0;
    const thisSO=reservation.bySO.get(so.id+'|'+v2Code_(item.itemCode))||0;
    return {soLineId:String(r[0]),itemCode:item.itemCode,itemName:item.itemName,unit:item.unit,
      notes:String(r[5]||''),ordered,shipped,remaining,onHand,reserved,available:onHand-reserved,
      dispatchable:Math.max(0,Math.min(remaining,onHand-(reserved-thisSO)))};
  });
  return {so,items};
}
function v2DispatchId_(requestId){return 'DSP-'+requestId}
function v2Dispatch_(body,owner){return v2Lock_(body,function(ss){
  const req=String(body.requestId||''),staff=v2SafeText_(body.staffId,80),qty=v2Qty_(body.qty);
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(req)||!staff)throw Error('Request ID and staff ID required');
  if(!Number.isInteger(qty))throw Error('Dispatch quantity must be a whole unit');
  const sj=v2SafeText_(body.sjNo,100),code=v2Code_(body.itemCode),evidence=v2SafeText_(body.evidenceUrl,500);
  if(!sj)throw Error('Nomor Surat Jalan wajib diisi');
  if(evidence&&!/^https:\/\/(drive|docs)\.google\.com\//i.test(evidence))throw Error('Evidence must be a Google Drive link');
  if(!owner&&body.overrideReservation)throw Error('Only owner may override reservations');
  const summary=v2DispatchLookup_(ss,body.soNo),so=summary.so;
  if(so.status!=='CONFIRMED')throw Error('Only CONFIRMED Sales Orders may dispatch');
  const matching=summary.items.filter(x=>v2Code_(x.itemCode)===code);
  if(matching.length>1)throw Error('Use multi-item Dispatch and select the exact SO line/specification');
  const line=matching[0];
  if(!line)throw Error('Item does not belong to this Sales Order');
  const existing=v2DispatchRows_(ss).find(r=>String(r[1])===req);
  if(!existing&&v2AllDispatchStats_(ss).dispatches.some(d=>v2Ref_(d.sjNo)===v2Ref_(sj)))throw Error('Dispatch already recorded on the same Surat Jalan');
  if(existing){
    if(String(existing[3])!==so.id||v2Code_(existing[6])!==code||Number(existing[7])!==qty||v2Ref_(existing[5])!==v2Ref_(sj)||String(existing[11]||'')!==evidence){
      throw Error('Request ID reused for a different dispatch');
    }
    const movement=v2AppendMovement_(ss,req,v2FindItem_(ss,code),'DISPATCH_OUT','OUT',qty,String(existing[0]),staff,'Physical departure - SJ '+sj);
    v2InvoiceAfterDispatch_(ss,so.id);
    return {dispatchId:String(existing[0]),movementId:movement.id,duplicate:movement.duplicate,stockAfter:movement.stock,soRemaining:line.remaining-(movement.duplicate?0:qty)};
  }
  if(qty>line.remaining)throw Error('Quantity exceeds undelivered Sales Order balance');
  if(qty>line.onHand)throw Error('Insufficient physically available finished stock');
  if(!owner&&!body.overrideReservation&&qty>line.dispatchable)throw Error('Stock reserved for another SO; ask owner to review');
  if(!body.overrideReservation&&owner&&qty>line.dispatchable)throw Error('Tick owner reservation override to dispatch from another SO reservation');
  if(v2AllDispatchStats_(ss).dispatches.some(d=>d.lastEdit&&d.requestId!==req&&v2Ref_(d.sjNo)===v2Ref_(sj)))throw Error('Dispatch already recorded on the same Surat Jalan');
  const otherSJ=v2DispatchRows_(ss).filter(r=>v2Ref_(r[5])===v2Ref_(sj));
  if(otherSJ.some(r=>String(r[3])!==so.id))throw Error('Surat Jalan number already belongs to another Sales Order');
  if(otherSJ.some(r=>v2Code_(r[6])===code))throw Error('This item is already recorded on the same Surat Jalan');
  const id=v2DispatchId_(req),item=v2FindItem_(ss,code);
  v2Sheet_(ss,'Dispatches').appendRow([id,req,new Date(),so.id,so.no,sj,item.itemCode,qty,item.unit,staff,'DISPATCHED',evidence,'SO_LINE:'+line.soLineId]);
  const movement=v2AppendMovement_(ss,req,item,'DISPATCH_OUT','OUT',qty,id,staff,'Physical departure - SJ '+sj);
  v2InvoiceAfterDispatch_(ss,so.id);
  return {dispatchId:id,movementId:movement.id,duplicate:movement.duplicate,stockAfter:movement.stock,soRemaining:line.remaining-qty};
})}
/**
 * One physical Surat Jalan may contain several finished-goods lines.
 * Each line has a stable child request ID; a saved batch hash in the Dispatches
 * Notes column makes interrupted cross-workbook writes safely recoverable.
 * Apps Script / Sheets are NOT transactional: do not retry using a new ID.
 */
function v2DispatchBatch_(body,owner){return v2Lock_(body,function(ss){
  const req=v2ValidRequest_(body.requestId);
  if(req.length>70)throw Error('Batch request ID too long');
  const sj=v2SafeText_(body.sjNo,100),staff=v2SafeText_(body.staffId,80),
    evidence=v2SafeText_(body.evidenceUrl,500),override=body.overrideReservation===true;
  if(!sj||!staff)throw Error('Surat Jalan number and staff ID required');
  if(evidence&&!/^https:\/\/(drive|docs)\.google\.com\//i.test(evidence))throw Error('Evidence must be a Google Drive link');
  if(!owner&&override)throw Error('Only owner may override reservations');
  if(!Array.isArray(body.items)||!body.items.length||body.items.length>30)throw Error('Select 1–30 items actually leaving PADOVA');
  const seen=new Set();
  const items=body.items.map(line=>{
    const code=v2Code_(line.itemCode),qty=v2Qty_(line.qty),soLineId=v2SafeText_(line.soLineId||'',90);
    const key=soLineId||code;
    if(!code||seen.has(key)||!Number.isInteger(qty))throw Error('Each SO line must be selected once with a whole positive quantity');
    seen.add(key);
    return {code,qty,...(soLineId?{soLineId}:{})};
  });
  const prefix='BAT-'+req+'-L';
  const childReq=i=>prefix+(i+1);
  const manifest=v2Hash_(JSON.stringify({soNo:v2Ref_(body.soNo),sjNo:v2Ref_(sj),staff,evidence,override,items}));
  const marker='BATCH:'+manifest;
  const allRows=v2DispatchRows_(ss);
  const prior=allRows.filter(r=>String(r[1]).startsWith(prefix));
  if(prior.some(r=>!items.some((it,i)=>childReq(i)===String(r[1])&&String(r[12])===marker+(it.soLineId?'|SO_LINE:'+it.soLineId:''))))
    throw Error('Batch request ID reused with changed items or metadata');
  if(v2AllDispatchStats_(ss).dispatches.some(d=>!d.requestId.startsWith(prefix)&&v2Ref_(d.sjNo)===v2Ref_(sj))||allRows.some(r=>v2Ref_(r[5])===v2Ref_(sj)&&!String(r[1]).startsWith(prefix)))
    throw Error('Surat Jalan number already used by another dispatch batch or entry');
  const lookup=v2DispatchLookup_(ss,body.soNo);
  if(lookup.so.status!=='CONFIRMED')throw Error('Only CONFIRMED Sales Orders may dispatch');
  // Validate every unposted item BEFORE appending any new dispatch rows.
  const planned=items.map(function(line,i){
    const ref=childReq(i),current=prior.find(r=>String(r[1])===ref);
    const matches=lookup.items.filter(x=>v2Code_(x.itemCode)===line.code);
    const target=line.soLineId
      ?matches.find(x=>String(x.soLineId)===String(line.soLineId))
      :matches.length===1?matches[0]:null;
    if(!target)throw Error('Select the exact SO item and specification: '+line.code);
    if(current){
      if(String(current[3])!==lookup.so.id||v2Code_(current[6])!==line.code||
        Number(current[7])!==line.qty||v2Ref_(current[5])!==v2Ref_(sj)||
        String(current[11]||'')!==evidence||String(current[9]||'')!==staff||
        (line.soLineId&&String(current[12]||'')!==marker+'|SO_LINE:'+line.soLineId))
        throw Error('Saved batch line does not match retry: '+line.code);
    }
    const posted=current&&v2Movement_(ss,ref)&&v2Movement_(ss,ref)[4]==='DISPATCH_OUT';
    if(!posted){
      if(line.qty>target.remaining)throw Error('Quantity exceeds undelivered SO balance: '+line.code);
      if(line.qty>target.onHand)throw Error('Insufficient physical stock: '+line.code);
      if(line.qty>target.dispatchable&&!override)throw Error('Stock reserved for another SO: '+line.code);
    }
    return {ref,current,target,posted,code:line.code,qty:line.qty,lineId:line.soLineId||''};
  });
  // The same catalog code can represent several custom sizes on one SJ.
  // Never pass stock preflight by reusing the same physical units for two lines.
  const needed=new Map();
  planned.filter(p=>!p.posted).forEach(p=>needed.set(p.code,(needed.get(p.code)||0)+p.qty));
  needed.forEach((qty,code)=>{
    const same=lookup.items.find(x=>v2Code_(x.itemCode)===code);
    const thisSO=lookup.items.filter(x=>v2Code_(x.itemCode)===code).reduce((n,x)=>n+x.remaining,0);
    const dispatchable=Math.max(0,same.onHand-(same.reserved-thisSO));
    if(qty>same.onHand)throw Error('Insufficient physical stock for all sizes of '+code);
    if(qty>dispatchable&&!override)throw Error('Stock reserved for another SO: '+code);
  });
  const sheet=v2Sheet_(ss,'Dispatches'),results=[];
  planned.forEach(function(p){
    const id=p.current?String(p.current[0]):v2DispatchId_(p.ref);
    if(!p.current){
      sheet.appendRow([id,p.ref,new Date(),lookup.so.id,lookup.so.no,sj,p.target.itemCode,
        p.qty,p.target.unit,staff,'DISPATCHED',evidence,marker+(p.lineId?'|SO_LINE:'+p.lineId:'')]);
    }
    const movement=v2AppendMovement_(ss,p.ref,v2FindItem_(ss,p.code),'DISPATCH_OUT','OUT',
      p.qty,id,staff,'Physical departure - SJ '+sj);
    results.push({soLineId:p.target.soLineId,itemCode:p.target.itemCode,qty:p.qty,unit:p.target.unit,
      dispatchId:id,duplicate:movement.duplicate,stockAfter:movement.stock});
  });
  // Run once after all lines are physically recorded; never invoice a half-saved SJ.
  v2InvoiceAfterDispatch_(ss,lookup.so.id);
  const refreshed=v2DispatchLookup_(ss,lookup.so.no);
  const soRemaining=refreshed.items.reduce((n,item)=>n+item.remaining,0);
  const invoicePending=soRemaining===0&&!v2InvoiceForSO_(ss,lookup.so.id);
  return {items:results,soNo:lookup.so.no,sjNo:sj,
    duplicate:results.every(r=>r.duplicate),soRemaining,invoicePending};
})}
function v2CorrectDispatch_(body){return v2Lock_(body,function(ss){
  const req=String(body.requestId||''),id=String(body.dispatchId||''),qty=v2Qty_(body.qty),reason=v2SafeText_(body.reason,200),staff=v2SafeText_(body.staffId,80);
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(req)||!staff||!reason)throw Error('Request ID, owner ID and correction reason are required');
  if(!Number.isInteger(qty))throw Error('Correction quantity must be a whole unit');
  const dispatch=v2AllDispatchStats_(ss).dispatches.find(d=>d.id===id);
  if(!dispatch||!dispatch.posted)throw Error('Posted dispatch not found');
  const previous=v2Movement_(ss,req);
  if(previous){
    if(previous[4]!=='DISPATCH_CORRECTION_IN'||String(previous[8])!==id||Number(previous[6])!==qty)throw Error('Request ID already used');
    return {duplicate:true,stockAfter:v2Stock_(ss,v2FindItem_(ss,dispatch.itemCode)),dispatchRemaining:dispatch.net};
  }
  if(qty>dispatch.net)throw Error('Correction exceeds the net dispatched quantity');
  const item=v2FindItem_(ss,dispatch.itemCode);
  const movement=v2AppendMovement_(ss,req,item,'DISPATCH_CORRECTION_IN','IN',qty,id,staff,'Owner correction - SJ '+dispatch.sjNo+': '+reason);
  return {movementId:movement.id,duplicate:movement.duplicate,stockAfter:movement.stock,dispatchRemaining:dispatch.net-qty};
})}
function v2DispatchSnapshot_(ss){
  const all=v2AllDispatchStats_(ss),reservation=v2Reservations_(ss,all);
  const moves=v2Rows_(v2Sheet_(ss,'Stock Movements'),12),lines=v2SOLineRows_(ss);
  const availability=v2Rows_(v2Sheet_(ss,'Item Master'),7).filter(r=>r[0]&&v2Ref_(r[5])==='YES').map(v2CatalogItem_).filter(i=>i.itemType==='FINISHED_GOODS').map(item=>{
    const key=v2Code_(item.itemCode),reserved=reservation.total.get(key)||0;
    const onHand=moves.reduce((n,m)=>n+(m[10]==='POSTED'&&v2Code_(m[3])===key?(m[5]==='IN'?1:-1)*Number(m[6]):0),item.opening);
    return {itemCode:item.itemCode,itemName:item.itemName,unit:item.unit,onHand,reserved,available:onHand-reserved};
  });
  const dispatches=all.dispatches.filter(d=>d.posted&&!d.cancelled).map(d=>({...d,
    revision:v2DispatchRevision_(all.dispatches.filter(x=>x.batch===d.batch)),spec:String(lines.find(l=>l[0]===d.soLineId)?.[5]||''),
    corrected:d.qty-d.net,date:v2FinanceDate_(d.date)})).reverse();
  return {availability,dispatches};
}

/**
 * Owner purchasing bridge. Even though this is called by an owner-only page,
 * every RPC checks the active signed-in identity on the SERVER. Never allow
 * stock movement, payment, or arbitrary sheet actions through this function.
 */
function v2OwnerApi(body){
  try{
    v2AuthorizeOwner_();
    const pending=v2Pending_();
    if(pending && !['pilotAuditSnapshot','resumePhase1','checkPendingSO'].includes(body?.action)&&v2RequestHash_(body)!==pending.hash)
      throw Error('Unfinished save. Open Owner Diagnostics to resume the original request.');
    const response=v2OwnerBridge_(body);
    if(response?.ok && !/snapshot|choices|lookup|preview|check|refresh/i.test(body.action)&&v2Props_().getProperty('P2_DIRTY') && !v2Pending_())response.reportsPending=true;
    if(!pending && !['pilotAuditSnapshot','checkPendingSO'].includes(body?.action)&&v2Pending_())
      return {ok:false,pending:true,message:(response.message||'Interrupted save')+'. Retry the same request or open Owner Diagnostics.'};
    return response;
  }catch(e){return {ok:false,message:e.message}}
}
function v2OwnerBridge_(body){
  try{
    v2AuthorizeOwner_();
    if(!body||typeof body!=='object')throw Error('Invalid owner request');
    if(body.action==='refreshReports')return refreshShadowReports();
    if(body.action==='management')return p2Save_(body);
    if(body.action==='previewManagement')return {ok:true,event:p2Decision_(v2Open_(),body,v2Rows_(p2Log_(),3).map(r=>JSON.parse(r[2])))};
    if(body.action==='resumePhase1')return v2Lock_(body,()=>({ok:true,duplicate:true}));
    if(body.action==='closeThrough')return v2Lock_(body,ss=>v2Close_(ss,body));
    if(body.action==='editDispatch'||body.action==='cancelDispatch')return v2Lock_(body,ss=>v2EditDispatch_(ss,body));
    if(body.action==='snapshot')return Object.assign({ok:true},v2OwnerData_(v2Open_()));
    if(body.action==='saveInvoicePurchase')return v2SaveInvoicePurchase_(body);
    if(body.action==='savePurchase')return v2SavePurchase_(body);
    if(body.action==='dispatchChoices')return Object.assign({ok:true},v2DispatchChoices_(v2Open_()));
    if(body.action==='dispatchLookup')return Object.assign({ok:true},v2DispatchLookup_(v2Open_(),body.soNo));
    if(body.action==='dispatchSnapshot')return Object.assign({ok:true},v2DispatchSnapshot_(v2Open_()));
    if(body.action==='dispatchBatchConfirm')return Object.assign({ok:true},v2DispatchBatch_(body,true));
    if(body.action==='dispatchConfirm')return Object.assign({ok:true},v2Dispatch_(body,true));
    if(body.action==='dispatchCorrect')return Object.assign({ok:true},v2CorrectDispatch_(body));
    if(body.action==='soSnapshot'){
      const ss=v2Open_(),result=v2SOSnapshot_(ss);
      const doc=new Map(v2InvoiceRows_(ss).map(r=>[r[2],r[1]]));
      for(const o of result.orders)o.invoiceNo=doc.get(o.id)||'';
      return {ok:true,...result};
    }
    if(body.action==='checkPendingSO')return v2CheckPendingSO_(body);
    if(body.action==='saveSO')return v2SaveSO_(body);
    if(body.action==='paymentAccountChoices')return {ok:true,accounts:v2PayAccounts_(v2Open_())};
    if(body.action==='paymentSnapshot')return Object.assign({ok:true},v2PaymentSnapshot_(v2Open_()));
    if(body.action==='receivePayment')return v2ReceivePayment_(body);
    if(body.action==='reallocatePayment')return v2ReallocatePayment_(body);
    if(body.action==='voidPayment')return v2VoidPayment_(body);
    if(body.action==='paymentAcknowledgementPdf')return v2PaymentAcknowledgementPdf_(body);
    if(body.action==='invoiceSnapshot')return Object.assign({ok:true},v2InvoiceSnapshot_(v2Open_()));
    if(body.action==='issueInvoice')return v2IssueInvoice_(body);
    if(body.action==='invoicePdf')return v2InvoicePdf_(body);
    if(body.action==='financeSnapshot')return Object.assign({ok:true},v2FinanceSnapshot_(v2Open_(),body.period));
    if(body.action==='recordExpense')return v2FinanceExpense_(body);
    if(body.action==='reclassifyExpense')return v2FinanceReclassify_(body);
    if(body.action==='voidExpense')return v2FinanceVoidExpense_(body);
    if(body.action==='transferAccounts')return v2FinanceTransfer_(body);
    if(body.action==='voidTransfer')return v2FinanceVoidTransfer_(body);
    if(body.action==='supplierSnapshot')return Object.assign({ok:true},v2SupplierSnapshot_(v2Open_()));
    if(body.action==='pilotAuditSnapshot'){
      try{return v2PilotAuditSnapshot_(v2Open_())}
      catch(e){
        const p=v2Pending_();
        if(!p)throw e;
        return {ok:false,counts:{},pending:p.body.requestId,release:V2_RELEASE,byLevel:{ERROR:1},issues:[{severity:'ERROR',module:'Recovery',code:'PENDING_WRITE',message:e.message}]};
      }
    }
    if(body.action==='paySupplier')return v2SupplierPay_(body);
    if(body.action==='reallocateSupplierPayment')return v2SupplierReallocate_(body);
    if(body.action==='voidSupplierPayment')return v2SupplierVoid_(body);
    if(body.action==='setSupplierDue')return v2SupplierDue_(body);
    throw Error('Unsupported owner action');
  }catch(err){return {ok:false,message:String(err&&err.message||err)}}
}
function v2PurchaseNumber_(value,label,allowZero){
  const n=Number(value);
  if(!Number.isFinite(n)||(allowZero?n<0:n<=0))throw Error('Invalid '+label);
  return n;
}
function v2Date_(value){
  const s=String(value||'').trim();
  if(!s)return Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s)throw Error('Use YYYY-MM-DD for invoice date');
  return s;
}
function v2ValidRequest_(requestId){
  const s=String(requestId||'');
  if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(s))throw Error('Invalid request ID');
  return s;
}
function v2OwnerData_(ss){
  const statusById=v3BillStatus_(ss);
  const catalog=v2Rows_(v2Sheet_(ss,'Item Master'),8).filter(r=>r[0]).map(r=>{
    const i=v2CatalogItem_(r);
    return {code:i.itemCode,name:i.itemName,unit:i.unit,category:i.category,active:i.active,purchasingUnit:String(r[7]||'')};
  });
  const items=catalog.filter(i=>i.active&&i.category!=='FINISHED_GOODS');
  const reversed=new Map();
  v2Rows_(v2Sheet_(ss,'Receipt Reversals'),8).forEach(r=>reversed.set(String(r[2]),(reversed.get(String(r[2]))||0)+Number(r[4]||0)));
  const receipts=v2Rows_(v2Sheet_(ss,'Goods Receipts'),12).filter(r=>String(r[0]||'')).map(r=>({
    id:String(r[0]),itemCode:String(r[2]),qty:Number(r[3])||0,unit:String(r[4]),
    supplierDoc:String(r[6]||''),receivedAt:String(r[1]||''),recordedBy:String(r[7]||''),
    reversedQty:reversed.get(String(r[0]))||0,
    netQty:Math.max(0,(Number(r[3])||0)-(reversed.get(String(r[0]))||0)),
    allocatedQty:0,availableQty:0
  }));
  const receiptsById=new Map(receipts.map(r=>[r.id,r]));
  const linkRows=v2Rows_(v2Sheet_(ss,'Purchase Receipt Links'),7);
  const byRevision=new Map();
  linkRows.forEach(r=>{const key=JSON.stringify([String(r[1]),Number(r[6])]);if(!byRevision.has(key))byRevision.set(key,[]);byRevision.get(key).push(r)});
  const rawPurchases=v2Rows_(v2Sheet_(ss,'Purchasing'),20).filter(r=>String(r[0]||''));
  const purchases=rawPurchases.map(r=>({
    id:String(r[0]),supplier:String(r[1]||''),invoice:String(r[2]||''),invoiceDate:r[3] instanceof Date?Utilities.formatDate(r[3],'Asia/Jakarta','yyyy-MM-dd'):String(r[3]||''),
    itemCode:String(r[4]||''),supplierQty:Number(r[5])||0,supplierUnit:String(r[6]||''),
    stockQty:Number(r[7])||0,stockUnit:String(r[8]||''),unitCost:r[9]===''?'':Number(r[9]),
    invoiceAmount:r[10]===''?'':Number(r[10]),paymentStatus:statusById.get(String(r[0]))||'REVIEW',notes:String(r[13]||''),
    status:String(r[14]||''),updatedAt:String(r[15]||''),requestId:String(r[16]||''),
    revision:Number(r[17])||0,payloadHash:String(r[18]||''),mode:String(r[19]||''),allocations:[]
  }));
  // Legacy demo Purchasing rows used their single Goods Receipt ID before the
  // revisioned link ledger existed. Honor those links without altering history.
  purchases.forEach((p,index)=>{
    if(p.mode.startsWith('MULTI:')){
      Object.assign(p,JSON.parse(p.mode.slice(6)));p.mode='MULTI';
      p.allocations=p.lines.flatMap(l=>l.allocations);
    }else if(p.revision){
      p.allocations=(byRevision.get(JSON.stringify([p.id,p.revision]))||[])
        .map(r=>({receiptId:String(r[2]),qty:Number(r[4])||0}));
    }else{
      const ids=String(rawPurchases[index][11]||'').split(',').map(x=>x.trim()).filter(Boolean);
      let remaining=p.stockQty;
      p.allocations=ids.map(id=>{
        const r=receiptsById.get(id),qty=Math.min(remaining,r?.netQty||0);
        remaining-=qty;
        return {receiptId:id,qty};
      }).filter(a=>a.qty>0);
    }
    p.allocations.forEach(a=>{
      const receipt=receiptsById.get(a.receiptId);
      if(receipt)receipt.allocatedQty+=a.qty;
    });
  });
  receipts.forEach(r=>r.availableQty=Math.max(0,r.netQty-r.allocatedQty));
  purchases.forEach(p=>{
    p.matchedQty=p.allocations.reduce((n,a)=>n+a.qty,0);
    if(!p.status)p.status=p.matchedQty===0?'PENDING MATCHING':p.matchedQty===p.stockQty?'MATCHED':'PARTIALLY MATCHED';
    delete p.payloadHash;
    delete p.requestId;
  });
  const used=new Set(purchases.flatMap(p=>(p.lines||[p]).map(l=>v2Code_(l.itemCode))));
  const historicalItems=catalog.filter(i=>used.has(v2Code_(i.code))&&!items.includes(i));
  return {items,historicalItems,receipts,purchases};
}

function v2SavePurchase_(body){return v2Lock_(body,function(ss){
  const req=v2ValidRequest_(body.requestId);
  const state=v2OwnerData_(ss);
  const item=state.items.concat(state.historicalItems).find(i=>v2Code_(i.code)===v2Code_(body.itemCode));
  if(!item)throw Error('Select an active item');
  const supplier=v2SafeText_(body.supplier,120),invoice=v2SafeText_(body.invoice,120);
  if(!supplier||!invoice)throw Error('Supplier and invoice number are required');
  const stockQty=v2PurchaseNumber_(body.stockQty,'stock quantity',false);
  const rawSupplierQty=String(body.supplierQty??'').trim();
  const supplierQty=rawSupplierQty?v2PurchaseNumber_(rawSupplierQty,'supplier quantity',false):stockQty;
  const supplierUnit=v2SafeText_(body.supplierUnit||item.unit,40);
  const date=v2Date_(body.invoiceDate),notes=v2SafeText_(body.notes,300);
  const costBlank=body.unitCost===null||body.unitCost===undefined||String(body.unitCost).trim()==='';
  const unitCost=costBlank?'':v2PurchaseNumber_(body.unitCost,'unit cost',true);
  const amountBlank=body.amountOverride===null||body.amountOverride===undefined||String(body.amountOverride).trim()==='';
  const amount=amountBlank?(costBlank?'':Math.round(supplierQty*unitCost)):v2PurchaseNumber_(body.amountOverride,'invoice amount',true);
  const id=String(body.purchaseId||'');
  const existing=id?state.purchases.find(p=>p.id===id):null;
  if(id&&!existing)throw Error('Purchase not found; refresh and try again');
  if(existing?.lines||state.purchases.some(p=>p.lines&&v2Ref_(p.supplier)===v2Ref_(supplier)&&v2Ref_(p.invoice)===v2Ref_(invoice)))throw Error('Use the invoice editor for this purchase');
  const manual=body.manualOverride===true;
  const selectedIds=Array.isArray(body.receiptIds)?body.receiptIds.map(String):[];
  if(selectedIds.length>30||new Set(selectedIds).size!==selectedIds.length)throw Error('Receipt selection is invalid');
  const fingerprint=v2Hash_(JSON.stringify({id,supplier,invoice,date,item:item.code,stockQty,supplierQty,supplierUnit,unitCost,amount,notes,manual,selectedIds}));
  const reqLog=v2Rows_(v2Sheet_(ss,'Purchase Save Requests'),5).find(r=>String(r[0])===req);
  if(reqLog){
    if(String(reqLog[2])!==fingerprint)throw Error('Request ID reused for different purchase details');
    return Object.assign({ok:true,duplicate:true,purchaseId:String(reqLog[1])},v2OwnerData_(ss));
  }
  // A retry can arrive after Purchasing was written but before its request log.
  const alreadySaved=v2Rows_(v2Sheet_(ss,'Purchasing'),20).find(r=>String(r[16])===req);
  if(alreadySaved){
    if(String(alreadySaved[18])!==fingerprint)throw Error('Request ID reused for different purchase details');
    v2Sheet_(ss,'Purchase Save Requests').appendRow([req,String(alreadySaved[0]),fingerprint,new Date(),Number(alreadySaved[17])||1]);
    return Object.assign({ok:true,duplicate:true,purchaseId:String(alreadySaved[0])},v2OwnerData_(ss));
  }
  if(!state.items.includes(item)&&(!existing||v2Code_(existing.itemCode)!==v2Code_(item.code)))throw Error('Select an active raw material or packaging item');
  if(state.purchases.some(p=>p.id!==id&&v2Ref_(p.invoice)===v2Ref_(invoice)&&v2Ref_(p.supplier)===v2Ref_(supplier)&&v2Code_(p.itemCode)===v2Code_(item.code))){
    throw Error('Purchase line already recorded. Edit that entry instead.');
  }
  // The payable belongs to the invoice; editing a paid invoice must never
  // strand allocations or reduce the obligation below its allocated payments.
  v2SupplierValidatePurchaseEdit_(ss,existing,supplier,invoice,amount);
  const candidates=state.receipts.filter(r=>v2Code_(r.itemCode)===v2Code_(item.code)&&v2PurchaseUnitKey_(r.unit)===v2PurchaseUnitKey_(item.unit)&&
    (manual?selectedIds.includes(r.id):v2Ref_(r.supplierDoc)===v2Ref_(invoice)));
  if(manual&&candidates.length!==selectedIds.length)throw Error('Selected receipt does not belong to the chosen item');
  const ownAmounts=new Map((existing?.allocations||[]).map(a=>[a.receiptId,a.qty]));
  let remaining=stockQty,sourceQty=0;
  const allocations=[];
  candidates.forEach(r=>{
    const available=Math.max(0,r.availableQty+(ownAmounts.get(r.id)||0));
    sourceQty+=available;
    const take=Math.min(remaining,available);
    if(take>0){allocations.push({receiptId:r.id,qty:take});remaining-=take;}
  });
  const matchedQty=stockQty-remaining;
  const status=matchedQty===0?'PENDING MATCHING':matchedQty===stockQty&&sourceQty===stockQty?'MATCHED':'PARTIALLY MATCHED';
  const purchaseId=id||v2Id_('PUR'),revision=(existing?.revision||0)+1;
  const previousLinks=v2Rows_(v2Sheet_(ss,'Purchase Receipt Links'),7)
    .filter(r=>String(r[1])===purchaseId&&Number(r[6])===revision);
  if(previousLinks.some(r=>!allocations.some(a=>a.receiptId===String(r[2])&&a.qty===Number(r[4])))){
    throw Error('An incomplete edit is pending; retry the original save');
  }
  // Append links first. Only the revision stored in Purchasing counts as
  // active; an interrupted append cannot reserve stock or duplicate it.
  allocations.forEach(a=>{
    if(!previousLinks.some(r=>String(r[2])===a.receiptId)){
      v2Sheet_(ss,'Purchase Receipt Links').appendRow([v2Id_('LINK'),purchaseId,a.receiptId,item.code,a.qty,new Date(),revision]);
    }
  });
  const row=[purchaseId,supplier,invoice,date,item.code,supplierQty,supplierUnit,stockQty,item.unit,unitCost,amount,
    allocations.map(a=>a.receiptId).join(','),existing?.paymentStatus||'UNPAID',notes,status,new Date(),req,revision,fingerprint,manual?'MANUAL':'AUTO'];
  const sheet=v2Sheet_(ss,'Purchasing');
  if(existing){
    const rows=v2Rows_(sheet,20),idx=rows.findIndex(r=>String(r[0])===purchaseId);
    if(idx<0)throw Error('Purchase disappeared; refresh and try again');
    sheet.getRange(idx+2,1,1,row.length).setValues([row]);
  }else sheet.appendRow(row);
  v2Sheet_(ss,'Purchase Save Requests').appendRow([req,purchaseId,fingerprint,new Date(),revision]);
  return Object.assign({ok:true,purchaseId,duplicate:false},v2OwnerData_(ss));
})}



function v2PurchaseUnitKey_(unit){
  const key=String(unit||'').trim().toLowerCase();
  return ({pcs:'pc',balls:'ball',rolls:'roll',packs:'pack'})[key]||key;
}
function v2SaveInvoicePurchase_(body){
  let writing=false;
  try{return v2Lock_(body,function(ss){
    const id=String(body.purchaseId||''),req=v2ValidRequest_(body.requestId);
    const hash=v2Hash_(JSON.stringify([id,body.revision,body.supplier,body.invoice,body.invoiceDate,body.terms,body.dueDate,body.notes,body.lines]));
    const sheet=v2Sheet_(ss,'Purchasing'),journal=v2Sheet_(ss,'Purchase Save Requests');
    const rows=v2Rows_(sheet,20),events=v2Rows_(journal,5);
    function record(row){writing=true;journal.appendRow([row[16],row[0],row[18],new Date(),row[17],JSON.stringify(row)])}
    const committed=rows.find(r=>r[16]===req),event=events.find(r=>r[0]===req);
    if(committed||event){
      if(hash!==(committed?committed[18]:event[2]))throw Error('Request ID already used for different details');
      if(!event)record(committed);
      return {ok:true,duplicate:true,purchaseId:committed?committed[0]:event[1]};
    }
    const state=v2OwnerData_(ss),old=state.purchases.find(p=>p.id===id);
    if(id&&(!old||Number(body.revision)!==old.revision))throw Error('Invoice changed. Reopen the current revision.');
    const supplier=v2SafeText_(body.supplier,120),invoice=v2SafeText_(body.invoice,120);
    if(!supplier||!invoice)throw Error('Enter the supplier and invoice number');
    const sameKey=p=>v2Ref_(p.supplier)===v2Ref_(supplier)&&v2Ref_(p.invoice)===v2Ref_(invoice);
    if(state.purchases.some(p=>p.id!==id&&sameKey(p))&&!(old&&!old.lines&&sameKey(old)))throw Error('Invoice already exists. Edit the existing purchase.');
    if(!Array.isArray(body.lines)||!body.lines.length)throw Error('Add at least one item');
    const prior=old?(old.lines||[{...old,lineId:old.id}]):[];
    const catalog=new Map(state.items.concat(state.historicalItems).map(i=>[v2Code_(i.code),i]));
    const free=new Map(state.receipts.map(r=>[r.id,r.availableQty]));
    prior.forEach(l=>l.allocations.forEach(a=>free.set(a.receiptId,(free.get(a.receiptId)||0)+a.qty)));
    const seen=new Set();
    const lines=body.lines.map(input=>{
      const lineId=v2ValidRequest_(input.lineId),item=catalog.get(v2Code_(input.itemCode));
      if(seen.has(lineId))throw Error('Duplicate line ID');seen.add(lineId);
      const original=prior.find(l=>l.lineId===lineId);
      if(!item||(!(item.active&&['RAW_MATERIAL','PACKAGING'].includes(item.category))&&original?.itemCode!==item.code))throw Error('Select an active purchasing item');
      const supplierQty=v2PurchaseNumber_(input.supplierQty,'purchasing quantity',false),stockQty=v2PurchaseNumber_(input.stockQty,'operational quantity',false);
      const supplierUnit=v2SafeText_(input.supplierUnit,40),stockUnit=v2SafeText_(input.stockUnit??original?.stockUnit??item.unit,40);
      if(!stockUnit)throw Error('Enter a Production Unit');
      if(!supplierUnit)throw Error('Enter purchasing unit');
      const noCost=String(input.unitCost??'').trim()==='';
      if(noCost&&(!original||original.unitCost!==''))throw Error('Enter cost per purchasing unit');
      const unitCost=noCost?'':v2PurchaseNumber_(input.unitCost,'unit cost',true);
      // Keep a historical explicit amount or unknown cost when its pricing inputs are unchanged.
      const adjustmentPlus=v2PurchaseNumber_(input.adjustmentPlus??original?.adjustmentPlus??0,'positive adjustment',true);
      const adjustmentMinus=v2PurchaseNumber_(input.adjustmentMinus??original?.adjustmentMinus??0,'negative adjustment',true);
      const base=original&&original.itemCode===item.code&&original.unitCost===unitCost&&original.supplierQty===supplierQty&&original.supplierUnit===supplierUnit?
        ((original.subtotal??original.invoiceAmount)===''?'':(original.subtotal??original.invoiceAmount)-(original.adjustmentPlus||0)+(original.adjustmentMinus||0)):(noCost?'':Math.round(unitCost*supplierQty));
      const subtotal=base===''?'':base+adjustmentPlus-adjustmentMinus;
      if(subtotal!==''&&(!Number.isSafeInteger(subtotal)||subtotal<0))throw Error('Invalid adjusted line amount');
      const manualOverride=input.manualOverride===true,receiptIds=manualOverride?(input.receiptIds||[]).map(String):[];
      if(new Set(receiptIds).size!==receiptIds.length)throw Error('Duplicate receipt selection');
      return {lineId,itemCode:item.code,supplierQty,supplierUnit,stockQty,stockUnit,unitCost,adjustmentPlus,adjustmentMinus,subtotal,manualOverride,receiptIds,allocations:[]};
    });
    // Retain existing allocations on untouched lines before sharing free receipts.
    if(old&&v2Ref_(old.invoice)===v2Ref_(invoice)){
      for(const l of lines){
        const p=prior.find(p=>p.lineId===l.lineId);
        if(!p||p.itemCode!==l.itemCode||p.stockQty!==l.stockQty||v2PurchaseUnitKey_(p.stockUnit)!==v2PurchaseUnitKey_(l.stockUnit)||Boolean(p.manualOverride)!==l.manualOverride||
          (l.manualOverride&&JSON.stringify(p.receiptIds)!==JSON.stringify(l.receiptIds)))continue;
        for(const a of p.allocations){
          if(v2PurchaseUnitKey_(state.receipts.find(r=>r.id===a.receiptId)?.unit)!==v2PurchaseUnitKey_(l.stockUnit))continue;
          const qty=Math.min(a.qty,free.get(a.receiptId)||0);
          if(qty){l.allocations.push({receiptId:a.receiptId,qty});free.set(a.receiptId,free.get(a.receiptId)-qty)}
        }
      }
    }
    // Reserve explicitly selected receipts first, sharing each remaining quantity once.
    for(const l of lines.slice().sort((a,b)=>Number(b.manualOverride)-Number(a.manualOverride))){
      const candidates=state.receipts.filter(r=>r.itemCode===l.itemCode&&v2PurchaseUnitKey_(r.unit)===v2PurchaseUnitKey_(l.stockUnit)&&(l.manualOverride?l.receiptIds.includes(r.id):v2Ref_(r.supplierDoc)===v2Ref_(invoice)));
      if(l.manualOverride&&candidates.length!==l.receiptIds.length)throw Error('Receipt must match the selected item and Production Unit');
      let remaining=l.stockQty-l.allocations.reduce((sum,a)=>sum+a.qty,0);
      for(const r of candidates){const qty=Math.min(remaining,free.get(r.id));if(qty>0){const priorAllocation=l.allocations.find(a=>a.receiptId===r.id);
        if(priorAllocation)priorAllocation.qty+=qty;else l.allocations.push({receiptId:r.id,qty});
        remaining-=qty;free.set(r.id,free.get(r.id)-qty)}}
      l.matchedQty=l.stockQty-remaining;l.status=remaining===0?'MATCHED':l.matchedQty?'PARTIALLY MATCHED':'PENDING MATCHING';
    }
    const total=lines.some(l=>l.subtotal==='')?'':lines.reduce((n,l)=>n+l.subtotal,0);
    if(total!==''&&!Number.isSafeInteger(total))throw Error('Invoice amount exceeds supported range');
    v2SupplierValidatePurchaseEdit_(ss,old,supplier,invoice,total);
    const terms=v2SafeText_(body.terms,200),dueDate=v3Due_(body.invoiceDate,terms,body.dueDate);
    const mode='MULTI:'+JSON.stringify({lines,terms,dueDate});
    if(mode.length>20000)throw Error('Invoice exceeds the supported detail size');
    const status=lines.every(l=>l.status==='MATCHED')?'MATCHED':lines.some(l=>l.matchedQty)?'PARTIALLY MATCHED':'PENDING MATCHING';
    const purchaseId=id||v2Id_('PUR'),revision=(old?.revision||0)+1;
    const row=[purchaseId,supplier,invoice,v2Date_(body.invoiceDate),'','','','','','',total,'',old?.paymentStatus||'UNPAID',v2SafeText_(body.notes,300),status,new Date(),req,revision,hash,mode];
    const index=id?rows.findIndex(r=>r[0]===id):-1;
    writing=true;
    if(index>=0){
      const previous=rows[index];
      if(String(previous[19]).startsWith('MULTI:')&&!events.some(r=>r[0]===previous[16]))record(previous);
      if(!String(previous[19]).startsWith('MULTI:')&&!events.some(r=>r[0]==='legacy/'+id))journal.appendRow(['legacy/'+id,id,'',new Date(),previous[17],JSON.stringify(previous)]);
      sheet.getRange(index+2,1,1,row.length).setValues([row]);
    }else sheet.appendRow(row);
    record(row);return {ok:true,purchaseId};
  })}catch(error){return {ok:false,validation:!writing,message:String(error.message||error)}}
}

function logShadowWorkbookValidation(){
  const result=checkPadovaV2FourWorkbookPilot();
  console.log(JSON.stringify(result));
  return result;
}
function v2RecordHistoricalDelivery_(ss,batch,plan,reason){
  v2AuthorizeOwner_();
  const owner=webPrincipal_(), journal=v2Sheet_(ss,'SO Changes');
  const events=v2Rows_(journal,10),orders=v2Rows_(v2Sheet_(ss,'Sales Orders'),13);
  const lines=v2SOLineRows_(ss),all=v2AllDispatchStats_(ss),rows=[],seen=new Set();
  const at=new Date();
  plan.forEach(order=>{
    const {soId,no,revision}=order,req='historical/'+batch+'/'+soId;
    if(seen.has(soId)||!order.lines.length)throw Error('Invalid historical order list');
    seen.add(soId);
    const after=JSON.stringify({batch,reason,lines:order.lines});
    const past=events.find(r=>r[1]===req);
    if(past){
      if(past[6]!=='HISTORICAL_DELIVERY'||past[8]!==after||past[4]!==no)throw Error('Reconciliation ID conflict');
      return;
    }
    const header=orders.find(r=>r[0]===soId&&r[1]===no);
    if(!header||v2Ref_(header[2])!=='CONFIRMED'||Number(header[9])!==revision)throw Error('SO changed: '+no);
    if(all.dispatches.some(d=>d.soId===soId&&!d.posted))throw Error('Unfinished dispatch: '+no);
    const active=lines.filter(l=>l[1]===soId&&v2Ref_(l[8])!=='REMOVED');
    const ids=new Set();
    order.lines.forEach(({id,code,qty})=>{
      const l=active.find(r=>r[0]===id&&r[2]===code);
      if(!l||ids.has(id)||!Number.isSafeInteger(qty)||qty<=0||
         qty>Number(l[3])-v2LineShipped_(all,soId,id,code,active))throw Error('Invalid historical quantity: '+no);
      ids.add(id);
    });
    rows.push([v2Id_('HIST'),req,at,soId,no,revision,'HISTORICAL_DELIVERY','',after,owner]);
  });
  if(rows.length)journal.getRange(journal.getLastRow()+1,1,rows.length,10).setValues(rows);
  return {orders:plan.length,recorded:rows.length,lines:plan.reduce((n,o)=>n+o.lines.length,0)};
}

// One write-ahead plan per script lock. Publish the marker only after every
// fragment is durable. Never accept a plan, row number or actor from the client.
const V2_RELEASE='v3-official27.1', V2_PLAN='P1_WRITE', V2_CLOSE='P1_CLOSE';
function v2Props_(){return PropertiesService.getScriptProperties()}
function v2RequestHash_(b){
  return v2Hash_(JSON.stringify(b,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
}
function v2Pending_(){
  const p=v2Props_(),meta=p.getProperty(V2_PLAN);
  if(!meta)return null;
  const {count,checksum}=JSON.parse(meta);
  let s='';
  for(let i=0;i<count;i++)s+=p.getProperty(V2_PLAN+i);
  if(v2Hash_(s)!==checksum)throw Error('Recovery journal mismatch. Stop posting.');
  return JSON.parse(s);
}
function v2Prepare_(ss,body,plan){
  const p=v2Props_(),s=JSON.stringify({...plan,body,hash:v2RequestHash_(body)});
  if(s.length>85000)throw Error('Request too large for safe recovery');
  let count=0;
  for(let i=0;i<s.length;){
    let end=Math.min(i+1900,s.length);
    if(/[\uD800-\uDBFF]/.test(s[end-1]))end--;
    p.setProperty(V2_PLAN+count++,s.slice(i,end));i=end;
  }
  p.setProperty(V2_PLAN,JSON.stringify({count,checksum:v2Hash_(s)}));
  return v2Replay_(ss,v2Pending_());
}
function v2Replay_(ss,p){
  const result=p.kind==='management'?p2Post_(ss,p):p.kind==='receipt'?v2PostReceipt_(ss,p):p.kind==='order'?v2PostOrder_(ss,p):p.kind==='dispatch'?v2PostEdit_(ss,p):v2PostVoid_(ss,p);
  SpreadsheetApp.flush();
  const props=v2Props_(),count=JSON.parse(props.getProperty(V2_PLAN)).count;
  props.deleteProperty(V2_PLAN);
  for(let i=0;i<count;i++)props.deleteProperty(V2_PLAN+i);
  return result;
}
function v2PostOrder_(ss,p){
  const h=p.header,id=h[0],req=h[11],changes=v2Sheet_(ss,'SO Changes');
  if(!v2Rows_(changes,10).some(r=>r[1]===req)){
    h[10]=new Date(h[10]);
    const heads=v2Sheet_(ss,'Sales Orders'),lines=v2Sheet_(ss,'SO Lines');
    const index=v2Rows_(heads,13).findIndex(r=>r[0]===id);
    const old=v2Rows_(lines,11);
    for(const row of p.records){
      row[9]=h[10];
      const pos=old.findIndex(r=>r[0]===row[0]);
      if(pos<0)lines.appendRow(row);
      else lines.getRange(pos+2,1,1,11).setValues([row]);
    }
    for(const key of p.remove){
      const pos=old.findIndex(r=>r[0]===key&&r[1]===id);
      if(pos<0)throw Error('Missing original line '+key);
      lines.getRange(pos+2,9).setValue('REMOVED');
    }
    if(index<0)heads.appendRow(h);
    else heads.getRange(index+2,1,1,13).setValues([h]);
    const after=v2SORecord_(ss,h,v2AllDispatchStats_(ss));
    changes.appendRow([v2Id_('SOC'),req,h[10],id,h[1],h[9],p.before?'EDIT':'CREATE',JSON.stringify(p.before),JSON.stringify(after),'OWNER']);
  }
  return Object.assign({ok:true,soId:id,grandTotal:Number(h[6])+Number(h[7])+p.records.reduce((n,r)=>n+r[3]*r[6]+r[7],0),revision:h[9]},v2SOSnapshot_(ss));
}
function v2Closed_(){return JSON.parse(v2Props_().getProperty(V2_CLOSE)||'{}').through||''}
function v2Close_(ss,b){
  const through=String(b.through||''),previous=v2Closed_();
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(through)||through>=v2Date_().slice(0,7)||through<=previous||b.confirm!==through)
    throw Error('Choose a completed month after the last close. Reopening is disabled.');
  const reason=v2SafeText_(b.reason,160);
  if(!reason)throw Error('Enter reconciliation reference');
  const check=v2PilotAuditSnapshot_(ss);
  if(!check.readyForMonthClose||check.mappings.checked!==30||!check.mappings.ok)throw Error('Resolve errors and review items before closing');
  const event={seal:v2Seal_(ss,through),through,previous,owner:webPrincipal_(),time:new Date(),reason};
  v2Props_().setProperty(V2_CLOSE+'_'+through,JSON.stringify(event));
  v2Props_().setProperty(V2_CLOSE,JSON.stringify(event));
  return {ok:true,through};
}
function v2PeriodGuard_(ss,b){
  const end=v2Closed_();
  if(!end)return;
  function open(date){
    if(date&&v2Date_(v2FinanceDate_(date)).slice(0,7)<=end)
      throw Error('Closed through '+end+'. Keep the original and use an open-period adjustment with the source reference.');
  }
  open(v2Date_());
  for(const field of ['orderDate','paymentDate','expenseDate','transferDate','invoiceDate','issueDate'])if(b[field])open(b[field]);
  for(const [field,tab,col,width] of [['soId','Sales Orders',4,13],['purchaseId','Purchasing',3,20],['expenseId','Expenses',3,18],['paymentId',b.action==='reallocateSupplierPayment'?'Supplier Payments':'Payments',3,20]]){
    if(!b[field]||/^void/.test(b.action)||b.action==='issueInvoice')continue;
    const row=v2Rows_(v2Sheet_(ss,tab),width).find(r=>String(r[0])===String(b[field]));
    if(row)open(row[col]);
  }
}
function v2VoidDate_(original){
  const d=v2FinanceDate_(original);
  return d.slice(0,7)<=v2Closed_()?v2Date_():d;
}
function v2StartVoid_(ss,b,supplier){
  const req=v2ValidRequest_(b.requestId),reason=v2SafeText_(b.reason,200),id=String(b.paymentId||'');
  if(!reason)throw Error('Explain bookkeeping reversal');
  const row=(supplier?v2SupplierPaymentRows_(ss):v2PayRows_(ss)).find(r=>r[0]===id);
  if(!row||!['ACTIVE','VOID'].includes(v2Ref_(row[supplier?10:11])))throw Error('Payment not found or inactive');
  const prior=v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(r=>r[1]===req||r[7]===id&&String(r[6]).includes('_VOID'));
  const type=supplier?'SUPPLIER_PAYMENT_VOID':'PAYMENT_VOID';
  const note=(supplier?'Bookkeeping reversal: ':'Bookkeeping correction: ')+reason;
  if(prior.length>1||prior.some(r=>r[1]!==req||r[7]!==id||r[6]!==type||r[11]!==note||r[5]!==row[5]||r[3]!==row[6])||
    (row[16]&&(row[16]!==req||row[17]!==reason))||(!row[16]&&row[supplier?10:11]==='VOID'&&!prior.length))
    throw Error('Already voided or conflicting reversal. Retry original request.');
  const log=v2Rows_(v2Sheet_(ss,supplier?'Supplier Payment Events':'Payment Changes'),9).find(r=>r[1]===req);
  if(log&&(log[3]!==id||log[4]!=='VOID'||log[7]!==reason))throw Error('Reversal request conflict');
  if(supplier&&v2FinanceExpenseRows_(ss).some(r=>r[10]==='ACTIVE'&&v2FinanceSavedPlan_(r).some(l=>l.paymentId===id)))throw Error('Resolve linked supplier refund first');
  return v2Prepare_(ss,b,{kind:'void',supplier,date:prior.length?v2FinanceDate_(prior[0][2]):v2VoidDate_(row[3]),reason,note,type});
}
function v2PostVoid_(ss,p){
  const {supplier,reason,note,type,date}=p,{requestId:req,paymentId:id}=p.body;
  const sheet=v2Sheet_(ss,supplier?'Supplier Payments':'Payments'),rows=v2Rows_(sheet,supplier?20:21);
  const i=rows.findIndex(r=>r[0]===id),r=rows[i];
  const entry=v2PayCash_(ss,req,date,r[6],supplier?'IN':'OUT',Number(r[5]),type,id,r[4],String(r[8]||''),note);
  sheet.getRange(i+2,17,1,2).setValues([[req,reason]]);
  sheet.getRange(i+2,supplier?11:12).setValue('VOID');
  const log=v2Sheet_(ss,supplier?'Supplier Payment Events':'Payment Changes');
  if(!v2Rows_(log,9).some(x=>x[1]===req))
    log.appendRow([v2Id_(supplier?'SPE':'PCH'),req,new Date(),id,'VOID',JSON.stringify({status:'ACTIVE',amount:r[5]}),JSON.stringify({status:'VOID',effectiveDate:date}),reason,'OWNER']);
  return Object.assign({ok:true,duplicate:entry.duplicate},supplier?v2SupplierSnapshot_(ss):v2PaymentSnapshot_(ss));
}

// Dispatches retain original physical evidence. A revision in SO Changes
// overlays the document fields for every line and links only the stock delta.
function v2EditDispatch_(ss,b){
  const req=v2ValidRequest_(b.requestId),reason=v2SafeText_(b.reason,180),cancel=b.action==='cancelDispatch';
  const logged=v2Rows_(v2Sheet_(ss,'SO Changes'),10).find(r=>r[1]===req);
  if(logged){
    if(logged[6]!=='DISPATCH_EDIT'||JSON.parse(logged[8]).hash!==v2RequestHash_(b))throw Error('Request conflict');
    return {ok:true,duplicate:true};
  }
  const all=v2AllDispatchStats_(ss).dispatches,line=all.find(d=>d.id===b.dispatchId);
  if(!line||!line.posted||line.cancelled||!reason)throw Error('Select a posted line and specify the reason');
  const group=all.filter(d=>d.batch===line.batch);
  if(group.some(d=>!d.posted)||b.revision!==v2DispatchRevision_(group))throw Error('Dispatch changed. Refresh before editing.');
  const ref=cancel?line.sjNo:v2SafeText_(b.sjNo,100),date=cancel?v2FinanceDate_(line.date):v2Date_(b.dispatchDate);
  if(!ref||(!cancel&&ref==='0')||(!cancel&&!b.dispatchDate)||date>v2Date_())throw Error('Enter a document number and a valid dispatch date');
  if(!cancel&&date!==v2FinanceDate_(line.date)&&(v2FinanceDate_(line.date).slice(0,7)<=v2Closed_()||date.slice(0,7)<=v2Closed_()))throw Error('Original dispatch date is closed. Annotate it instead.');
  if(all.some(d=>d.batch!==line.batch&&v2Ref_(d.sjNo)===v2Ref_(ref)))throw Error('Document number already used');
  const qty=cancel?0:Number(b.qty),delta=qty-line.net;
  if(!cancel&&(b.qty==null||b.qty===''||!Number.isSafeInteger(qty)||qty<0))throw Error('Enter a whole quantity');
  if(delta>0){
    const state=v2DispatchLookup_(ss,line.soNo);
    const candidates=state.items.filter(i=>line.soLineId?i.soLineId===line.soLineId:i.itemCode===line.itemCode);
    if(state.so.status!=='CONFIRMED'||candidates.length!==1||delta>candidates[0].dispatchable)throw Error('Exceeds remaining quantity, physical stock or free stock for this SO');
  }
  const evidence=v2SafeText_(b.evidenceUrl,500);
  if(evidence&&!/^https:\/\/(drive|docs)\.google\.com\//.test(evidence))throw Error('Use a Google Drive evidence link');
  const updates=group.map(d=>({id:d.id,code:d.itemCode,sjNo:ref,date,
    evidenceUrl:!cancel&&d===line?evidence:d.evidenceUrl,notes:!cancel&&d===line?v2SafeText_(b.notes,300):d.notes,
    delta:cancel?-d.net:d===line?delta:0,cancelled:cancel}));
  for(const u of updates)if(u.delta)v2FindItem_(ss,u.code,undefined,true);
  return v2Prepare_(ss,b,{kind:'dispatch',updates,reason,group,soId:line.soId,no:line.soNo,day:v2Date_()});
}
function v2DispatchRevision_(group){return v2Hash_(JSON.stringify(group.map(d=>[d.id,d.net,d.lastEdit||''])))}
function v2PostEdit_(ss,p){
  const req=p.body.requestId,log=v2Sheet_(ss,'SO Changes');
  if(!v2Rows_(log,10).some(r=>r[1]===req)){
    p.updates.forEach((u,i)=>{
      if(!u.delta)return;
      const item=v2FindItem_(ss,u.code,undefined,true);
      v2AppendMovement_(ss,'DE-'+req+'-'+i,item,u.delta>0?'DISPATCH_CORRECTION_OUT':'DISPATCH_CORRECTION_IN',
        u.delta>0?'OUT':'IN',Math.abs(u.delta),u.id,'OWNER','Dispatch adjustment '+req+' '+p.reason);
    });
    const after={updates:p.updates,reason:p.reason,hash:p.hash,effective:p.day};
    log.appendRow([v2Id_('DCH'),req,new Date(),p.soId,p.no,'','DISPATCH_EDIT',JSON.stringify(p.group),JSON.stringify(after),'OWNER']);
  }
  if(p.updates.some(u=>u.delta>0))v2InvoiceAfterDispatch_(ss,p.soId);
  return {ok:true};
}

// Approved descriptions and aliases only. No preview transactions.
const P2_GUIDE=[
["DAILY", "Harian · Uang makan", "Staff pay & welfare", "Operating", "Daily staff payment. Harian staff, uang makan harian."],
["WEEKLY", "Mingguan · Transport", "Staff pay & welfare", "Operating", "Fixed weekly staff payment. Mingguan staff, uang transport."],
["SALARY", "Bulanan · Staff", "Staff pay & welfare", "Operating", "Monthly staff salaries. Gaji staff, bulanan karyawan."],
["MGMT_PAY", "Management salary", "Staff pay & welfare", "Operating", "Fixed manager salary. Gaji manager, bulanan manager."],
["OVERTIME", "Overtime", "Staff pay & welfare", "Operating", "Hourly overtime. Lembur per jam."],
["THR", "THR", "Staff pay & welfare", "Operating", "Tunjangan Hari Raya."],
["BONUS", "Bonuses & incentives", "Staff pay & welfare", "Operating", "Bonus, insentif, tips staff."],
["ALLOWANCE", "Other fixed allowances", "Staff pay & welfare", "Operating", "Other agreed tunjangan. Excludes harian and mingguan."],
["WELFARE", "Staff welfare", "Staff pay & welfare", "Operating", "Kopi staff, teh, gula, refill galon, shared meals and workplace snacks."],
["UNIFORM", "Uniforms & equipment", "Staff pay & welfare", "Operating", "Kaos seragam, jaket, ID card, protective equipment."],
["BPJS", "BPJS", "Staff pay & welfare", "Operating", "Employer contribution when applicable."],
["PIECE", "Piecework", "Production", "Operating", "Borongan, komisi jahit paid to internal staff."],
["PROD_SUPPLY", "Production supplies", "Production", "Operating", "Lem kasur, jarum, benang used directly and not tracked in inventory."],
["MACHINE", "Machine maintenance", "Production", "Operating", "Oli mesin, servis mesin jahit, spare parts for routine repairs."],
["MAKLON", "Maklon", "Production", "Operating", "External sewing, quilting or embroidery service."],
["FUEL", "Fuel", "Transport & delivery", "Operating", "Bensin motor, bensin mobil, solar for business trips."],
["TOLL", "Parking & tolls", "Transport & delivery", "Operating", "Parkir, tol, actual e-money charges."],
["DELIVERY", "Delivery & courier", "Transport & delivery", "Operating", "Ongkir, Lalamove, Grab delivery, ekspedisi."],
["VEHICLE", "Vehicle maintenance", "Transport & delivery", "Operating", "Ban motor, oli motor, servis mobil, cuci mobil."],
["VEH_DOC", "Vehicle administration", "Transport & delivery", "Operating", "STNK, pajak kendaraan for business vehicles."],
["LOAD", "Loading & unloading", "Transport & delivery", "Operating", "Bongkar muat, uang kuli."],
["POWER", "Business utilities", "Office & premises", "Operating", "PLN kantor, PAM kantor, listrik pabrik, air, gas. One category for all business premises."],
["INTERNET", "Internet & communication", "Office & premises", "Operating", "Biznet, pulsa, kuota supir, telepon."],
["SUPPLIES", "Office supplies & printing", "Office & premises", "Operating", "ATK, materai, cetak nota, laminating."],
["CLEAN", "Cleaning & sanitation", "Office & premises", "Operating", "Sabun, handwash, Porstex, sapu."],
["REPAIRS", "Premises maintenance", "Office & premises", "Operating", "Perbaikan kantor, servis AC, plumbing."],
["SECURITY", "Environmental & security fees", "Office & premises", "Operating", "Iuran lingkungan, keamanan, sampah."],
["SOFTWARE", "Software & subscriptions", "Office & premises", "Operating", "Business apps, software, cloud storage."],
["MARKETING", "Advertising", "Sales & marketing", "Operating", "Shopee Ads, Instagram Ads, paid promotions."],
["MARKET_FEE", "Marketplace fees", "Sales & marketing", "Operating", "Marketplace commissions and platform fees. Check fees deducted at settlement."],
["PROMO", "Promotional merchandise", "Sales & marketing", "Operating", "Tote bag, mug, kartu pelanggan and giveaways."],
["SAMPLE", "Samples & product development", "Sales & marketing", "Operating", "Sample kain, prototype, trial products."],
["CREATIVE", "Creative production", "Sales & marketing", "Operating", "Foto produk, design and video."],
["EXHIBIT", "Exhibitions & events", "Sales & marketing", "Operating", "Bazaar, pameran, booth rental."],
["BANK_FEES", "Bank charges", "Finance & administration", "Non-operating", "Admin bank, transfer fees."],
["INTEREST", "Loan interest", "Finance & administration", "Non-operating", "Bunga pinjaman. Split principal from interest."],
["TAX", "Business taxes & levies", "Finance & administration", "Operating", "Business taxes and levies for review. Vehicle tax has its own entry."],
["PROFESSIONAL", "Professional services", "Finance & administration", "Operating", "Accounting, legal and consulting fees."],
["OTHER", "Other business expense", "Finance & administration", "Operating", "Miscellaneous, lain-lain. Enter a specific reason and review monthly."],
["HOME_MONTH", "Monthly household allocation", "Personal & Household", "Personal", "Bulanan rumah, bulanan PIK, bulanan Madam. Track the allocation once."],
["HOME_UTILITY", "Residential utilities", "Personal & Household", "Personal", "PLN PIK, PAM PIK, listrik rumah, air rumah paid separately by PADOVA."],
["HOME_REPAIR", "Household maintenance", "Personal & Household", "Personal", "Perbaikan rumah, residential maintenance."],
["HOME_SUPPLY", "Household supplies", "Personal & Household", "Personal", "Belanja rumah, household purchases."],
["BOSS", "Owner personal expenses", "Personal & Household", "Personal", "Boss expenses, boss medicine, haircut, personal purchases."],
["MANAGER", "Manager personal expenses", "Personal & Household", "Personal", "Manager expenses covered separately. Salary deductions go through Staff Advances."],
["PRIVATE_TRIP", "Personal transport", "Personal & Household", "Personal", "Bensin pribadi, parkir pribadi. Identify the beneficiary."],
["GUIDE_46", "Staff advances", "Use another workflow", "Guide", "Kasbon or personal costs recoverable from salary. Record the advance and link actual repayments."],
["GUIDE_47", "Purchasing", "Use another workflow", "Guide", "Tracked materials or packaging such as Dacron, padding or labels. Match to Goods Receipts."],
["GUIDE_48", "Supplier payments", "Use another workflow", "Guide", "Pelunasan supplier, bayar utang supplier. Link to the original purchase."],
["GUIDE_49", "Account transfer", "Use another workflow", "Guide", "Top-up kas or movement between tracked accounts. No consolidated external flow."],
["GUIDE_50", "Reconcile account", "Use another workflow", "Guide", "Selisih kas kurang or lebih. Check the source before adjusting."],
["GUIDE_51", "Other transactions", "Use another workflow", "Guide", "Loan principal, loans received, owner funding, withdrawals and asset purchases. Choose the specific type."],
["GUIDE_52", "Reimbursement", "Check the purpose first", "Guide", "Reimburse, penggantian biaya. Identify the purchase and check for a previous entry."],
["GUIDE_53", "Card settlement", "Check the purpose first", "Guide", "CC Boss, credit card, kartu kredit. Separate personal and business charges. Check for costs already recorded."],
["GUIDE_54", "E-money top-up", "Check the purpose first", "Guide", "Top-up Flazz or top-up e-money. Check whether actual usage is tracked to avoid counting both."],
["GUIDE_55", "Shared vehicle", "Check the purpose first", "Guide", "Bensin Creta or parkir Creta. Confirm business or personal use."],
["GUIDE_56", "Meals & snacks", "Check the purpose first", "Guide", "Manager snack, manager lunch. Confirm workplace benefit, personal purchase or salary deduction."],
["GUIDE_SALES", "Customer receipts", "Use another workflow", "Guide", "Sales Order deposit or Receive Payments. Never enter twice."]
];
// Reporting projections use the same fulfillment, allocations and A/P functions as the app.
const P2_NAMES={'PADOVA-CASH':'KAS PADOVA','PADOVA-BANK-A':'Owner Account','PADOVA-BANK-B':'Manager Account'};
function p2Name_(id,name){return P2_NAMES[id]||name||id}
function p2Categories_(categories){
  const map=new Map(categories.map(c=>[c.code,c]));
  for(const [code,name,group,kind] of P2_GUIDE){
    if(kind==='Guide')continue;
    const old=map.get(code);
    if(old){if(!old.historical)old.name=name;continue}

    map.set(code,{code,name:(kind==='Personal'?'Personal · ':'')+name,type:kind==='Personal'?'OTHER_CASH_OUTFLOW':kind==='Non-operating'?'NON_OPERATING_EXPENSE':'OPERATING_EXPENSE',historical:false,direction:'OUT'});
  }
  for(const c of map.values())c.alias=P2_GUIDE.find(x=>x[0]===c.code)?.[4]||'';return [...map.values()];
}
function p2Group_(list,key){
  const m=new Map();
  for(const row of list){const k=key(row);if(!m.has(k))m.set(k,[]);m.get(k).push(row)}
  return m;
}
function p2Date_(v){return v?v2FinanceDate_(v):''}
function p2Month_(date){return p2Date_(date).slice(0,7)}
function p2Key_(...fields){return JSON.stringify(fields.map(x=>String(x||'').trim().replace(/\s+/g,' ').toUpperCase().replace(/\s*×\s*/g,'X')))}
function p2Delta_(n,prev){return n===''||prev==null||prev===''?['','','']:[prev,n-prev,prev?(n-prev)/prev:'']}
function p2Level_(n){return n>4000000?'Override required':n>3000000?'Extra review':'Normal review'}
function p2Loan_(debt,limit,rate,ask,total,skip){
  const next=debt+ask,company=total+ask;
  return [limit===''?'':limit-debt,next,total,company,p2Level_(company),limit===''?'No limit approved':next>limit?'Over limit':'Within limit',
    next&&rate?Math.ceil(next/rate)+Number(skip):next?'':0,skip?0:Math.min(debt,rate),next&&rate?(next%rate||rate):0];
}
function p2Reports_(ss,events=[],minimums=[]){
  const result=[],today=v2Date_(),month=today.slice(0,7);
  function add(book,title,headers,dateIndex,rows){
    const cols=headers.split('|');
    for(const row of rows)if(row.length!==cols.length)throw Error(title+' width '+row.length);
    result.push({book,title,cols,dateIndex,rows});
  }
  const raw=(name,w)=>v2Rows_(v2Sheet_(ss,name),w).filter(x=>x[0]);
  const items=raw('Item Master',9),master=new Map(items.map(r=>[String(r[0]),r])),name=c=>master.get(String(c))?.[1]||'Check code';
  if(master.size!==items.length)throw Error('Duplicate catalog code');
  const all=v2AllDispatchStats_(ss),orders=v2SOSnapshot_(ss,all,items).orders.reverse().sort((a,b)=>a.date.localeCompare(b.date));
  const bills=v2SupplierBills_(ss),billMap=new Map(bills.map(b=>[b.key,b]));
  const inv=new Map(v2InvoiceRows_(ss).map(r=>[r[2],r]));
  const pm=new Map(v2PayRows_(ss).filter(r=>r[11]==='ACTIVE').map(r=>[r[0],r])),paid=new Map();
  for(const r of v2PayAllocationRows_(ss)){
    const pay=pm.get(r[1]);if(!pay||+r[5]!==+pay[12])continue;
    const a=paid.get(r[2])||[0,0];a[1]+=+r[4];if(pay[9]==='DP')a[0]+=+r[4];paid.set(r[2],a);
  }
  const sales=[],summary=[],deliveries=[],prices=[],reservations=[],previous=new Map(),reserved=new Map();
  const bySO=p2Group_(all.dispatches.filter(d=>d.posted&&!d.cancelled&&d.net>0),d=>d.soId);
  for(const o of orders){
    const ds=bySO.get(o.id)||[],i=inv.get(o.id)||[],[dp,amount]=paid.get(o.id)||[0,0];
    const cancelled=o.status==='CANCELLED',due=cancelled?0:(i[9]?JSON.parse(i[9]).grandTotal:o.grandTotal)-amount;
    const pay=cancelled?'Cancelled':due<0?'Review':!due?'Paid':amount?'Partial':'Unpaid';
    const status=(qty,s)=>cancelled?'Cancelled':qty===s?'Delivered':s?'Partial':'Pending';
    const documents=[...new Set([o.notes,...ds.map(d=>d.sjNo)].flatMap(t=>String(t||'').match(/\b\d{6}\b/g)||[]))];
    const paper=documents.length===1?documents[0]:'Review · '+(documents.join(', ')||o.notes||'missing');
    const dates=i[4]?p2Date_(i[4]):'';
    summary.push([o.no,o.customer,o.date,o.grandTotal,dp,amount,due,pay,status(o.items.reduce((n,l)=>n+l.qty,0),o.items.reduce((n,l)=>n+l.shipped,0)),o.status,paper,o.notes,i[1],dates,o.id]);
    for(const l of o.items){
      const outstanding=cancelled?0:l.remaining;
      sales.push([o.no,o.customer,o.date,l.itemCode,l.itemName,l.notes,l.qty,l.price,l.adjustment,l.lineTotal,l.shipped,outstanding,status(l.qty,l.shipped),pay,paper,o.notes,l.adjustmentReason,l.id]);
      const refs=ds.filter(d=>d.soLineId?d.soLineId===l.id:d.itemCode===l.itemCode);
      deliveries.push([o.no,o.customer,l.itemName,l.notes,l.qty,l.shipped,outstanding,refs.map(d=>p2Date_(d.date)+' × '+d.net).join('\n')||(l.historicalQty?'Historical · date unknown':''),paper,refs.map(d=>d.sjNo).join('\n'),i[1],dates,o.date,o.notes,l.id]);
      if(o.status!=='CONFIRMED')continue;
      const key=p2Key_(o.customer,l.itemCode,l.notes,l.unit);
      prices.push([o.customer,l.itemName,l.notes,o.date,l.qty,l.price,...p2Delta_(l.price,previous.get(key)),l.adjustment,l.adjustmentReason|| (l.adjustment?'Review':'Agreed'),o.no,i[1],l.itemCode,key,l.id]);
      previous.set(key,l.price);
      if(outstanding>0){
        reserved.set(l.itemCode,(reserved.get(l.itemCode)||0)+outstanding);
        reservations.push([l.itemCode,l.itemName,o.no,o.customer,l.notes,l.qty,l.shipped,outstanding,l.unit,l.shipped?'Partial':'Reserved',o.date,l.id]);
      }
    }
  }
  for(const r of prices)r[14]=previous.get(r[14]);
  add('sales','Items & Prices','SO number|Customer|Order date|Code|Product|Specification|Qty|Unit price|Adjustment|Line total|Delivered|Outstanding|Delivery|Payment|Nota|Order notes|Reason|Line ID',2,sales.reverse());
  add('sales','Orders & Payments','SO number|Customer|Order date|Order total|Deposit|Paid|Remaining|Payment|Delivery|SO status|Nota|Order notes|Invoice|Invoice date|Order ID',2,summary.reverse());
  add('sales','Delivery & References','SO number|Customer|Product|Specification|Ordered|Delivered|Outstanding|Delivery dates × qty|Nota|Surat Jalan|Invoice|Invoice date|Order date|Notes|Line ID',12,deliveries.reverse());
  add('sales','Customer Prices','Customer|Product|Specification|Order date|Qty|Unit price|Previous|Change|Change %|Adjustment|Reason|SO number|Invoice|Code|Latest price|Line ID',3,prices.reverse());
  const state=v2OwnerData_(ss),costs=[],gr=[],receiptDate=new Map(raw('Goods Receipts',12).map(r=>[r[0],p2Date_(r[1])]));
  for(const p of state.purchases.sort((a,b)=>a.invoiceDate.localeCompare(b.invoiceDate))){
    const bill=billMap.get(v2SupplierKey_(p.supplier,p.invoice));
    for(const l of p.lines||[p]){
      const key=p2Key_(p.supplier,l.itemCode,l.supplierUnit),matched=l.allocations.reduce((n,a)=>n+Number(a.qty),0),left=l.stockQty-matched;
      const status=left<0?'Review':left===0?'Matched':matched?'Partial':'Pending';
      costs.push([p.invoice,p.supplier,p.invoiceDate,l.itemCode,name(l.itemCode),l.supplierQty,l.supplierUnit,l.stockQty,l.stockUnit,l.unitCost,...p2Delta_(l.unitCost,previous.get(key)),l.subtotal??p.invoiceAmount,status,bill?.status,l.lineId||p.id,p.id]);
      if(l.unitCost!=='')previous.set(key,l.unitCost);
      gr.push([p.invoice,p.supplier,name(l.itemCode),l.stockQty,matched,left,l.stockUnit,status,l.allocations.map(a=>a.receiptId+' × '+a.qty).join('\n'),l.allocations.map(a=>receiptDate.get(a.receiptId)).join('\n'),p.invoiceDate,l.itemCode,l.lineId||p.id]);
    }
  }
  for(const r of state.receipts)if(r.availableQty>0)gr.push([r.supplierDoc,'',name(r.itemCode),'','','',r.unit,'Unallocated',r.id+' × '+r.availableQty,receiptDate.get(r.id),'',r.itemCode,'']);
  add('purchasing','Items & Costs','Supplier invoice|Supplier|Invoice date|Code|Material|Purchase qty|Purchase unit|Production qty|Production unit|Unit cost|Previous|Change|Change %|Line total|Receipt|Payment|Line ID|Purchase ID',2,costs.reverse());
  add('purchasing','Invoices & Payments','Supplier invoice|Supplier|Invoice date|Due date|Invoice total|Paid|Remaining|Payment|Overdue|Purchase ID|Terms|Bill ID',2,bills.map(b=>[b.invoice,b.supplier,b.date,b.dueDate,b.complete?b.total:'',b.paid,b.outstanding,b.status,b.status==='OVERDUE'?'Overdue':'',b.purchaseIds.join(', '),b.termsNote,b.key]).reverse());
  add('purchasing','Receipt Matching','Supplier invoice|Supplier|Material|Expected|Matched|Unmatched|Unit|Status|Receipts × qty|Receipt dates|Invoice date|Code|Line ID',10,gr.reverse());
  const moves=[],stats=new Map(),mins=new Map(minimums.map(r=>[r[0],r[1]]));
  for(const m of raw('Stock Movements',12).filter(m=>m[10]==='POSTED').sort((a,b)=>p2Date_(a[2]).localeCompare(p2Date_(b[2])))){
    const code=m[3],s=stats.get(code)||[0,0],incoming=m[5]==='IN';s[incoming?0:1]+=+m[6];stats.set(code,s);
    moves.push([p2Date_(m[2]),code,name(code),m[4],m[8],m[7],incoming?m[6]:0,incoming?0:m[6],(+master.get(code)?.[4]||0)+s[0]-s[1],m[9],m[11],m[0]]);
  }
  const stock=items.map(([code,label,type,unit,opening])=>{
    const [ins,outs]=stats.get(code)||[0,0],physical=(+opening||0)+ins-outs,held=reserved.get(code)||0,free=physical-held,min=mins.get(code)??'';
    return [code,label,type,unit,opening===''?'Unverified':opening,ins,outs,physical,held,free,min,free<0?'Shortage':opening===''?'Opening unverified':!physical?'Empty':free===0||min!==''&&free<=min?'Low stock':'OK'];
  });
  add('inventory','Stock Overview','Code|Item|Classification|Unit|Opening|In|Out|On hand|Reserved|Available|Minimum|Status',-1,stock);
  add('inventory','Movement History','Date|Code|Item|Movement|Source|Unit|In|Out|Running qty|Recorded by|Correction or note|Movement ID',0,moves.reverse());
  add('inventory','Reservations','Code|Item|SO number|Customer|Specification|Ordered|Delivered|Reserved|Unit|Status|Order date|Line ID',10,reservations);
  p2Finance_(ss,events,add,month);
  return result;
}
function p2Ledger_(ss){
  const cash=v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(r=>r[10]==='POSTED');
  const original=new Map(cash.filter(c=>!String(c[6]).includes('_VOID')).map(c=>[c[7],p2Date_(c[2])]));
  const reversed=new Set(cash.filter(c=>String(c[6]).includes('_VOID')&&original.get(c[7])===p2Date_(c[2])).map(c=>c[7]));
  return cash.filter(c=>!reversed.has(c[7])).sort((a,b)=>p2Date_(a[2]).localeCompare(p2Date_(b[2])));
}
function p2Accounts_(ss){
  return new Map(v2Rows_(v2Sheet_(ss,'Payment Accounts'),7).filter(a=>a[0]).map(a=>{
    const verified=a[6]==='VERIFIED'&&a[4]&&Number.isFinite(a[5]);
    return [a[0],{name:p2Name_(a[0],a[1]),start:verified?p2Date_(a[4]):'',opening:verified?a[5]:'',in:0,out:0,transfer:0,adjust:0,net:0,active:a[3]==='YES'}];
  }));
}
function p2Finance_(ss,events,add,month){
  const acc=p2Accounts_(ss),links=v2FinanceLinks_(ss),cash=[],business=[],personal=[],allocations=[];
  const entries=new Map(v2FinanceExpenseRows_(ss).map(r=>[r[0],r]));
  const guide=new Map(P2_GUIDE.map(r=>[r[0],r])),categories=new Map(v2FinanceCategories_(ss).map(c=>[c.code,c.name]));
  for(const c of p2Ledger_(ss)){
    const date=p2Date_(c[2]),a=acc.get(c[3]),type=c[6],id=c[7],sign=c[4]==='IN'?1:-1,value=sign*c[5];
    if(!a)throw Error('Unknown Cash Book account '+c[3]);
    const transfer=type.startsWith('TRANSFER_'),voided=type.includes('_VOID'),adjust=voided||type==='ACCOUNT_ADJUSTMENT',e=entries.get(id);
    const applicable=!a.start||date>=a.start;
    if(applicable){
      a.net+=value;
      if(adjust)a.adjust+=value;else if(transfer)a.transfer+=value;else if(sign>0)a.in+=value;else a.out-=value;
    }
    const ref=[e?.[1],links.get(id)?.name,c[9]].filter(Boolean).join(' · ')||id;
    cash.push([date,a.name,type,e?.[5]||c[11]||c[8],ref,sign>0?value:0,sign<0?-value:0,applicable&&a.start?a.opening+a.net:'',applicable?a.net:'',adjust?'Adjustment':transfer?'Internal':'External',c[0],id]);
    if(!e)continue;
    const splits=v2FinanceSavedPlan_(e);
    for(const l of splits){
      const info=guide.get(l.category),label=info?.[1]||categories.get(l.category)||l.category,n=l.amount*(voided?-1:1);
      const businessLine=['OPERATING_EXPENSE','NON_OPERATING_EXPENSE'].includes(l.type);
      const personalLine=info?.[3]==='Personal'&&l.type==='OTHER_CASH_OUTFLOW';
      const group=personalLine?(l.category==='BOSS'?'Owner':l.category==='MANAGER'?'Manager':l.category==='PRIVATE_TRIP'?e[4]:'Household'):info?.[2]||'Legacy · review';
      const review=businessLine&&(!info||['OTHER','UNCATEGORIZED'].includes(l.category)||/\b(pik|madam|boss|pribadi|kasbon|manager|rumah)\b/i.test(e[5]+' '+e[9]))?'Review':'';
      const row=[date,e[1],e[5],group,label,a.name,n,l.type,review,e[8],e[4],e[6],e[0]];
      if(businessLine)business.push(row);else if(personalLine)personal.push(row);
      allocations.push([date,e[1],e[5],label,l.type,n,e[6],a.name,e[4],e[8],e[9],e[0]]);
    }
  }
  add('finance','Cash Register','Date|Account|Transaction type|Description|Reference|Money in|Money out|Running balance|Running movement|Flow|Cash ID|Source ID',0,cash.reverse());
  add('finance','Account Balances','Account|Opening date|Verified opening|External in|External out|Net transfers|Adjustments|Net movement|Closing balance|Basis',-1,[...acc.values()].map(a=>[a.name,a.start,a.opening,a.in,a.out,a.transfer,a.adjust,a.net,a.start?a.opening+a.net:'',a.start?'Verified opening':'Movement only']));
  const suffix='|Category|Account|Amount|Classification|Check|Reference|Recipient|Receipt total|Source ID';
  add('finance','Business Expenses','Date|Expense no|Description|Group'+suffix,0,business.reverse());
  add('finance','Personal & Household','Date|Expense no|Description|Beneficiary'+suffix,0,personal.reverse());
  add('finance','Receipt Detail','Date|Expense no|Description|Category|Classification|Amount|Receipt total|Account|Recipient|Reference|Notes|Source ID',0,allocations.reverse());
  add('finance','Category Guide','Code|Category|Group|Treatment|Description and search terms',-1,P2_GUIDE);
  const cats=[...new Map([...P2_GUIDE.filter(l=>l[3]!=='Guide').map(l=>[l[1],l[3]]),...business.map(l=>[l[4],l[7]==='OPERATING_EXPENSE'?'Operating':'Non-operating']),...personal.map(l=>[l[4],'Personal'])])];
  add('finance','Monthly Comparison','Category|Classification|Previous|Current|Change|Change %|Trend',-2,cats.map(r=>r.concat(['','','','',''])));
  const logs=events.map(r=>JSON.parse(r[2]));
  add('finance','Account Checks','Date|Account|System|Counted|Difference|Reason|Decision|Adjustment ID|Recorded by|Timestamp|Reference',0,logs.filter(x=>x.action==='reconcile').map(x=>[x.date,x.name,x.system,x.amount,x.delta,x.reason,x.decision,x.cash?x.id:'',x.actor,x.stamp,x.ref]).reverse());
  const team=p2Team_(logs),total=[...team.values()].reduce((n,x)=>n+x.debt,0);
  const loans=[...team.values()].map(x=>{
    const skip=x.defer.has(month),ask=x.ask||0,p=p2Loan_(x.debt,x.limit,x.rate,ask,total,skip);
    return [x.staff,x.limit,x.debt,p[0],x.rate,ask,p[1],p[2],p[3],p[4],p[5],p[6],skip?'Deferred':'Scheduled',p[7],p[8],x.decision,x.reason];
  });
  add('finance','Kasbon','Staff|Limit|Outstanding|Allowance|Deduction|Requested|Projected|Company before|Company after|Review|Individual|Months left|This month|Next deduction|Final deduction|Decision|Reason',-1,loans);
  add('finance','Kasbon History','Date|Staff|Action|Amount|Principal after|Company before|Company after|Decision|Reason|Applies to|Account|Reference|Recorded by|Timestamp|Event ID',0,logs.filter(x=>x.staff).map(x=>[x.date,x.staff,x.action,x.amount,x.after,x.before,x.projected,x.decision,x.reason,x.month,x.name,x.ref,x.actor,x.stamp,x.id]).reverse());
}
function p2Team_(logs){
  const team=new Map();
  for(const e of logs){
    if(!e.staff)continue;
    const key=v2Ref_(e.staff),x=team.get(key)||{staff:e.staff,limit:'',rate:0,debt:0,defer:new Set(),paid:new Set()};
    if(e.action==='terms'){x.limit=e.amount;x.rate=e.rate}
    if(e.action==='request')x.ask=e.amount;
    if(e.action==='disburse'){x.debt+=e.amount;x.ask=0}
    if(['repay','deduct'].includes(e.action)){x.debt-=e.amount;if(e.action==='deduct')x.paid.add(e.month)}
    if(e.action==='defer')x.defer.add(e.month);
    if(e.action==='decline')x.ask=0;
    x.reason=e.reason;x.decision=e.decision;team.set(key,x);
  }
  return team;
}
function p2Log_(){return SpreadsheetApp.openById(V2_SPLIT_BOOK_IDS.finance).getSheetByName('Management Events')}
function p2Decision_(ss,b,logs){
  const action=b.kind,staff=action==='reconcile'?'':v2SafeText_(b.staff,80),date=v2Date_(b.date),month=date.slice(0,7);
  if(action==='reconcile'&&String(b.amount??'').trim()==='')throw Error('Enter the actual counted amount');
  if(!b.date||date>v2Date_()||month<=v2Closed_()||!b.confirm)throw Error('Confirm the decision and use an open date through today.');
  const ref=v2SafeText_(b.reference,90),reason=v2SafeText_(b.reason,220);
  if(!ref||!reason||logs.some(e=>v2Ref_(e.ref)===v2Ref_(ref)))throw Error('Use a unique reference and explain the decision.');
  const a=p2Accounts_(ss).get(b.accountId);
  const e={id:'MGT-'+v2ValidRequest_(b.requestId),action,staff,date,month,ref,reason,amount:action==='defer'||action==='decline'?0:v2PayAmount_(b.amount,'amount',['terms','reconcile'].includes(action)),actor:V2_OWNER_EMAIL,stamp:Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd HH:mm:ss'),decision:action};
  if(action==='reconcile'){
    if(!a?.active||!a.start||date<a.start)throw Error('A verified opening is required. No adjustment posted.');
    const system=p2Ledger_(ss).filter(c=>c[3]===b.accountId&&p2Date_(c[2])>=a.start&&p2Date_(c[2])<=date).reduce((n,c)=>n+(c[4]==='IN'?1:-1)*c[5],a.opening);
    e.system=system;e.delta=e.amount-system;e.decision=b.adjust?'Approved adjustment':'Checked only';
    if(b.adjust&&e.delta)e.cash='ACCOUNT_ADJUSTMENT';
    if(b.unexplained)e.reason='Unexplained discrepancy · '+reason;
  }else{
    if(!staff||!['terms','request','decline','disburse','repay','defer','deduct'].includes(action))throw Error('Choose a staff member and valid activity');
    const team=p2Team_(logs),x=team.get(v2Ref_(staff)),before=[...team.values()].reduce((n,s)=>n+s.debt,0);
    if(logs.some(l=>v2Ref_(l.staff)===v2Ref_(staff)&&l.date>date))throw Error('Use chronological staff events');
    if(!x&&action!=='terms')throw Error('Record approved terms first');
    e.before=before;e.projected=before;e.after=x?.debt||0;
    if(action==='terms'){e.rate=v2PayAmount_(b.rate,'agreed deduction');e.decision='Terms approved'}
    if(['disburse','request'].includes(action)){
      e.projected+=e.amount;e.decision=p2Level_(e.projected);
      e.individual='Allowance '+(x.limit-x.debt)+' · Projected '+(x.debt+e.amount)+(x.debt+e.amount>x.limit?' · Over limit':' · Within limit');
      if(action==='disburse'){
        if(x.ask!==e.amount||x.debt+e.amount>x.limit)throw Error('A matching request and sufficient individual limit are required.');
        if(e.projected>3000000&&!b.reviewed)throw Error('Additional management review required');
        if(e.projected>4000000&&!b.override)throw Error('Explicit override with justification required');
        e.decision=e.projected>4000000?'Override approved':'Approved';e.cash='KASBON_ADVANCE';e.delta=-e.amount;e.after+=e.amount;
      }else if(x.ask)throw Error('Resolve prior request first');
    }
    if(action==='decline'&&!x.ask)throw Error('No open request');
    if(action==='deduct'||action==='defer'){
      if(x.defer.has(month)||x.paid.has(month)||!x.debt)throw Error('No deduction due this month');
      if(action==='deduct'&&e.amount!==Math.min(x.rate,x.debt))throw Error('Confirm the scheduled deduction capped at remaining principal');
    }
    if(action==='repay'||action==='deduct'){
      if(e.amount>x.debt)throw Error('Repayment exceeds outstanding advance');
      e.after-=e.amount;e.projected-=e.amount;
      if(action==='repay'){e.cash='KASBON_REPAYMENT';e.delta=e.amount}
    }
  }
  if(e.cash||action==='reconcile'){
    if(!a?.active)throw Error('Choose an active account');
    e.account=b.accountId;e.name=a.name;
  }
  return e;
}
function p2Post_(ss,p){
  const e=p.event,sh=p2Log_();
  if(!v2Rows_(sh,3).some(r=>r[0]===e.id))sh.appendRow([e.id,p.hash,JSON.stringify(e)]);
  if(['cashOpening','stockOpening'].includes(e.action))v3ApplyOpening_(ss,e);
  if(e.cash)v2PayCash_(ss,p.body.requestId,e.date,e.account,e.delta>0?'IN':'OUT',Math.abs(e.delta),e.cash,e.id,e.staff||'Management',e.ref,e.reason);
  return {ok:true,reference:e.ref};
}
function p2Save_(body){return v2Lock_(body,ss=>{
  const rows=v2Rows_(p2Log_(),3),req=v2ValidRequest_(body.requestId),existing=rows.find(r=>r[0]==='MGT-'+req);
  if(existing){
    if(existing[1]!==v2RequestHash_(body))throw Error('Changed request');
    return {ok:true,duplicate:true,reference:JSON.parse(existing[2]).ref};
  }
  const opening=['cashOpening','stockOpening'].includes(body.kind);const event=(opening?v3Opening_:p2Decision_)(ss,body,rows.map(r=>JSON.parse(r[2])));
  const x=event;if(!opening&&body.expected!==JSON.stringify([x.before,x.projected,x.after,x.system,x.delta,x.individual]))throw Error('Review again before confirming');
  if(event.cash&&v2Rows_(v2Sheet_(ss,'Cash Book'),12).some(c=>c[1]===req||v2Ref_(c[9])===v2Ref_(event.ref)))throw Error('Cash reference already in use');
  return v2Prepare_(ss,body,{kind:'management',event});
})}

// Only refresh pinned report caches. Selectors and transaction tables are never written.
function p2Cache_(r){
  return r.rows.map(row=>{
    const month=r.dateIndex<0?'All':p2Month_(row[r.dateIndex]);
    const terms='v '+row.join(' ').toLowerCase().replace(/ /g,'');
    return row.map(v=>v==null?'':typeof v==='string'&&v!==''?"'"+v:v).concat(["'"+month,terms]);
  });
}
function p2Read_(books){
  const memo=new Map();
  return {getSheetByName:name=>{
    if(!memo.has(name)){
      const sheet=books[V2_SPLIT_SHEET_GROUPS[name]].getSheetByName(name);
      const values=sheet.getDataRange().getValues().slice(1);
      memo.set(name,{reportRows:n=>values.map(r=>Array.from({length:n},(_,i)=>r[i]??''))});
    }
    return memo.get(name)
  }};
}
function refreshShadowReports(){
  v2AuthorizeOwner_();
  return p2Refresh_();
}
function pollShadowReports(e){
  if(!e?.triggerUid||e.authMode!==ScriptApp.AuthMode.FULL||Session.getEffectiveUser().getEmail()!==V2_OWNER_EMAIL)v2AuthorizeOwner_();
  const props=v2Props_();
  if(props.getProperty('P2_DIRTY')||props.getProperty('P2_DAY')!==v2Date_())return p2Refresh_();
}
function p2Refresh_(){
  const mutex=LockService.getUserLock(),props=v2Props_();
  if(!mutex.tryLock(100))throw Error('Reports are being refreshed');
  try{
    const books=v3Books_();
    const journal=books.finance.getSheetByName('Management Events'),mins=books.inventory.getSheetByName('Stock Minimums');
    if(journal.getSheetId()!==2623199||mins.getSheetId()!==2623198)throw Error('Check report configuration');
    const lock=LockService.getScriptLock();lock.waitLock(18000);
    let reports;
    try{
      if(v2Pending_())throw Error('Finish pending transaction first');
      v3SyncBills_(v2Open_());
      props.deleteProperty("P2_DIRTY");reports=p2Reports_(p2Read_(books),v2Rows_(journal,3),v2Rows_(mins,2).filter(r=>r[0]&&Number.isFinite(r[1])&&r[1]>=0));
    }finally{lock.releaseLock()}
    const stamp=Utilities.formatDate(new Date(),'Asia/Jakarta','dd MMM yyyy HH:mm')+' WIB';
    reports.forEach((r,i)=>{
      const sh=books[r.book].getSheetByName(r.title);
      if(!sh||sh.getSheetId()!==2623101+i)throw Error('Report mismatch '+r.title);
      const data=p2Cache_(r),key='P2_SIZE_'+i,rows=data.length;
      const size=Math.max(rows,Number(props.getProperty(key)||0));
      if(size){
        const max=sh.getMaxRows();
        if(max<size+6)sh.insertRowsAfter(max,size+50-max);
        props.setProperty(key,String(size));
        while(data.length<size)data.push(Array(r.cols.length+2).fill(''));
        sh.getRange(6,21,size,r.cols.length+2).setValues(data);
        props.setProperty(key,String(rows));
      }
      sh.getRange(1,5).setValue(stamp);
    });
    SpreadsheetApp.flush();
    props.setProperty('P2_DAY',v2Date_());props.setProperty('V3_LAST',stamp);
    return {ok:true,message:reports.length+' registers refreshed · '+stamp};
  }catch(e){props.setProperty('P2_DIRTY','1');throw e}
  finally{mutex.releaseLock()}
}


function v3BillStatus_(ss){
  const map=new Map();
  for(const bill of v2SupplierBills_(ss))for(const id of bill.purchaseIds)map.set(id,bill.status);
  return map;
}
function v3SyncBills_(ss){
  const map=v3BillStatus_(ss),sheet=v2Sheet_(ss,'Purchasing'),rows=v2Rows_(sheet,20);
  if(rows.some(r=>r[0]&&map.get(String(r[0]))!==r[12]))
    sheet.getRange(2,13,rows.length,1).setValues(rows.map(r=>[r[0]?map.get(String(r[0]))||'REVIEW':'']));
}
function v3ReportState(){
  v2AuthorizeOwner_();
  const p=v2Props_();
  return {stamp:p.getProperty('V3_LAST')||'',pending:!!p.getProperty('P2_DIRTY')||p.getProperty('P2_DAY')!==v2Date_()||!!v2Pending_()};
}

// Server-side owner views. No permissions, prices or financial data are supplied by the staff RPC.
function v3Due_(date,terms,manual){
  if(manual)return v2Date_(manual);
  const m=/^(?:net\s*)?(\d{1,3})\s*(?:days?|hari)?$/i.exec(String(terms||'').trim());
  if(!m)return '';
  const d=new Date(v2Date_(date)+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+Number(m[1]));
  return d.toISOString().slice(0,10);
}
function v3Books_(){
  return Object.fromEntries(Object.entries(V2_SPLIT_BOOK_IDS).map(([k,id])=>{
    const book=SpreadsheetApp.openById(id);
    if(book.getId()!==id||book.getName().includes('FIELD TEST')!==V3_FIELD)throw Error('Environment mismatch '+k);
    return [k,book];
  }));
}
function v3Summary_(ss,events,today){
  const month=today.slice(0,7),tasks=[],pending=[],ar=[],ap=[],expense=[],units=new Map(),paid=new Map();
  const task=(label,detail,route,tone='gold')=>tasks.push({label,detail,route,tone});
  const active=new Map(v2PayRows_(ss).filter(p=>p[11]==='ACTIVE').map(p=>[p[0],+p[12]]));
  for(const r of v2PayAllocationRows_(ss))if(active.get(r[1])===+r[5])paid.set(r[2],(paid.get(r[2])||0)+Number(r[4]));
  for(const r of v2InvoiceRows_(ss)){
    if(r[7]!=='ISSUED'||!r[0])continue;
    const so=JSON.parse(r[9]),due=so.grandTotal-(paid.get(r[2])||0);
    if(due>0){ar.push([r[1],r[3],so.customer,due]);task(r[1]+' · '+so.customer,'Customer balance outstanding','payments')}
  }
  const catalog=v2Rows_(v2Sheet_(ss,'Item Master'),9).filter(r=>r[0]);
  const physical=new Map(catalog.map(r=>[r[0],Number(r[4])||0]));
  for(const r of v2Rows_(v2Sheet_(ss,'Stock Movements'),12))if(r[10]==='POSTED')
    physical.set(r[3],(physical.get(r[3])||0)+(r[5]==='IN'?1:-1)*Number(r[6]));
  const orders=v2SOSnapshot_(ss,v2AllDispatchStats_(ss),catalog).orders.filter(o=>o.status==='CONFIRMED');
  const held=new Map(),requests=[];
  for(const o of orders){
    const byCode=new Map(),qty=new Map();
    for(const l of o.items)if(l.remaining>0){
      for(const [map,key] of [[held,l.itemCode],[byCode,l.itemCode],[qty,l.unit],[units,l.unit]])map.set(key,(map.get(key)||0)+l.remaining);
    }
    if(byCode.size)requests.push({o,byCode,qty});
  }
  const quantities=m=>Array.from(m,([u,n])=>n+' '+u).join(' · ');
  for(const {o,byCode,qty} of requests){
    const blocked=[...byCode.keys()].filter(code=>held.get(code)>(physical.get(code)||0));
    const status=(o.items.some(l=>l.shipped)?'Partial · ':'')+(blocked.length?'Production needed · '+blocked.join(', '):'Ready for dispatch');
    pending.push([o.no,o.customer,quantities(qty),status]);
    task(o.no+' · '+o.customer,status,blocked.length?'stock':'dispatch-owner',blocked.length?'red':'green');
  }
  for(const b of v2SupplierBills_(ss)){
    if(!b.complete){task(b.invoice,'Check supplier invoice amount','owner');continue}
    if(b.outstanding<=0)continue;
    ap.push([b.invoice,b.supplier,b.dueDate||'No due date',b.outstanding]);
    if(b.dueDate&&Number.isFinite(Date.parse(b.dueDate))&&Date.parse(b.dueDate)-Date.parse(today)<=7*86400000)
      task(b.invoice+' · '+b.supplier,(b.dueDate<today?'Overdue · ':'Due · ')+b.dueDate,'supplier-payments',b.dueDate<today?'red':'gold');
  }
  let incoming=0,outgoing=0,adjustments=0;
  const accounts=p2Accounts_(ss),entries=new Map(v2FinanceExpenseRows_(ss).map(r=>[r[0],r]));
  const names=new Map(v2FinanceCategories_(ss).map(c=>[c.code,c.name]));
  for(const r of p2Ledger_(ss)){
    const a=accounts.get(r[3]),date=p2Date_(r[2]),value=(r[4]==='IN'?1:-1)*r[5],voided=r[6].includes('_VOID');
    if(!a)throw Error('Unregistered cash account');
    if(a.start&&date>=a.start&&date<=today)a.net+=value;
    if(!date.startsWith(month)||r[6].startsWith('TRANSFER_'))continue;
    if(voided||r[6]==='ACCOUNT_ADJUSTMENT')adjustments+=value;
    else if(value>0)incoming+=value;else outgoing-=value;
    const e=entries.get(r[7]);
    if(e)for(const l of v2FinanceSavedPlan_(e))if(['OPERATING_EXPENSE','NON_OPERATING_EXPENSE'].includes(l.type))
      expense.push([e[1],names.get(l.category)||l.category,e[5],l.amount*(voided?-1:1)]);
  }
  const history=events.map(r=>JSON.parse(r[2])),latest=new Map();
  for(const e of history)if(e.action==='reconcile')latest.set(e.account,e);
  for(const e of latest.values())if(e.delta&&!e.cash)task(e.name,'Unresolved account difference · '+e.ref,'reconcile','red');
  for(const x of p2Team_(history).values())if(x.ask)task(x.staff,'Kasbon request awaiting decision','kasbon');
  return {today,month,pending,qty:quantities(units),ar,ap,expense,tasks,incoming,outgoing,adjustments,
    accounts:Array.from(accounts.values(),a=>[a.name,a.start&&a.start<=today?a.opening+a.net:null])};
}
function v3Dashboard(force){
  v2AuthorizeOwner_();
  const p=v2Props_(),today=v2Date_(),key='home-'+today+'-'+p.getProperty('V3_REV'),cache=CacheService.getScriptCache();
  if(v2Pending_())return {recovery:true};
  const hit=!force&&cache.get(key);
  if(hit)return JSON.parse(hit);
  const books=v3Books_(),data=v3Summary_(p2Read_(books),v2Rows_(books.finance.getSheetByName('Management Events'),3),today);
  if(v2Pending_()||key!=='home-'+today+'-'+p.getProperty('V3_REV'))return {recovery:true};
  data.stamp=Utilities.formatDate(new Date(),'Asia/Jakarta','HH:mm:ss');data.at=Date.now();
  const json=JSON.stringify(data);
  if(json.length<23000)cache.put(key,json,45);
  return data;
}
function v3View(name){
  v2AuthorizeOwner_();
  if(v2Pending_())throw Error('Resume the interrupted save in Owner Diagnostics first.');
  const books=v3Books_(),ss=p2Read_(books);
  const data=v2Rows_(v2Sheet_(ss,'Item Master'),9).filter(r=>r[0]);
  if(name==='catalog')return {cols:['Code','Item','Type','Production unit','Opening','Active','Purchasing unit','Status'],rows:data.map(r=>[...r.slice(0,4),r[4]===''?'Unverified':r[4],r[5],r[7],r[8]])};
  const events=v2Rows_(books.finance.getSheetByName('Management Events'),3);
  const reports=p2Reports_(ss,events,v2Rows_(books.inventory.getSheetByName('Stock Minimums'),2).filter(r=>r[0]&&Number.isFinite(r[1])));
  const view=reports.find(r=>r.title===name);if(!view)throw Error('Unknown view');
  return JSON.parse(JSON.stringify(view));
}
function v3Opening_(ss,b,logs){
  const stock=b.kind==='stockOpening',id=stock?v2Ref_(b.item):b.accountId;
  const target=stock?'Item Master':'Payment Accounts',sheet=v2Sheet_(ss,target);
  const r=v2Rows_(sheet,9).find(r=>r[0]===id);
  if(!r||!b.confirm||!String(b.amount??'').trim()||!String(b.date||'')||!String(b.reference||'').trim())throw Error('Select a record, date, amount and count reference.');
  const date=v2Date_(b.date),amount=Number(b.amount),ref=v2SafeText_(b.reference,90);
  if(!Number.isFinite(amount)||amount<0||(!stock&&!Number.isSafeInteger(amount))||date>v2Date_()||date.slice(0,7)<=v2Closed_())throw Error('Check opening date and non-negative quantity or whole Rp.');
  if(r[4]!==''||(!stock&&(r[5]!==''||r[6]==='VERIFIED'))||logs.some(e=>e.action===b.kind&&e.target===id))throw Error('Opening already recorded.');
  const movement=v2Rows_(v2Sheet_(ss,stock?'Stock Movements':'Cash Book'),12);
  if(movement.some(m=>m[3]===id&&p2Date_(m[2])<date))throw Error('Opening must precede recorded activity.');
  return {id:'MGT-'+v2ValidRequest_(b.requestId),action:b.kind,date,amount,target:id,ref,name:stock?r[1]+' · '+r[3]:p2Name_(id,r[1]),decision:'Opening before movements',reason:'Owner verified opening',actor:V2_OWNER_EMAIL,stamp:Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd HH:mm:ss')};
}
function v3ApplyOpening_(ss,e){
  const stock=e.action==='stockOpening',sheet=v2Sheet_(ss,stock?'Item Master':'Payment Accounts'),a=v2Rows_(sheet,9),index=a.findIndex(r=>r[0]===e.target);
  if(index<0)throw Error('Opening target missing');
  const r=a[index],values=stock?[e.amount]:[e.date,e.amount,'VERIFIED'];
  if(r[4]!==''){
    if(stock?r[4]!==e.amount:p2Date_(r[4])!==e.date||r[5]!==e.amount||r[6]!=='VERIFIED')throw Error('Opening conflict');
    return;
  }
  sheet.getRange(index+2,5,1,values.length).setValues([values]);
}


;
/**
 * PADOVA Terminal — owner-only customer payment foundation (STAGING).
 * The cash book is generated from actual receipts and bookkeeping reversals.
 * SO allocations are separate from cash and never create invoices or revenue.
 */
const V2_PAYMENT_HEADER = {
  'Payment Accounts': ['Account ID','Account Name','Type','Active'],
  'Payments': ['Payment ID','Receipt No','Client Request ID','Payment Date','Customer','Amount','Account ID','Method','External Reference','Payment Type','Notes','Status','Allocation Revision','Recorded At','Recorded By','Payload Hash','Void Request ID','Void Reason','Alloc Request ID','Alloc Hash','Allocation Plan JSON'],
  'Payment Allocations': ['Allocation ID','Payment ID','SO ID','SO No','Amount','Revision','Recorded At'],
  'Cash Book': ['Cash Entry ID','Client Request ID','Entry Date','Account ID','Direction','Amount','Source Type','Source ID','Counterparty','External Reference','Status','Notes'],
  'Payment Changes': ['Change ID','Client Request ID','Changed At','Payment ID','Action','Before JSON','After JSON','Reason','Changed By']
};

function v2PayAmount_(value,label,zeroAllowed){
  const n=Number(value);
  if(value===''||value===null||value===undefined||!Number.isSafeInteger(n)||(zeroAllowed?n<0:n<=0)||n>1e12)throw Error('Invalid '+label+' (whole Rupiah required)');
  return n;
}
function v2PayAccounts_(ss){return v2Rows_(v2Sheet_(ss,'Payment Accounts'),4).filter(r=>v2Ref_(r[3])==='YES').map(r=>({id:String(r[0]),name:p2Name_(r[0],String(r[1])),type:v2Ref_(r[2])})).filter(a=>['BANK','CASH'].includes(a.type))}
function v2PayRows_(ss){return v2Rows_(v2Sheet_(ss,'Payments'),21)}
function v2PayAllocationRows_(ss){return v2Rows_(v2Sheet_(ss,'Payment Allocations'),7)}
function v2PayAllocations_(ss,id,revision){return v2PayAllocationRows_(ss).filter(r=>String(r[1])===id&&Number(r[5])===revision).map(r=>({soId:String(r[2]),soNo:String(r[3]),amount:Number(r[4])||0}))}
function v2PayActive_(ss){
  const rows=v2PayAllocationRows_(ss);
  return v2PayRows_(ss).filter(r=>v2Ref_(r[11])==='ACTIVE').map(r=>({id:String(r[0]),amount:Number(r[5])||0,
    allocations:rows.filter(a=>String(a[1])===String(r[0])&&Number(a[5])===(Number(r[12])||1)).map(a=>({soId:String(a[2]),soNo:String(a[3]),amount:Number(a[4])||0}))}));
}
function v2PaySOAvailable_(ss,excludePayId){
  const orders=v2SOSnapshot_(ss).orders;
  const issuedByOrder=new Map(v2InvoiceRows_(ss).map(r=>[String(r[2]),r]));
  const booked=new Map();
  v2PayActive_(ss).filter(p=>p.id!==excludePayId).forEach(p=>p.allocations.forEach(a=>booked.set(a.soId,(booked.get(a.soId)||0)+a.amount)));
  return orders.map(o=>{
    // Once billed, use the frozen invoice amount as the financial reference,
    // even if the operational SO is later amended for review.
    const issued=issuedByOrder.get(String(o.id));
    const frozen=issued?JSON.parse(String(issued[9]||'{}')):null;
    const total=frozen?Number(frozen.grandTotal)||0:o.grandTotal;
    return {id:o.id,no:o.no,customer:frozen?.customer||o.customer,status:o.status,total,paid:booked.get(o.id)||0,due:total-(booked.get(o.id)||0)};
  });
}
function v2PayResolved_(ss,customer,allocations,amount,excludePayId,override,reason){
  if(!Array.isArray(allocations)||allocations.length>25)throw Error('Maximum 25 Sales Order allocations per payment');
  const orders=v2PaySOAvailable_(ss,excludePayId),seen=new Set();let allocated=0;
  const plan=allocations.map(a=>{
    const soNo=v2Ref_(a.soNo),order=orders.find(o=>v2Ref_(o.no)===soNo),qty=v2PayAmount_(a.amount,'allocation');
    if(!order)throw Error('SO not found: '+soNo);
    if(order.status==='CANCELLED')throw Error('Cannot allocate to a cancelled SO');
    if(seen.has(order.id))throw Error('Add each SO only once');
    seen.add(order.id);allocated+=qty;
    if(!override&&(v2Ref_(order.customer)!==v2Ref_(customer)||qty>order.due))throw Error('Customer mismatch or allocation exceeds SO balance; owner override with reason required');
    return {soId:order.id,soNo:order.no,amount:qty};
  });
  if(allocated>amount)throw Error('Total SO allocations cannot exceed payment received');
  if(override&&!v2SafeText_(reason,200))throw Error('Owner override reason required');
  return plan;
}
function v2PayEnsureAllocations_(ss,id,revision,plan){
  const existing=v2PayAllocations_(ss,id,revision);
  if(existing.some(a=>!plan.some(p=>p.soId===a.soId&&p.amount===a.amount))||existing.length>plan.length)throw Error('Conflicting allocation revision; review payment history');
  const sheet=v2Sheet_(ss,'Payment Allocations');
  plan.forEach(p=>{if(!existing.some(x=>x.soId===p.soId))sheet.appendRow([v2Id_('PAL'),id,p.soId,p.soNo,p.amount,revision,new Date()])});
}
function v2PayCash_(ss,requestId,date,account,direction,amount,sourceType,paymentId,customer,reference,notes){
  const sheet=v2Sheet_(ss,'Cash Book');
  const prior=v2Rows_(sheet,12).find(r=>String(r[1])===requestId);
  if(prior){
    if(String(prior[7])!==paymentId||String(prior[3])!==account||String(prior[4])!==direction||Number(prior[5])!==amount||String(prior[6])!==sourceType)throw Error('Cash request ID conflict');
    return {id:String(prior[0]),duplicate:true};
  }
  const id='CASH-'+requestId;
  sheet.appendRow([id,requestId,date,account,direction,amount,sourceType,paymentId,customer,reference,'POSTED',notes]);
  return {id,duplicate:false};
}
function v2PayNewReceiptNo_(ss){
  const used=new Set(v2PayRows_(ss).map(r=>v2Ref_(r[1])));let n=0;
  used.forEach(no=>{const m=no.match(/^PB-V3-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let value;do{n++;value='PB-V3-'+String(n).padStart(4,'0')}while(used.has(value));
  return value;
}
function v2PaymentSnapshot_(ss){
  const accounts=v2PayAccounts_(ss),all=v2PayRows_(ss),allocs=v2PayAllocationRows_(ss),orders=v2PaySOAvailable_(ss);
  const payments=all.map(r=>{
    const id=String(r[0]),revision=Number(r[12])||1;
    const allocations=allocs.filter(a=>String(a[1])===id&&Number(a[5])===revision).map(a=>({soId:String(a[2]),soNo:String(a[3]),amount:Number(a[4])||0}));
    const amount=Number(r[5])||0,allocated=allocations.reduce((n,a)=>n+a.amount,0);
    return {id,receiptNo:String(r[1]),date:r[3] instanceof Date?Utilities.formatDate(r[3],'Asia/Jakarta','yyyy-MM-dd'):String(r[3]||''),customer:String(r[4]),amount,accountId:String(r[6]),method:String(r[7]),reference:String(r[8]||''),type:String(r[9]||''),notes:String(r[10]||''),status:v2Ref_(r[11]),revision,allocations,allocated,unallocated:amount-allocated,voidReason:String(r[17]||'')};
  }).reverse();
  const net=new Map(accounts.map(a=>[a.id,0]));
  v2Rows_(v2Sheet_(ss,'Cash Book'),12).filter(r=>v2Ref_(r[10])==='POSTED').forEach(r=>{if(net.has(String(r[3])))net.set(String(r[3]),net.get(String(r[3]))+(v2Ref_(r[4])==='IN'?1:-1)*Number(r[5]||0))});
  return {accounts:accounts.map(a=>({...a,recordedNet:net.get(a.id)||0})),orders,payments};
}
function v2ReceivePayment_(body){return v2Lock_(body,function(ss){
  const req=v2ValidRequest_(body.requestId),customer=v2SafeText_(body.customer,120),date=v2Date_(body.paymentDate),amount=v2PayAmount_(body.amount,'payment amount');
  const accountId=String(body.accountId||''),method=v2Ref_(body.method),reference=v2SafeText_(body.reference,120),type=v2Ref_(body.paymentType||'OTHER'),notes=v2SafeText_(body.notes,200),override=body.override===true,reason=v2SafeText_(body.overrideReason,200);
  if(!customer||!v2PayAccounts_(ss).some(a=>a.id===accountId))throw Error('Customer and active receiving account required');
  if(!['CASH','BANK TRANSFER','OTHER'].includes(method)||!['DP','PARTIAL','FULL','OTHER'].includes(type))throw Error('Choose valid payment method and type');
  const input=Array.isArray(body.allocations)?body.allocations.map(a=>({soNo:v2Ref_(a.soNo),amount:v2PayAmount_(a.amount,'allocation')})):[];
  const fingerprint=v2Hash_(JSON.stringify({customer,date,amount,accountId,method,reference,type,notes,override,reason,input}));
  const sheet=v2Sheet_(ss,'Payments'),existing=v2PayRows_(ss).find(r=>String(r[2])===req);
  if(existing){
    if(String(existing[15])!==fingerprint)throw Error('Request ID reused for different payment details');
    const id=String(existing[0]),plan=JSON.parse(String(existing[20]||'[]'));
    v2PayEnsureAllocations_(ss,id,1,plan);
    v2PayCash_(ss,req,date,accountId,'IN',amount,'CUSTOMER_PAYMENT',id,customer,reference,'Payment received');
    if(!v2Rows_(v2Sheet_(ss,'Payment Changes'),9).some(r=>r[1]===req))
      v2Sheet_(ss,'Payment Changes').appendRow([v2Id_('PCH'),req,new Date(),id,'RECEIVE','',JSON.stringify({receiptNo:existing[1],customer,amount,accountId,plan}),'','OWNER']);
    return Object.assign({ok:true,duplicate:true,paymentId:id,receiptNo:String(existing[1])},v2PaymentSnapshot_(ss));
  }
  const plan=v2PayResolved_(ss,customer,input,amount,'',override,reason),id='PAY-'+req,receiptNo=v2PayNewReceiptNo_(ss);
  if(v2Rows_(v2Sheet_(ss,'Cash Book'),12).some(c=>c[1]===req))throw Error('Cash request ID conflict');
  return v2Prepare_(ss,body,{kind:'receipt',id,receiptNo,req,date,customer,amount,accountId,method,reference,type,notes,fingerprint,plan});
})}
function v2PostReceipt_(ss,p){
  const {id,receiptNo,req,date,customer,amount,accountId,method,reference,type,notes,fingerprint,plan}=p;
  const sheet=v2Sheet_(ss,'Payments'),duplicate=v2PayRows_(ss).some(r=>r[0]===id);
  if(!duplicate)sheet.appendRow([id,receiptNo,req,date,customer,amount,accountId,method,reference,type,notes,'ACTIVE',1,new Date(),'OWNER',fingerprint,'','','','',JSON.stringify(plan)]);
  v2PayEnsureAllocations_(ss,id,1,plan);
  v2PayCash_(ss,req,date,accountId,'IN',amount,'CUSTOMER_PAYMENT',id,customer,reference,'Payment received');
  if(!v2Rows_(v2Sheet_(ss,'Payment Changes'),9).some(r=>r[1]===req))v2Sheet_(ss,'Payment Changes').appendRow([v2Id_('PCH'),req,new Date(),id,'RECEIVE','',JSON.stringify({receiptNo,customer,amount,accountId,plan}),'','OWNER']);
  return Object.assign({ok:true,paymentId:id,receiptNo,duplicate},v2PaymentSnapshot_(ss));
}
function v2ReallocatePayment_(body){return v2Lock_(body,function(ss){
  const req=v2ValidRequest_(body.requestId),id=String(body.paymentId||''),reason=v2SafeText_(body.reason,200);
  if(!id||!reason)throw Error('Choose a payment and explain the allocation correction');
  const sheet=v2Sheet_(ss,'Payments'),rows=v2PayRows_(ss),index=rows.findIndex(r=>String(r[0])===id);
  if(index<0)throw Error('Payment not found');
  const row=rows[index],revision=Number(row[12])||1;
  if(v2Ref_(row[11])!=='ACTIVE')throw Error('Cannot reallocate a voided payment');
  const override=body.override===true,overrideReason=v2SafeText_(body.overrideReason,200);
  const plan=v2PayResolved_(ss,String(row[4]),body.allocations,Number(row[5]),id,override,overrideReason);
  const fingerprint=v2Hash_(JSON.stringify({id,plan,reason,override,overrideReason}));
  if(String(row[18])===req){
    if(String(row[19])!==fingerprint)throw Error('Request ID reused for different allocations');
    return Object.assign({ok:true,duplicate:true},v2PaymentSnapshot_(ss));
  }
  if(Number(body.expectedRevision)!==revision)throw Error('Payment allocation changed; refresh before editing');
  const next=revision+1,previous=v2PayAllocations_(ss,id,revision);
  v2PayEnsureAllocations_(ss,id,next,plan);
  sheet.getRange(index+2,13).setValue(next);
  sheet.getRange(index+2,19,1,3).setValues([[req,fingerprint,JSON.stringify(plan)]]);
  if(!v2Rows_(v2Sheet_(ss,'Payment Changes'),9).some(r=>String(r[1])===req))v2Sheet_(ss,'Payment Changes').appendRow([v2Id_('PCH'),req,new Date(),id,'REALLOCATE',JSON.stringify(previous),JSON.stringify(plan),reason,'OWNER']);
  return Object.assign({ok:true,duplicate:false},v2PaymentSnapshot_(ss));
})}
function v2VoidPayment_(body){return v2Lock_(body,ss=>v2StartVoid_(ss,body,false))}
function v2PayEsc_(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function v2PaymentAcknowledgementPdf_(body){
  const pay=v2PaymentSnapshot_(v2Open_()).payments.find(p=>p.id===String(body.paymentId||''));
  if(!pay||pay.status!=='ACTIVE')throw Error('Active payment not found');
  const fmt=n=>'Rp '+Number(n).toLocaleString('id-ID');
  const rows=pay.allocations.map(a=>'<tr><td>'+v2PayEsc_(a.soNo)+'</td><td style="text-align:right">'+fmt(a.amount)+'</td></tr>').join('');
  const markup='<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:19mm}body{font:13px Arial,sans-serif;color:#233e48}header{border-bottom:3px solid #1e665c;padding-bottom:14px}.brand{font-size:26px;font-weight:800;color:#20584f}.sub{font-size:11px;color:#71868e;margin-top:3px}h1{font-size:18px;letter-spacing:1px;margin:27px 0 12px}table{width:100%;border-collapse:collapse;margin:17px 0}td,th{padding:8px;border-bottom:1px solid #dce6e8;text-align:left}.amount{background:#edf6f2;padding:18px;font-size:25px;font-weight:bold;color:#17654e}.muted{color:#70828b;font-size:11px;line-height:1.6}.footer{margin-top:45px;border-top:1px solid #dce6e8;padding-top:14px}</style></head><body>'+
    '<header><div class="brand">PADOVA</div><div class="sub">Bedding Essentials · Comfort You Can Trust, Quality You Can Feel.</div></header>'+
    '<h1>BUKTI PENERIMAAN PEMBAYARAN</h1><table><tr><th>No. Bukti</th><td>'+v2PayEsc_(pay.receiptNo)+'</td></tr><tr><th>Tanggal diterima</th><td>'+v2PayEsc_(pay.date)+'</td></tr><tr><th>Diterima dari</th><td>'+v2PayEsc_(pay.customer)+'</td></tr><tr><th>Metode</th><td>'+v2PayEsc_(pay.method)+'</td></tr><tr><th>Keterangan</th><td>'+v2PayEsc_(pay.type)+'</td></tr></table>'+
    '<div class="muted">Jumlah pembayaran diterima</div><div class="amount">'+fmt(pay.amount)+'</div>'+
    (pay.allocations.length?'<h2 style="font-size:14px;margin-top:28px">Alokasi Sales Order</h2><table><tr><th>No. Sales Order</th><th style="text-align:right">Jumlah dialokasikan</th></tr>'+rows+'</table>':'<p>Belum dialokasikan ke Sales Order tertentu.</p>')+
    (pay.unallocated>0?'<p>Belum dialokasikan: <b>'+fmt(pay.unallocated)+'</b></p>':'')+
    '<div class="footer"><p>Terima kasih atas pembayaran Anda.</p><p class="muted">Dokumen ini merupakan bukti penerimaan pembayaran, bukan invoice/faktur atau bukti pelunasan seluruh pesanan. Status pesanan mengikuti rincian SO terkait.</p></div></body></html>';
  const blob=HtmlService.createHtmlOutput(markup).getAs('application/pdf').setName('PADOVA-'+pay.receiptNo+'.pdf');
  return {ok:true,fileName:blob.getName(),base64:Utilities.base64Encode(blob.getBytes())};
}



;
/**
 * PADOVA Terminal — invoice issuance foundation (STAGING ONLY).
 *
 * One SO has at most one immutable invoice snapshot. Payment allocations stay
 * on SO IDs; neither invoicing nor SO delivery writes new cash or revenue.
 * Automatic issuance is attempted after final physical dispatch. A recovery
 * queue is derived from fully dispatched SOs lacking an invoice.
 */
const V2_INVOICE_HEADER={
  'Invoices':['Invoice ID','Invoice No','SO ID','SO No','Issue Date','Issue Mode','Owner Reason','Status','Request ID','SO Snapshot JSON','Payment Snapshot JSON','Issued At','Issued By','Correction Reference','Snapshot Hash'],
  'Invoice Lines':['Invoice Line ID','Invoice ID','Item Code','Description','Unit','Qty','Unit Price','Adjustment (+/-)','Line Total','Line No','Recorded At'],
  'Invoice Events':['Event ID','Request ID','Invoice ID','Event','At','Actor','Detail','Source']
};

function v2InvoiceRows_(ss){return v2Rows_(v2Sheet_(ss,'Invoices'),15)}
function v2InvoiceForSO_(ss,soId){return v2InvoiceRows_(ss).find(r=>String(r[2])===String(soId))}
function v2InvoiceNo_(ss){
  const used=new Set(v2InvoiceRows_(ss).map(r=>v2Ref_(r[1])));let n=0;
  used.forEach(no=>{const m=no.match(/^INV-V3-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let no;do{n++;no='INV-V3-'+String(n).padStart(4,'0')}while(used.has(no));
  return no;
}
function v2InvoiceOrder_(ss,soNoOrId){
  const ref=v2Ref_(soNoOrId);
  const so=v2SOSnapshot_(ss).orders.find(o=>v2Ref_(o.no)===ref||v2Ref_(o.id)===ref);
  if(!so)throw Error('Sales Order not found');
  return so;
}
function v2InvoiceDelivery_(so){
  const lines=so.items||[];
  const full=so.status==='CONFIRMED'&&lines.some(l=>Number(l.shipped)>Number(l.historicalQty||0))&&lines.every(l=>Number(l.remaining)===0&&Number(l.shipped)===Number(l.qty));
  return {full,remaining:lines.reduce((n,l)=>n+Math.max(0,Number(l.remaining)||0),0),shipped:lines.reduce((n,l)=>n+(Number(l.shipped)||0),0),ordered:lines.reduce((n,l)=>n+(Number(l.qty)||0),0)};
}
function v2InvoicePaymentHistory_(ss,soId,issueDate){
  return v2PaymentSnapshot_(ss).payments.filter(p=>p.status==='ACTIVE'&&String(p.date).slice(0,10)<=issueDate).map(p=>{
    const a=p.allocations.find(x=>String(x.soId)===String(soId));
    return a?{paymentId:p.id,receiptNo:p.receiptNo,date:p.date,amount:a.amount,method:p.method}:null;
  }).filter(Boolean).reverse();
}
function v2InvoiceDataFromRow_(ss,row,currentMap,paymentMap){
  const so=JSON.parse(String(row[9]||'{}')),paidAtIssue=JSON.parse(String(row[10]||'[]'));
  const paymentsNow=paymentMap.get(String(row[2]))||[],nowPaid=paymentsNow.reduce((n,p)=>n+p.amount,0);
  const asIssuedPaid=paidAtIssue.reduce((n,p)=>n+Number(p.amount||0),0);
  const current=currentMap.get(String(row[2]));
  // A later SO amendment must never rewrite the issued document silently.
  const frozen=JSON.stringify({customer:so.customer,shipping:so.shipping,other:so.other,items:(so.items||[]).map(l=>[l.itemCode,l.qty,l.price,l.adjustment,l.itemName,l.unit,l.notes||'',l.adjustmentReason||''])});
  const changed=current?JSON.stringify({customer:current.customer,shipping:current.shipping,other:current.other,items:(current.items||[]).map(l=>[l.itemCode,l.qty,l.price,l.adjustment,l.itemName,l.unit,l.notes||'',l.adjustmentReason||''])})!==frozen:true;
  const dispatchedNow=current?v2InvoiceDelivery_(current):{full:false};
  const fulfillmentReopened=String(row[5])==='AUTO_FINAL_DISPATCH'&&!dispatchedNow.full;
  const grandTotal=Number(so.grandTotal)||0;
  return {id:String(row[0]),invoiceNo:String(row[1]),soId:String(row[2]),soNo:String(row[3]),issueDate:String(row[4]),mode:String(row[5]),reason:String(row[6]||''),status:String(row[7]),customer:String(so.customer||''),grandTotal,deliveryReferences:so.deliveryReferences||[],lines:so.items||[],shipping:Number(so.shipping)||0,other:Number(so.other)||0,paymentsAtIssue:paidAtIssue,paidAtIssue:asIssuedPaid,remainingAtIssue:grandTotal-asIssuedPaid,paidNow:nowPaid,dueNow:grandTotal-nowPaid,requiresReview:changed||fulfillmentReopened,reviewReason:changed?'SO details changed after invoice issuance':fulfillmentReopened?'A dispatch was corrected after final invoicing':''};
}
function v2InvoiceSnapshot_(ss){
  const orders=v2SOSnapshot_(ss).orders;
  const map=new Map(orders.map(o=>[o.id,o]));
  const paymentMap=new Map();
  v2PaymentSnapshot_(ss).payments.filter(p=>p.status==='ACTIVE').forEach(p=>p.allocations.forEach(a=>{
    const list=paymentMap.get(a.soId)||[];
    list.push({paymentId:p.id,receiptNo:p.receiptNo,date:p.date,amount:a.amount,method:p.method});
    paymentMap.set(a.soId,list);
  }));
  const invoices=v2InvoiceRows_(ss).map(row=>v2InvoiceDataFromRow_(ss,row,map,paymentMap)).reverse();
  const deliveries=v2AllDispatchStats_(ss).dispatches;
  for(const inv of invoices){
    inv.originalDeliveryReferences=inv.deliveryReferences;
    inv.deliveryReferences=[...new Set(deliveries.filter(d=>d.soId===inv.soId&&d.net>0).map(d=>d.sjNo))];
  }
  const bySO=new Set(invoices.map(i=>i.soId));
  return {suggestedInvoiceNo:v2InvoiceNo_(ss),invoices,orders:orders.map(o=>{
    const delivery=v2InvoiceDelivery_(o);
    return {soId:o.id,soNo:o.no,customer:o.customer,status:o.status,total:o.grandTotal,full:delivery.full,remaining:delivery.remaining,shipped:delivery.shipped,ordered:delivery.ordered,invoiceIssued:bySO.has(o.id),invoiceNo:invoices.find(i=>i.soId===o.id)?.invoiceNo||''};
  })};
}
function v2InvoiceEnsureLines_(ss,id,so){
  const sheet=v2Sheet_(ss,'Invoice Lines'),existing=v2Rows_(sheet,11).filter(r=>String(r[1])===id);
  (so.items||[]).forEach((l,i)=>{
    const snapshot=[l.itemCode,l.itemName,l.unit,l.qty,l.price,l.adjustment,l.lineTotal,i+1];
    const found=existing.find(r=>Number(r[9])===i+1);
    if(found){
      if(JSON.stringify(found.slice(2,10).map((v,j)=>j>=3&&j<=6?Number(v):v))!==JSON.stringify(snapshot.map((v,j)=>j>=3&&j<=6?Number(v):v)))throw Error('Conflicting invoice line snapshot');
      return;
    }
    sheet.appendRow([v2Id_('ILN'),id,...snapshot,new Date()]);
  });
}
function v2InvoiceEnsureEvent_(ss,id,requestId,mode,reason){
  const sheet=v2Sheet_(ss,'Invoice Events');
  if(!v2Rows_(sheet,8).some(r=>String(r[1])===requestId)){
    sheet.appendRow([v2Id_('IEV'),requestId,id,'ISSUE',new Date(),mode==='AUTO_FINAL_DISPATCH'?'SYSTEM':'OWNER',reason,mode]);
  }
}
function v2InvoiceIssueInternal_(ss,body,auto){
  const requestId=v2ValidRequest_(body.requestId);
  const so=v2InvoiceOrder_(ss,body.soId||body.soNo);
  const existing=v2InvoiceForSO_(ss,so.id);
  if(existing){
    const old=JSON.parse(String(existing[9]||'{}'));
    v2InvoiceEnsureLines_(ss,String(existing[0]),old);
    v2InvoiceEnsureEvent_(ss,String(existing[0]),String(existing[8]),String(existing[5]),String(existing[6]||''));
    return {invoiceId:String(existing[0]),invoiceNo:String(existing[1]),duplicate:true};
  }
  if(v2InvoiceRows_(ss).some(r=>String(r[8])===requestId))throw Error('Invoice request ID already used for another SO');
  if(so.status!=='CONFIRMED')throw Error('Only a confirmed SO may be invoiced');
  const delivery=v2InvoiceDelivery_(so);
  const override=body.earlyOverride===true&&!auto;
  const reason=v2SafeText_(body.overrideReason||'',200);
  if(!delivery.full&&(!override||!reason))throw Error('Final delivery not complete. Owner early issuance requires override and reason');
  const suggested=v2InvoiceNo_(ss),requested=v2SafeText_(body.invoiceNo||'',60),no=auto?suggested:requested||suggested;
  if(!/^[\w.\/-]{3,60}$/.test(no))throw Error('Invoice number accepts letters, digits, - . / _ only');
  if(v2InvoiceRows_(ss).some(r=>v2Ref_(r[1])===v2Ref_(no)))throw Error('Invoice number already issued');
  if(!auto&&requested&&requested!==suggested&&!reason)throw Error('Owner reason required for custom invoice number');
  const mode=auto?'AUTO_FINAL_DISPATCH':delivery.full?'OWNER_FINAL':'OWNER_EARLY';
  const date=v2Date_(body.issueDate);
  // Freeze the contributing delivery references at issue time, including partial SJs.
  so.deliveryReferences=[...new Set(v2AllDispatchStats_(ss).dispatches
    .filter(d=>d.soId===so.id&&d.posted&&d.net>0&&d.sjNo).map(d=>d.sjNo))];
  const history=v2InvoicePaymentHistory_(ss,so.id,date);
  const id='INV-'+requestId;
  const hash=v2Hash_(JSON.stringify({no,date,so,history,mode,reason}));
  v2Sheet_(ss,'Invoices').appendRow([id,no,so.id,so.no,date,mode,reason,'ISSUED',requestId,JSON.stringify(so),JSON.stringify(history),new Date(),auto?'SYSTEM':'OWNER','',hash]);
  v2InvoiceEnsureLines_(ss,id,so);
  v2InvoiceEnsureEvent_(ss,id,requestId,mode,reason);
  return {invoiceId:id,invoiceNo:no,duplicate:false};
}
function v2IssueInvoice_(body){return v2Lock_(body,ss=>{
  const result=v2InvoiceIssueInternal_(ss,body,false);
  return Object.assign({ok:true},result,v2InvoiceSnapshot_(ss));
})}
function v2InvoiceAfterDispatch_(ss,soId){
  // Called inside the dispatch's existing lock. Never return financial data to staff.
  try{
    const so=v2InvoiceOrder_(ss,soId);
    if(!v2InvoiceDelivery_(so).full)return;
    v2InvoiceIssueInternal_(ss,{requestId:'auto-final-'+soId,soId,issueDate:Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd')},true);
  }catch(err){
    // Physical dispatch has already posted. Staff must not retry stock because
    // of an invoice failure. Owner invoice screen shows READY TO ISSUE.
    Logger.log('PADOVA invoice pending owner review: '+String(err&&err.message||err));
  }
}
function v2InvoiceEsc_(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function v2InvoicePdf_(body){
  const ss=v2Open_(),record=v2InvoiceSnapshot_(ss).invoices.find(i=>i.id===String(body.invoiceId||''));
  if(!record)throw Error('Invoice not found');
  const fmt=n=>'Rp '+Number(n).toLocaleString('id-ID'),esc=v2InvoiceEsc_;
  const itemRows=record.lines.map(l=>'<tr><td>'+esc(l.itemName||l.itemCode)+
    (l.notes?'<div class="small">Spesifikasi: '+esc(l.notes)+'</div>':'')+
    '</td><td>'+Number(l.qty)+' '+esc(l.unit)+'</td><td class="money">'+fmt(l.price)+
    '</td><td class="money">'+fmt(l.adjustment)+'</td><td class="money">'+fmt(l.lineTotal)+'</td></tr>').join('');
  const payments=record.paymentsAtIssue.map(p=>'<tr><td>'+esc(p.date)+'</td><td>'+esc(p.receiptNo)+'</td><td class="money">'+fmt(p.amount)+'</td></tr>').join('');
  const html='<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:17mm}body{font:12px Arial,sans-serif;color:#233d48}.brand{font-weight:bold;font-size:25px;color:#1b6554}.sub{font-size:10px;color:#6f858a}.test{background:#fff1d5;color:#96650c;font-weight:bold;padding:7px;text-align:center;margin:14px 0}h1{font-size:20px;margin:17px 0}table{width:100%;border-collapse:collapse;margin:15px 0}td,th{text-align:left;border-bottom:1px solid #dce6e9;padding:7px 5px;vertical-align:top}.money{text-align:right;white-space:nowrap}.totals{margin-left:auto;width:53%;min-width:250px}.totals td{padding:7px}.grand{font-weight:bold;background:#e8f4ef}.small{font-size:10px;color:#697f87}.footer{border-top:1px solid #dce6e9;padding-top:12px;margin-top:32px}</style></head><body>'+
    '<div class="brand">PADOVA</div><div class="sub">Bedding Essentials · Comfort You Can Trust, Quality You Can Feel.</div><div class="test">BUKAN FAKTUR PAJAK</div>'+
    '<h1>INVOICE</h1><table><tr><th>No. Invoice</th><td>'+esc(record.invoiceNo)+'</td><th>Tanggal Terbit</th><td>'+esc(record.issueDate)+'</td></tr><tr><th>No. Sales Order</th><td>'+esc(record.soNo)+'</td><th>Ditagihkan kepada</th><td>'+esc(record.customer)+'</td></tr></table>'+
    (record.deliveryReferences.length?'<p>Surat Jalan: '+record.deliveryReferences.map(esc).join(', ')+'</p>':'')+
    '<table><thead><tr><th>Barang</th><th>Jumlah</th><th class="money">Harga Satuan</th><th class="money">Penyesuaian</th><th class="money">Jumlah</th></tr></thead><tbody>'+itemRows+'</tbody></table>'+
    '<table class="totals"><tr><td>Ongkir</td><td class="money">'+fmt(record.shipping)+'</td></tr><tr><td>Biaya lainnya</td><td class="money">'+fmt(record.other)+'</td></tr><tr class="grand"><td>Total Pesanan</td><td class="money">'+fmt(record.grandTotal)+'</td></tr></table>'+
    '<h2 style="font-size:14px;margin-top:25px">Riwayat Pembayaran s.d. Tanggal Invoice</h2>'+
    (payments?'<table><thead><tr><th>Tanggal</th><th>No. Bukti Pembayaran</th><th class="money">Diterima untuk SO ini</th></tr></thead><tbody>'+payments+'</tbody></table>':'<p>Belum ada pembayaran yang diterima.</p>')+
    '<table class="totals"><tr><td>Sudah dibayar</td><td class="money">'+fmt(record.paidAtIssue)+'</td></tr><tr class="grand"><td>Sisa saat invoice diterbitkan</td><td class="money">'+fmt(record.remainingAtIssue)+'</td></tr></table>'+
    '<div class="footer small">Riwayat pembayaran dan sisa di atas merupakan posisi pada tanggal invoice diterbitkan. Pembayaran selanjutnya dibuktikan dengan Bukti Penerimaan Pembayaran tersendiri. Dokumen ini adalah prototipe pengujian, bukan faktur pajak.</div></body></html>';
  const blob=HtmlService.createHtmlOutput(html).getAs('application/pdf').setName('PADOVA-'+record.invoiceNo+'.pdf');
  return {ok:true,fileName:blob.getName(),base64:Utilities.base64Encode(blob.getBytes())};
}



;
/** PADOVA Terminal — owner-only expense, transfer and generated Cash Book foundation. */
const V2_FINANCE_HEADER={
  'Expense Categories':['Category Code','Category Name','Active','Note','Classification'],
  'Expenses':['Expense ID','Expense No','Client Request ID','Expense Date','Paid To','Description','Amount','Account ID','Reference','Notes','Status','Category Revision','Category Plan JSON','Recorded At','Recorded By','Payload Hash','Void Request ID','Void Reason'],
  'Expense Splits':['Split ID','Expense ID','Category Code','Amount','Revision','Recorded At'],
  'Expense Events':['Event ID','Client Request ID','Recorded At','Expense ID','Action','Before JSON','After JSON','Reason','Recorded By'],
  'Transfers':['Transfer ID','Client Request ID','Transfer Date','From Account','To Account','Amount','Description','Reference','Status','Payload Hash','Recorded At','Recorded By','Void Request ID','Void Reason']
};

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
  used.forEach(no=>{const m=no.match(/^EXP-V3-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let value;do{value='EXP-V3-'+String(++n).padStart(4,'0')}while(used.has(value));return value;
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



;
/** PADOVA Terminal — owner-only supplier payments and Accounts Payable (TEST ONLY).
 * Purchase lines are the single source of invoiced obligations. This module
 * never changes stock or invents a payable when a purchase amount is missing.
 */
const V2_SUPPLIER_HEADER={
  'Supplier Payments':['Payment ID','Payment No','Client Request ID','Payment Date','Supplier','Amount','Account ID','Method','Reference','Notes','Status','Allocation Revision','Allocation Plan JSON','Recorded At','Recorded By','Payload Hash','Void Request ID','Void Reason','Reallocate Request ID','Reallocate Hash'],
  'Supplier Payment Allocations':['Allocation ID','Payment ID','Bill Key','Supplier','Supplier Invoice No','Amount','Revision','Recorded At'],
  'Supplier Payment Events':['Event ID','Client Request ID','Changed At','Subject ID','Action','Before JSON','After JSON','Reason','Changed By'],
  'Supplier Invoice Terms':['Bill Key','Supplier','Supplier Invoice No','Due Date','Terms Note','Revision','Changed At','Changed By','Client Request ID','Payload Hash']
};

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
  used.forEach(no=>{const m=no.match(/^SP-V3-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let no;do{no='SP-V3-'+String(++n).padStart(4,'0')}while(used.has(no));return no;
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
function v2SupplierPay_(body){return v2Lock_(body,ss=>{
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
function v2SupplierReallocate_(body){return v2Lock_(body,ss=>{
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
function v2SupplierVoid_(body){return v2Lock_(body,ss=>v2StartVoid_(ss,body,true))}
function v2SupplierDue_(body){return v2Lock_(body,ss=>{
  const req=v2ValidRequest_(body.requestId),key=String(body.key||''),due=String(body.dueDate||'').trim(),note=v2SafeText_(body.note,200),reason=v2SafeText_(body.reason,200);
  if(due)v2Date_(due);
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



;
/**
 * PADOVA Terminal — Four Workbook Pilot Integrity Check (READ ONLY).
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
    const status={Purchasing:12,Payments:11,'Supplier Payments':10,Transfers:8,Expenses:10}[name];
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



// Install in a new, independent Apps Script project with the Official workbook build.
function verifyOfficial(){
 v2AuthorizeOwner_()
 if(V3_FIELD!==false||Session.getEffectiveUser().getEmail()!==V2_OWNER_EMAIL)throw Error('Wrong environment')
 const books=v3Books_()
 const check=checkPadovaV2FourWorkbookPilot()
 if(!check.ok||check.checked!==30)throw Error(JSON.stringify(check.failures))
 const count=books.inventory.getSheetByName('Item Master').getLastRow()-1
 if(count<97)throw Error('Check catalog')
 const reports=refreshShadowReports()
 if(!reports.ok||!reports.message.startsWith('20 registers'))throw Error('Review reports')
 const triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pollShadowReports')
 if(!triggers.length)ScriptApp.newTrigger('pollShadowReports').timeBased().everyMinutes(5).create()
 if(triggers.length>1)throw Error('Review duplicate schedules')
 console.log(JSON.stringify({mappings:check.checked,items:count,reports:reports.message,zone:Session.getScriptTimeZone()}))
}
let websiteRole_=''
function webPrincipal_(){return websiteRole_==='manager'?V2_OWNER_EMAIL:Session.getActiveUser().getEmail()}
function pagesLock_(fn){
 const l=LockService.getScriptLock();l.waitLock(10000)
 try{return fn(PropertiesService.getScriptProperties())}finally{l.releaseLock()}
}
function pagesInvite_(role){
 return pagesLock_(p=>{
  const code=String(parseInt(Utilities.getUuid().replace(/-/g,'').slice(0,12),16)%100000000).padStart(8,'0')
  p.setProperty('O27_INV_'+role,JSON.stringify({until:Date.now()+300000,hash:v2Hash_(role+code),tries:5}))
  return {code}
 })
}
function doGet(e){
 if(e?.parameter?.setup==='owner'&&V3_FIELD===false&&Session.getActiveUser().getEmail()===V2_OWNER_EMAIL){
  return ContentService.createTextOutput('PADOVA Management • '+pagesInvite_('manager').code+' • 5 min')
 }
 return v2Json_({app:'PADOVA-OFFICIAL-27',field:V3_FIELD})
}
function pagesRequest_(e){
 const raw=e?.postData?.contents
 if(V3_FIELD!==false||!raw||raw.length>280000||Session.getEffectiveUser().getEmail()!==V2_OWNER_EMAIL)throw Error()
 const {role,path,token,body:b}=JSON.parse(raw)
 if(!['staff','manager'].includes(role)||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error()
 const staff=role==='staff',id=v2Hash_(token),now=Date.now()
 const auth=pagesLock_(p=>{
  const devices=JSON.parse(p.getProperty('O27_DEVICES')||'[]').filter(d=>d.until>now)
  const save=list=>p.setProperty('O27_DEVICES',JSON.stringify(list))
  if(path==='pair'){
   const k='O27_INV_'+role,i=JSON.parse(p.getProperty(k)||'null')
   if(!i||i.until<now||i.tries<=0||devices.length>=24&&!staff)throw Error()
   if(typeof b.code!=='string'||!/^\d{8}$/.test(b.code)||v2Hash_(role+b.code)!==i.hash){
    i.tries--;p.setProperty(k,JSON.stringify(i));throw Error()
   }
   p.deleteProperty(k)
   save([...devices.filter(d=>d.id!==id&&(!staff||d.role!=='staff')),{id,role,created:now,until:now+86400000*(staff?180:90)}])
   return {paired:true}
  }
  if(!devices.some(d=>d.id===id&&d.role===role))return {expired:true}
  if(path==='session')return {ok:true}
  if(path==='logout'){save(devices.filter(d=>d.id!==id));return {ok:true}}
  if(!staff&&path==='sessions')return devices.map(d=>({...d,me:d.id===id}))
  if(!staff&&path==='revoke'&&b.id!==id){save(devices.filter(d=>d.id!==b.id));return {ok:true}}
  return null
 })
 if(auth)return auth
 if(!staff&&path==='invite')return pagesInvite_(b.staff?'staff':'manager')
 if(path!=='rpc')throw Error()
 const {method,arg}=b
 websiteRole_=role
 try{
  if(role==='staff'){
   if(method!=='v2StaffApi'||!['stockChoices','itemLookup','stockIn','stockOut','dispatchChoices','dispatchLookup','dispatchBatchConfirm'].includes(arg?.action))throw Error('Denied')
   const {action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items}=arg
   const clean={action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items:items?.map(({itemCode,soLineId,qty})=>({itemCode,soLineId,qty})),overrideReservation:false}
   return v2StaffApi(clean)
  }
  v2AuthorizeOwner_()
  switch(method){
   case 'v3Dashboard':return v3Dashboard(arg===true)
   case 'v3View':return v3View(arg)
   case 'v2OwnerApi':return v2OwnerApi(arg)
   case 'refreshShadowReports':return refreshShadowReports()
   default:throw Error('Denied')
  }
 }finally{websiteRole_=''}
}
function doPost(e){
 try{return v2Json_({accepted:true,result:pagesRequest_(e)})}
 catch(_){return v2Json_({accepted:false})}
}
