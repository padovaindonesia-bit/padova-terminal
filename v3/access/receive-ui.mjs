export function receivingUI(key,page){
 if(key!=='owner')return page.replace("+'</article>'",`+(view==='Receipt Matching'&&Number(r[5])>0&&r[12]?'<a style="display:inline-block;background:#a72c30;color:white;border-radius:8px;padding:12px 18px;margin-top:12px" href="./?ui=owner&receive='+encodeURIComponent(r[12])+'">Match Receipt</a>':'')+'</article>'`)
 return page.replace('</head>',`<style>.receive [hidden]{display:none!important}.receive{background:#faf6f1;border-radius:10px;padding:14px;margin:12px 0}.receive small{display:block;line-height:1.5;margin:8px 0}.receive select{font-size:16px;width:100%}fieldset{min-width:0}.receive input[type=checkbox]{width:auto}</style></head>`)
 .replace('function render(){',`
 const targetLine=new URLSearchParams(location.search).get('receive')
 function controls(l){
  const options=[['wait','Not yet received / Match existing only'],['full','Received — all remaining'],['partial','Partially received'],['opening','Previously received — included in opening stock']]
  return '<div class="receive"><label>Goods receipt<select data-k="receive">'+options.map(([v,n])=>'<option value="'+v+'" '+(v===l.receive?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+
  (l.receive==='partial'?'<label>New quantity received ('+esc(l.stockUnit)+')<input type="number" min="0" step="any" required data-k="receiveQty" value="'+esc(l.receiveQty||'')+'"></label>':'')+
  '<small data-preview></small><label hidden data-review><input type="checkbox" data-review-box> I checked the other receipts below. They are separate deliveries.</label><small data-other></small></div>'
 }
 function preview(l,qty,left){
  const field=$('lines').children[lines.indexOf(l)],mode=l.receive||'wait'
  const delta=mode==='full'?left:mode==='partial'?Number(l.receiveQty):0
  const unit=' '+(l.stockUnit||''),adding=mode!=='wait',opening=mode==='opening'
  const matched=qty-left,extra=opening?left:delta
  const candidates=db.receipts.filter(r=>r.itemCode===l.itemCode&&r.availableQty>0&&norm(r.supplierDoc)!==norm($('invoice').value)&&!(l.manualOverride&&l.receiptIds.includes(r.id)))
  const review=adding&&left>0&&candidates.length>0,box=field.querySelector('[data-review-box]')
  field.querySelector('[data-review]').hidden=!review
  field.querySelector('[data-other]').textContent=review?candidates.map(r=>r.supplierDoc+' · '+r.availableQty+' '+r.unit).join(' / '):''
  l.expectedLeft=left;l.reviewed=review&&box.checked?candidates.map(r=>r.id):[]
  l.error=adding&&left<=0?'Already matched. Choose Match existing only.':mode==='partial'&&!(delta>0&&delta<left)?'Enter a new quantity below '+left+unit+'.':review&&!box.checked?'Review the other receipts before saving.':''
  field.querySelector('[data-preview]').textContent=(l.openingQty?'Opening stock included · '+l.openingQty+unit+'. ':'')+'Already linked or suggested · '+matched+unit+' · Stock change +'+(delta||0)+unit+(opening?' · Already counted in opening stock':'')+(l.error?' · '+l.error:'')
  return l.error?left:left-extra
 }
 function render(){`)
 .replace(`</div><label class="toggle"><input type="checkbox" data-manual`,`</div>'+controls(l)+'<label class="toggle"><input type="checkbox" data-manual`)
 .replace(`'Automatic matching by invoice reference'`,`'Existing receipts with this invoice reference are applied first.'`)
 .replace("r.netQty+' '+r.unit","r.availableQty+' '+r.unit+' free'")
 .replace("left=qty-(reserved","left=qty-(l.openingQty||0)-(reserved")
 .replace(' let full=qty',' left=preview(l,qty,left);let full=qty')
 .replace("if(k==='itemCode'){","if(k==='receive'){render();return}if(k==='itemCode'){l.receive='wait';l.receiveQty='';")
 .replace("if(el.hasAttribute('data-manual'))","if(el.hasAttribute('data-review-box'))summary();if(el.hasAttribute('data-manual'))")
 .replace("if(pending?.action==='saveInvoicePurchase')","if(pending&&['saveInvoicePurchase','receivePurchase'].includes(pending.action))")
 .replace("pending={action:'saveInvoicePurchase'",`summary();const issue=lines.find(l=>l.error);if(issue){$('msg').textContent=issue.error;return}
 if(!db.receivingVersion){$('msg').textContent='Refresh Purchasing to connect to receiving.';return}
 pending={action:'receivePurchase'`)
 .replaceAll('adjustmentMinus,manualOverride,receiptIds}', 'adjustmentMinus,manualOverride,receiptIds,receive,receiveQty,expectedLeft,reviewed}')
 .replace("reset();refresh().catch",`reset();refresh().then(()=>{
   if(!targetLine||pending)return
   const p=db.purchases.find(x=>(x.lines||[{lineId:x.id}]).some(y=>y.lineId===targetLine))
   if(!p){$('msg').textContent='This line changed. Refresh Receipt matching.';return}
   $('search').value=p.invoice;history()
   const btn=Array.from($('history').querySelectorAll('button')).find(b=>b.dataset.id===p.id)
   if(!btn)return
   btn.click()
   const field=$('lines').children[lines.findIndex(l=>l.lineId===targetLine)]
   field.style.border='2px solid #ae3031';field.querySelector('[data-k=receive]').focus()
   field.scrollIntoView({block:'center'})
 }).catch`)
}
