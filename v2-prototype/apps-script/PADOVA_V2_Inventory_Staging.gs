/**
 * PADOVA V2 — INVENTORY STAGING ONLY
 * Do not replace the existing PADOVA Terminal Apps Script with this file.
 *
 * - This isolated pilot routes data to FOUR allowlisted V2 test workbooks.
 * - Staff web endpoint supports physical stock movements only, authenticated by a
 *   private device token. It never returns or accepts prices/payments.
 * - Owner purchasing is restricted to the signed-in Padova owner only.
 *   It never posts inventory movements: stock comes from physical receipts.
 * - All changes use immutable event rows + stable clientRequestId.
 * - No source of stock other than POSTED Stock Movements.
 */
/**
 * PADOVA V2 SHADOW FIELD TEST — isolated from the fictional pilot and live Terminal.
 * Every production data sheet is allowlisted to ONE specific workbook.
 * Deploy only to a NEW Apps Script project. Never overwrite other apps.
 */
const V2_STAGING_SPREADSHEET_ID = '1PN5xu-6Km6n52WBHMqSf_pkZcYw9fTnynNItHOunmxw';
const V2_SPLIT_BOOK_IDS = Object.freeze({
  sales: '1aT3odEHq1JDRCnyRlKRdD1Ely8XNm9OCT4v2jRyXLbQ',
  inventory: '1PN5xu-6Km6n52WBHMqSf_pkZcYw9fTnynNItHOunmxw',
  purchasing: '1cHlIsBerI65yNYIDV_S4GflMB8TNwBLq1SDsFWb34PY',
  finance: '1DhAYfNzXDqyuooarunFK7DZP9jNlDYQy6FLWKW7Q5rw'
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
const V2_OWNER_EMAIL = 'padovaindonesia@gmail.com';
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
function setupPadovaV2Staging(){v2AuthorizeOwner_();return v2InitializeStaging_()}
function provisionPadovaV2TestDevice(){v2AuthorizeOwner_();return v2ProvisionStagingDevice_()}
function v2AuthorizeOwner_(){
  const email=String(Session.getActiveUser().getEmail()||'').trim().toLowerCase();
  if(email!==V2_OWNER_EMAIL)throw Error('Only the Padova owner can perform this action');
}

/** Run once from the owner-controlled Apps Script editor on a staging copy. */
function v2InitializeStaging_() {
  const ss = v2Open_();
  Object.keys(V2_HEADER).forEach(function(name){
    let sheet=ss.getSheetByName(name);
    if(!sheet)sheet=ss.insertSheet(name);
    const expected=V2_HEADER[name];
    const actual=sheet.getRange(1,1,1,expected.length).getDisplayValues()[0];
    expected.forEach(function(label,i){
      if(actual[i] && actual[i]!==label && !(name==='Goods Receipts' && i===11 && actual[i]==='')){
        throw Error('Unexpected header in '+name+' column '+(i+1)+': '+actual[i]);
      }
      if(!actual[i])sheet.getRange(1,i+1).setValue(label);
    });
  });
  v2InitPaymentTabs_(ss);
  v2InitInvoiceTabs_(ss);
  v2InitFinanceTabs_(ss);
  v2InitSupplierTabs_(ss);
  return 'Staging tables ready';
}

/**
 * Owner-only provisioning. Run from script editor, then privately enter the
 * resulting token on the test device. Never place the token in GitHub or URLs.
 */
function v2ProvisionStagingDevice_(){
  throw Error('Use Staff tablet activation on the Shadow owner dashboard');
}
function v2ManageStaffDevice(body){
  v2AuthorizeOwner_();
  const properties=PropertiesService.getScriptProperties(),key='SHADOW_STAFF_BROWSER_V1';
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

function v2ShadowTemplate_(file){
  const page=HtmlService.createTemplateFromFile(file);
  const base=ScriptApp.getService().getUrl();
  if(!base||!/^https:\/\/script\.google\.com\/macros\/s\//.test(base))
    throw Error('Shadow app deployment URL not available');
  page.shadowBaseUrl=base;
  page.shadowHomeUrl=base+'?ui=home';
  return page.evaluate();
}
function doGet(e) {
  // Pilot-only owner entry point: the bare /dev URL now opens one dashboard
  // instead of returning JSON. Keep an explicit read-only status endpoint.
  if(!e||!e.parameter||!e.parameter.ui||e.parameter.ui==='home'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Pilot_Home_Staging')
      .setTitle('PADOVA V2 — Owner Home (Shadow Only)');
  }
  if(e.parameter.ui==='status'){
    v2AuthorizeOwner_();
    return v2Json_({ok:true,app:'PADOVA V2 shadow field test',status:'test-only'});
  }
  // /dev is a private, editor-only test deployment. The versioned /exec
  // deployment is also restricted to the owner. Never use this with live data.
  if(e&&e.parameter&&e.parameter.ui==='staff'){
    return v2ShadowTemplate_('PADOVA_V2_Staff_Staging')
      .setTitle('PADOVA V2 — Staff Staging');
  }
  if(e&&e.parameter&&e.parameter.ui==='owner'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Owner_Staging')
      .setTitle('PADOVA V2 — Owner Purchasing Staging');
  }
  if(e&&e.parameter&&e.parameter.ui==='sales-orders'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Sales_Orders_Staging')
      .setTitle('PADOVA V2 — Sales Orders Staging');
  }
  if(e&&e.parameter&&e.parameter.ui==='payments'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Receive_Payment_Staging')
      .setTitle('PADOVA V2 — Receive Payment Staging');
  }
  if(e&&e.parameter&&e.parameter.ui==='invoices'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Invoice_Owner_Staging')
      .setTitle('PADOVA V2 — Invoices Staging');
  }
  if(e&&e.parameter&&e.parameter.ui==='finance'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Finance_Owner_Staging')
      .setTitle('PADOVA V2 — Expenses & Cash Book Staging');
  }
  if(e&&e.parameter&&e.parameter.ui==='supplier-payments'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Supplier_AP_Owner_Staging')
      .setTitle('PADOVA V2 — Supplier Payments & A/P Staging');
  }
  if(e&&e.parameter&&e.parameter.ui==='pilot-health'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('PADOVA_V2_Pilot_Health_Staging')
      .setTitle('PADOVA V2 — Pilot Diagnostics');
  }
  if(e&&e.parameter&&['dispatch','dispatch-owner'].includes(e.parameter.ui)){
    if(e.parameter.ui==='dispatch-owner')v2AuthorizeOwner_();
    const template=HtmlService.createTemplateFromFile('PADOVA_V2_Dispatch_Staging');
    template.ownerMode=e.parameter.ui==='dispatch-owner';
    template.shadowBaseUrl=ScriptApp.getService().getUrl();
    template.shadowHomeUrl=template.shadowBaseUrl+'?ui=home';
    return template.evaluate()
      .setTitle('PADOVA V2 — Dispatch Staging');
  }
  return v2Json_({ok:true,app:'PADOVA V2 shadow inventory',status:'test-only'});
}

function doPost(e) {
  try{return v2Json_(v2StaffApi(JSON.parse(e?.postData?.contents||'{}')))}
  catch(err){return v2Json_({ok:false,message:String(err&&err.message||err)})}
}

/** The only public staff bridge exposed to HTMLService/google.script.run. */
function v2StaffApi(body){
  try{
    if(!body||typeof body!=='object')throw Error('Invalid request');
    v2AuthorizeStaff_(body.deviceToken);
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
  const expected=PropertiesService.getScriptProperties().getProperty('SHADOW_STAFF_BROWSER_V1');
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
    if(!group)throw Error('Unregistered V2 pilot sheet: '+name);
    const id=V2_SPLIT_BOOK_IDS[group];
    if(!id)throw Error('V2 pilot workbook not configured: '+group);
    if(!cache[id]){
      const book=SpreadsheetApp.openById(id);
      if(!book||book.getId()!==id)throw Error('V2 pilot workbook mismatch: '+group);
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
  if(!sheet)throw Error('Missing V2 pilot sheet: '+name);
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
    v2Props_().setProperty('P2_DIRTY','1');
    if(body.deviceToken)v2AuthorizeStaff_(body.deviceToken);
    const ss=v2Open_(),pending=v2Pending_();
    if(pending){
      if(body.action==='resumePhase1'){
        v2AuthorizeOwner_();
        if(body.requestId!==pending.body.requestId)throw Error('Refresh diagnostics before recovery');
      }else if(v2RequestHash_(body)!==pending.hash)throw Error('Pending transaction. Owner must resume it in diagnostics.');
      return v2Replay_(ss,pending);
    }
    v2PeriodGuard_(ss,body);
    const result=action(ss);SpreadsheetApp.flush();return result
  }
  finally{lock.releaseLock()}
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
  used.forEach(no=>{const m=no.match(/^SO-V2-(\d+)$/);if(m)largest=Math.max(largest,Number(m[1]))});
  let suggestion;
  do{largest++;suggestion='SO-V2-'+String(largest).padStart(3,'0')}while(used.has(suggestion));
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
    if(body.action==='soSnapshot')return Object.assign({ok:true},v2SOSnapshot_(v2Open_()));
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
    invoiceAmount:r[10]===''?'':Number(r[10]),paymentStatus:String(r[12]||''),notes:String(r[13]||''),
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
    const terms=v2SafeText_(body.terms,200),dueDate=body.dueDate?v2Date_(body.dueDate):'';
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
  const owner=Session.getActiveUser().getEmail(), journal=v2Sheet_(ss,'SO Changes');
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

// One-time Shadow cutover. Pin the reviewed order IDs, revisions and active line quantities.
function reconcileShadowPreDispatchDeliveries(){
  v2AuthorizeOwner_();
  const result=v2Lock_(ss=>{
    if(v2Closed_())throw Error('Historical cutover disabled after close');
    const orders=v2Rows_(v2Sheet_(ss,'Sales Orders'),13),lines=v2SOLineRows_(ss);
    const plan=Array.from({length:16},(_,i)=>{
      const no='SO-V2-'+String(i+1).padStart(3,'0'),matches=orders.filter(o=>o[1]===no);
      if(matches.length!==1)throw Error('Expected exactly one '+no);
      const o=matches[0];return {soId:o[0],no,revision:o[9],lines:lines.filter(l=>l[1]===o[0]&&v2Ref_(l[8])!=='REMOVED').map(l=>({id:l[0],code:l[2],qty:l[3]}))};
    });
    if(v2Hash_(JSON.stringify(plan))!=='03813146d562f86e2cf3417c4fa699bed706647d18aa2632a4b9378f8c3916bd')throw Error('Cutover snapshot changed; review before proceeding');
    return v2RecordHistoricalDelivery_(ss,'shadow-cutover-20261210',plan,'Delivered before Shadow Dispatch go-live; physical stock already counted after shipment.');
  });
  console.log(JSON.stringify(result));return result;
}


// One write-ahead plan per script lock. Publish the marker only after every
// fragment is durable. Never accept a plan, row number or actor from the client.
const V2_RELEASE='shadow-phase2b.1', V2_PLAN='P1_WRITE', V2_CLOSE='P1_CLOSE';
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
  const event={seal:v2Seal_(ss,through),through,previous,owner:Session.getActiveUser().getEmail(),time:new Date(),reason};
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
const P2_NAMES={'PADOVA-CASH':'KAS PADOVA','PADOVA-BANK-A':'Manager Account','PADOVA-BANK-B':'Owner Account'};
function p2Name_(id,name){return P2_NAMES[id]||name||id}
function p2Categories_(categories){
  const map=new Map(categories.map(c=>[c.code,c]));
  for(const [code,name,group,kind] of P2_GUIDE){
    if(kind==='Guide')continue;
    const old=map.get(code);
    if(old){if(!old.historical)old.name=name;continue}
    if(['SALARY','WELFARE','DELIVERY','POWER','INTERNET','SUPPLIES','REPAIRS','MARKETING','BANK_FEES','INTEREST','TAX','OTHER'].includes(code))continue;
    map.set(code,{code,name:(kind==='Personal'?'Personal · ':'')+name,type:kind==='Personal'?'OTHER_CASH_OUTFLOW':'OPERATING_EXPENSE',historical:false,direction:'OUT'});
  }
  return [...map.values()];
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
    return [code,label,type,unit,+opening||0,ins,outs,physical,held,free,min,free<0?'Shortage':!physical?'Empty':free===0||min!==''&&free<=min?'Low stock':'OK'];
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
  if(e.cash)v2PayCash_(ss,p.body.requestId,e.date,e.account,e.delta>0?'IN':'OUT',Math.abs(e.delta),e.cash,e.id,e.staff||'Management',e.ref,e.reason);
  return {ok:true,reference:e.ref};
}
function p2Save_(body){return v2Lock_(body,ss=>{
  const rows=v2Rows_(p2Log_(),3),req=v2ValidRequest_(body.requestId),existing=rows.find(r=>r[0]==='MGT-'+req);
  if(existing){
    if(existing[1]!==v2RequestHash_(body))throw Error('Changed request');
    return {ok:true,duplicate:true,reference:JSON.parse(existing[2]).ref};
  }
  const event=p2Decision_(ss,body,rows.map(r=>JSON.parse(r[2])));
  const x=event;if(body.expected!==JSON.stringify([x.before,x.projected,x.after,x.system,x.delta,x.individual]))throw Error('Review again before confirming');
  if(event.cash&&v2Rows_(v2Sheet_(ss,'Cash Book'),12).some(c=>c[1]===req||v2Ref_(c[9])===v2Ref_(event.ref)))throw Error('Cash reference already in use');
  return v2Prepare_(ss,body,{kind:'management',event});
})}

// Only refresh pinned report caches. Selectors and transaction tables are never written.
function p2Cache_(r){
  return r.rows.map(row=>{
    const month=r.dateIndex<0?'All':p2Month_(row[r.dateIndex]);
    const terms='v '+row.join(' ').toLowerCase().replace(/ /g,'');
    return row.map(v=>v==null?'':typeof v==='string'&&/^[=+'@-]|^\d+$/.test(v)?"'"+v:v).concat([month,terms]);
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
  if(!e?.triggerUid||Session.getEffectiveUser().getEmail()!==V2_OWNER_EMAIL)v2AuthorizeOwner_();
  const props=v2Props_();
  if(props.getProperty('P2_DIRTY')||props.getProperty('P2_DAY')!==v2Date_())return p2Refresh_();
}
function p2Refresh_(){
  const mutex=LockService.getUserLock(),props=v2Props_();
  if(!mutex.tryLock(100))throw Error('Reports are being refreshed');
  try{
    const books={};
    for(const k of Object.keys(V2_SPLIT_BOOK_IDS))books[k]=SpreadsheetApp.openById(V2_SPLIT_BOOK_IDS[k]);
    const journal=books.finance.getSheetByName('Management Events'),mins=books.inventory.getSheetByName('Stock Minimums');
    if(journal.getSheetId()!==2623199||mins.getSheetId()!==2623198)throw Error('Check report configuration');
    const lock=LockService.getScriptLock();lock.waitLock(18000);
    let reports;
    try{
      if(v2Pending_())throw Error('Finish pending transaction first');
      props.deleteProperty('P2_DIRTY');
      reports=p2Reports_(p2Read_(books),v2Rows_(journal,3),v2Rows_(mins,2).filter(r=>r[0]&&Number.isFinite(r[1])&&r[1]>=0));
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
    props.setProperty('P2_DAY',v2Date_());
    return {ok:true,message:reports.length+' registers refreshed · '+stamp};
  }catch(e){props.setProperty('P2_DIRTY','1');throw e}
  finally{mutex.releaseLock()}
}
