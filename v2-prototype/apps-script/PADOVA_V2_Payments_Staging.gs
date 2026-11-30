/**
 * PADOVA V2 — owner-only customer payment foundation (STAGING).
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
function v2InitPaymentTabs_(ss){
  Object.keys(V2_PAYMENT_HEADER).forEach(function(name){
    let s=ss.getSheetByName(name);
    if(!s)s=ss.insertSheet(name);
    const labels=V2_PAYMENT_HEADER[name],actual=s.getRange(1,1,1,labels.length).getDisplayValues()[0];
    labels.forEach((label,i)=>{if(actual[i]&&actual[i]!==label)throw Error('Unexpected '+name+' header '+(i+1));if(!actual[i])s.getRange(1,i+1).setValue(label)});
  });
  const accounts=v2Sheet_(ss,'Payment Accounts');
  if(accounts.getLastRow()===1){
    accounts.appendRow(['DEMO-CASH','Kas PADOVA — DEMO','CASH','YES']);
    accounts.appendRow(['DEMO-BANK-A','Bank A — DEMO','BANK','YES']);
    accounts.appendRow(['DEMO-BANK-B','Bank B — DEMO','BANK','YES']);
  }
}
function v2PayAmount_(value,label,zeroAllowed){
  const n=Number(value);
  if(value===''||value===null||value===undefined||!Number.isSafeInteger(n)||(zeroAllowed?n<0:n<=0)||n>1e12)throw Error('Invalid '+label+' (whole Rupiah required)');
  return n;
}
function v2PayAccounts_(ss){return v2Rows_(v2Sheet_(ss,'Payment Accounts'),4).filter(r=>v2Ref_(r[3])==='YES').map(r=>({id:String(r[0]),name:String(r[1]),type:v2Ref_(r[2])})).filter(a=>['BANK','CASH'].includes(a.type))}
function v2PayRows_(ss){return v2Rows_(v2Sheet_(ss,'Payments'),21)}
function v2PayAllocationRows_(ss){return v2Rows_(v2Sheet_(ss,'Payment Allocations'),7)}
function v2PayAllocations_(ss,id,revision){return v2PayAllocationRows_(ss).filter(r=>String(r[1])===id&&Number(r[5])===revision).map(r=>({soId:String(r[2]),soNo:String(r[3]),amount:Number(r[4])||0}))}
function v2PayActive_(ss){
  return v2PayRows_(ss).filter(r=>v2Ref_(r[11])==='ACTIVE').map(r=>({id:String(r[0]),amount:Number(r[5])||0,allocations:v2PayAllocations_(ss,String(r[0]),Number(r[12])||1)}));
}
function v2PaySOAvailable_(ss,excludePayId){
  const orders=v2SOSnapshot_(ss).orders;
  const booked=new Map();
  v2PayActive_(ss).filter(p=>p.id!==excludePayId).forEach(p=>p.allocations.forEach(a=>booked.set(a.soId,(booked.get(a.soId)||0)+a.amount)));
  return orders.map(o=>{
    // Once billed, use the frozen invoice amount as the financial reference,
    // even if the operational SO is later amended for review.
    const issued=v2InvoiceForSO_(ss,o.id);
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
  used.forEach(no=>{const m=no.match(/^PB-V2-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let value;do{n++;value='PB-V2-'+String(n).padStart(4,'0')}while(used.has(value));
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
function v2ReceivePayment_(body){return v2Lock_(function(ss){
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
    return Object.assign({ok:true,duplicate:true,paymentId:id,receiptNo:String(existing[1])},v2PaymentSnapshot_(ss));
  }
  const plan=v2PayResolved_(ss,customer,input,amount,'',override,reason),id='PAY-'+req,receiptNo=v2PayNewReceiptNo_(ss);
  sheet.appendRow([id,receiptNo,req,date,customer,amount,accountId,method,reference,type,notes,'ACTIVE',1,new Date(),'OWNER',fingerprint,'','','','',JSON.stringify(plan)]);
  v2PayEnsureAllocations_(ss,id,1,plan);
  v2PayCash_(ss,req,date,accountId,'IN',amount,'CUSTOMER_PAYMENT',id,customer,reference,'Payment received');
  v2Sheet_(ss,'Payment Changes').appendRow([v2Id_('PCH'),req,new Date(),id,'RECEIVE','',JSON.stringify({receiptNo,customer,amount,accountId,plan}),'','OWNER']);
  return Object.assign({ok:true,paymentId:id,receiptNo,duplicate:false},v2PaymentSnapshot_(ss));
})}
function v2ReallocatePayment_(body){return v2Lock_(function(ss){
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
function v2VoidPayment_(body){return v2Lock_(function(ss){
  const req=v2ValidRequest_(body.requestId),id=String(body.paymentId||''),reason=v2SafeText_(body.reason,200);
  if(!reason)throw Error('Owner correction reason required');
  const sheet=v2Sheet_(ss,'Payments'),rows=v2PayRows_(ss),index=rows.findIndex(r=>String(r[0])===id);
  if(index<0)throw Error('Payment not found');
  const row=rows[index];
  if(v2Ref_(row[11])==='VOID'){
    if(String(row[16])!==req)throw Error('Payment already voided');
    return Object.assign({ok:true,duplicate:true},v2PaymentSnapshot_(ss));
  }
  if(v2Ref_(row[11])!=='ACTIVE')throw Error('Payment not active');
  // A bookkeeping void offsets the recorded receipt; a physical customer
  // refund is a separate future cash-out workflow, not implied here.
  v2PayCash_(ss,req,row[3],String(row[6]),'OUT',Number(row[5]),'PAYMENT_VOID',id,String(row[4]),String(row[8]),'Bookkeeping correction: '+reason);
  sheet.getRange(index+2,12).setValue('VOID');
  sheet.getRange(index+2,17,1,2).setValues([[req,reason]]);
  if(!v2Rows_(v2Sheet_(ss,'Payment Changes'),9).some(r=>String(r[1])===req))v2Sheet_(ss,'Payment Changes').appendRow([v2Id_('PCH'),req,new Date(),id,'VOID',JSON.stringify({status:'ACTIVE',amount:Number(row[5])}),JSON.stringify({status:'VOID'}),reason,'OWNER']);
  return Object.assign({ok:true,duplicate:false},v2PaymentSnapshot_(ss));
})}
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
