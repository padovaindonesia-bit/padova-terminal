/**
 * PADOVA V2 — invoice issuance foundation (STAGING ONLY).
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
function v2InitInvoiceTabs_(ss){
  Object.keys(V2_INVOICE_HEADER).forEach(function(name){
    let sh=ss.getSheetByName(name);if(!sh)sh=ss.insertSheet(name);
    const labels=V2_INVOICE_HEADER[name],actual=sh.getRange(1,1,1,labels.length).getDisplayValues()[0];
    labels.forEach((label,i)=>{if(actual[i]&&actual[i]!==label)throw Error('Unexpected '+name+' header '+(i+1));if(!actual[i])sh.getRange(1,i+1).setValue(label)});
  });
}
function v2InvoiceRows_(ss){return v2Rows_(v2Sheet_(ss,'Invoices'),15)}
function v2InvoiceForSO_(ss,soId){return v2InvoiceRows_(ss).find(r=>String(r[2])===String(soId))}
function v2InvoiceNo_(ss){
  const used=new Set(v2InvoiceRows_(ss).map(r=>v2Ref_(r[1])));let n=0;
  used.forEach(no=>{const m=no.match(/^INV-V2-(\d+)$/);if(m)n=Math.max(n,Number(m[1]))});
  let no;do{n++;no='INV-V2-'+String(n).padStart(4,'0')}while(used.has(no));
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
    Logger.log('V2 STAGING invoice pending owner review: '+String(err&&err.message||err));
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
    '<div class="brand">PADOVA</div><div class="sub">Bedding Essentials · Comfort You Can Trust, Quality You Can Feel.</div><div class="test">TEST ONLY — NOT A COMMERCIAL TAX INVOICE</div>'+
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

