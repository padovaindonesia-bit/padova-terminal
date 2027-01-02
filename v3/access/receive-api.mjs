export function receiving(src){
 const change=(a,b)=>{if(src.split(a).length!==2)throw Error(a);src=src.replace(a,()=>b)}
 change('return {items,historicalItems,receipts,purchases};','return {items,historicalItems,receipts,purchases,receivingVersion:1};')
 change("if(body.action==='saveInvoicePurchase')return", "if(body.action==='saveInvoicePurchase'||body.action==='receivePurchase')return")
 change("'savePurchase','saveInvoicePurchase','paySupplier'","'savePurchase','saveInvoicePurchase','receivePurchase','paySupplier'")
 change("const result=p.kind==='management'?", "const result=p.kind==='inbound'?postInbound_(ss,p):p.kind==='management'?")
 change("function v2SaveInvoicePurchase_(body){",`function postInbound_(ss,p){
  const row=p.row,req=row[16],sheet=v2Sheet_(ss,'Purchasing'),journal=v2Sheet_(ss,'Purchase Save Requests');
  for(const receipt of p.inbound){
    receipt[1]=new Date(receipt[1]);
    if(!v2ReceiptByRequest_(ss,receipt[11]))v2Sheet_(ss,'Goods Receipts').appendRow(receipt);
    v2AppendMovement_(ss,receipt[11],v2FindItem_(ss,receipt[2]),'GOODS_RECEIPT','IN',receipt[3],receipt[0],receipt[7],'Purchase '+row[0]);
  }
  const i=v2Rows_(sheet,20).findIndex(r=>r[0]===row[0]);
  row[15]=new Date(row[15]);
  if(i<0)sheet.appendRow(row);else sheet.getRange(i+2,1,1,row.length).setValues([row]);
  if(!v2Rows_(journal,5).some(r=>r[0]===req))journal.appendRow([req,row[0],row[18],new Date(),row[17],JSON.stringify(row)]);
  return {ok:true,purchaseId:row[0]};
}
function v2SaveInvoicePurchase_(body){`)
 change("const previous=v2Movement_(ss,req);\n  if(previous&&(previous[4]!=='GOODS_RECEIPT'",`const previous=v2Movement_(ss,req);
  if(!previous&&v2Rows_(v2Sheet_(ss,'Goods Receipts'),12).some(r=>r[7]==='MANAGEMENT'&&v2Ref_(r[6])===v2Ref_(doc)&&r[2]===item.itemCode&&String(r[11]).startsWith('mgr.')))
    throw Error('Sudah diterima oleh manajemen. Hubungi manajemen untuk sisa pengiriman.');
  if(previous&&(previous[4]!=='GOODS_RECEIPT'`)
 change('let remaining=l.stockQty-l.allocations.reduce((sum,a)=>sum+a.qty,0);',`const before=prior.find(x=>x.lineId===l.lineId);
      if(before?.openingQty)l.openingQty=before.openingQty;
      let remaining=l.stockQty-(l.openingQty||0)-l.allocations.reduce((sum,a)=>sum+a.qty,0);`)
 change('    const total=lines.some(l=>l.subtotal',`    const inbound=[];
    for(const prev of prior){
      const line=lines.find(l=>l.lineId===prev.lineId);
      if((prev.openingQty||prev.allocations.length)&&(!line||line.itemCode!==prev.itemCode||v2PurchaseUnitKey_(line.stockUnit)!==v2PurchaseUnitKey_(prev.stockUnit)||line.matchedQty>line.stockQty||prev.allocations.some(a=>!line.allocations.some(x=>x.receiptId===a.receiptId&&x.qty>=a.qty))))
        throw Error('Existing receipts must stay linked. Review the original receipt before changing this line.');
    }
    for(const [i,l] of lines.entries()){
      const input=body.lines[i],mode=input.receive||'wait';
      if(mode==='wait')continue;
      const left=l.stockQty-l.matchedQty;
      if(left<=0||Number(input.expectedLeft)!==left)throw Error('Receipt totals changed. Reload the invoice and check matched quantities.');
      const available=state.receipts.filter(r=>r.itemCode===l.itemCode&&r.availableQty>0);
      if(available.some(r=>free.get(r.id)>0&&v2Ref_(r.supplierDoc)===v2Ref_(invoice)))throw Error('Match the existing supplier receipt first.');
      if(available.some(r=>free.get(r.id)>0&&!(input.reviewed||[]).includes(r.id)))throw Error('Review other available receipts before posting.');
      if(mode==='opening'){
        l.openingQty=(l.openingQty||0)+left;
      }else{
        const item=v2FindItem_(ss,l.itemCode);
        if(v2PurchaseUnitKey_(item.unit)!==v2PurchaseUnitKey_(l.stockUnit))throw Error('Use the inventory unit '+item.unit+' for receiving.');
        const n=mode==='full'?left:v2Qty_(input.receiveQty);
        if(mode!=='full'&&(mode!=='partial'||n>=left))throw Error('Enter less than the outstanding quantity or choose Received.');
        const rid=v2Id_('GR'),key='mgr.'+v2Hash_(req+':'+i);
        inbound.push([rid,new Date(),l.itemCode,n,item.unit,'',invoice,'MANAGEMENT','ACTIVE','','',key]);
        l.allocations.push({receiptId:rid,qty:n});
        if(l.manualOverride)l.receiptIds.push(rid);
      }
      l.matchedQty+=mode==='partial'?Number(input.receiveQty):left;
      l.status=l.matchedQty===l.stockQty?'MATCHED':'PARTIALLY MATCHED';
    }
    const total=lines.some(l=>l.subtotal`)
 change('      sheet.getRange(index+2,1,1,row.length).setValues([row]);\n    }else sheet.appendRow(row);\n    record(row);',`    }
    if(inbound.length)return v2Prepare_(ss,body,{kind:'inbound',inbound,row});
    if(index>=0)sheet.getRange(index+2,1,1,row.length).setValues([row]);
    else sheet.appendRow(row);
    record(row);`)
 change('p.matchedQty=p.allocations.reduce','p.matchedQty=(p.lines||[]).reduce((n,l)=>n+(l.openingQty||0),0)+p.allocations.reduce')
 change('matched=l.allocations.reduce((n,a)=>n+Number(a.qty),0),left=', 'matched=(l.openingQty||0)+l.allocations.reduce((n,a)=>n+Number(a.qty),0),left=')
 change("l.stockUnit,status,l.allocations.map", "l.stockUnit,status,(l.openingQty?'Opening stock × '+l.openingQty+' '+l.stockUnit+'  ':'')+l.allocations.map")
 return src
}
