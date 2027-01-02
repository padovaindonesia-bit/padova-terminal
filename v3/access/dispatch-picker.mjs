// Management only. Staff never receives an owner snapshot.
export function dispatchPicker(html){
 function replace(a,b){
  if(html.split(a).length!==2)throw Error('Dispatch template changed: '+a)
  html=html.replace(a,()=>b)
 }
 function block(a,b,body){
  const start=html.indexOf(a),end=html.indexOf(b,start)
  if(start<0||end<start)throw Error('Dispatch template changed')
  html=html.slice(0,start)+body+'\n  '+html.slice(end)
 }
 replace("const chosen=$('soNo').value;","const chosen=so?.so.no||$('soNo').value;")
 replace("matches.forEach(x=>",`const pinned=soChoices.find(x=>x.no===chosen&&!matches.includes(x));
    if(pinned)$('soNo').appendChild(makeOption(pinned.no,'Terpilih: '+pinned.no+' · '+pinned.customer));
    matches.forEach(x=>`)
 replace("if(matches.some(x=>x.no===chosen))","if(pinned||matches.some(x=>x.no===chosen))")
 replace("addEventListener('input',()=>{forgetSO();renderSOChoices()})","addEventListener('input',renderSOChoices)")
 replace("$('confirmDispatch').disabled=blocked()||!so;","$('confirmDispatch').disabled=blocked()||!so||!fresh;")
 replace("if(!so||so.so.no!==","if(!fresh||!so||so.so.no!==")
 block('async function refreshSOChoices()', 'function shipmentLines()',`let fresh=false,loading=false,details=new Map();
  const code=x=>String(x||'').trim().toUpperCase();
  function prepare(orders,availability){
    const stock=new Map(availability.map(x=>[code(x.itemCode),x]));
    const choices=[],index=new Map();
    for(const o of orders){
      if(code(o.status)!=='CONFIRMED')continue;
      const open=o.items.filter(l=>l.remaining>0);
      if(!open.length)continue;
      const own=new Map();
      for(const l of open){
        const k=code(l.itemCode);own.set(k,(own.get(k)||0)+l.remaining);
      }
      const items=open.map(l=>{
        const k=code(l.itemCode),a=stock.get(k);
        if(!a||!l.id||!Number.isInteger(l.remaining)||!Number.isFinite(a.onHand)||!Number.isFinite(a.reserved))return null;
        return {soLineId:l.id,itemCode:l.itemCode,itemName:l.itemName,notes:l.notes,unit:l.unit,ordered:l.qty,
          shipped:l.shipped,remaining:l.remaining,onHand:a.onHand,
          dispatchable:Math.max(0,Math.min(l.remaining,a.onHand-(a.reserved-own.get(k))))};
      });
      choices.push({no:o.no,customer:o.customer,remainingLines:open.length});
      index.set(o.no,{so:{no:o.no,customer:o.customer,status:'CONFIRMED',id:o.id},items});
    }
    return {choices,index};
  }
  async function refreshSOChoices(){
    if(loading||pending||correctionPending)return;
    const previous=so,chosen=$('soNo').value;
    const editId=$('correctionDispatch').value;
    const priorEdit=ownerData?.dispatches.find(x=>x.id===editId);
    const editFields=['paper','sentDate','correctionQty','editNotes','editProof','correctionReason'];
    const editValues=editFields.map(k=>$(k).value);
    const drafts=new Map(shipmentLines().map(x=>[x.item.soLineId,x]));
    loading=true;fresh=false;renderLock();
    $('soListState').textContent='Memuat pesanan dan stok…';
    try{
      const [sales,stock]=await Promise.all([rpc({action:'soSnapshot'}),rpc({action:'dispatchSnapshot'})]);
      for(const r of [sales,stock])if(!r?.ok)throw Error(r?.message||'Data belum tersedia');
      const next=prepare(sales.orders,stock.availability);
      soChoices=next.choices;details=next.index;choicesLoaded=true;
      paintOwner(stock);
      if(priorEdit&&stock.dispatches.some(d=>d.id===editId&&d.revision===priorEdit.revision)){
        $('correctionDispatch').value=editId;
        editFields.forEach((k,i)=>$(k).value=editValues[i]);
      }
      fresh=true;renderSOChoices();
      if(chosen&&details.has(chosen)){
        $('soNo').value=chosen;
        findSO();
        if(!previous||!so||previous.so.id!==so.so.id||JSON.stringify(previous.items)!==JSON.stringify(so.items))$('override').checked=false;
        if(so&&previous?.so.id===so.so.id){
          const kept=new Set();
          for(const el of document.querySelectorAll('[data-dispatch-line]')){
            const id=el.dataset.dispatchLine,prior=drafts.get(id),line=so.items.find(x=>x.soLineId===id);
            if(prior&&line&&line.itemCode===prior.item.itemCode&&line.unit===prior.item.unit&&line.notes===prior.item.notes&&Number(prior.raw)<=line.remaining){
              el.value=prior.raw;kept.add(id);
            }
          }
          updateShipmentSummary();
          if([...drafts].some(([id,x])=>x.raw&&!kept.has(id)))$('soListState').textContent='Sisa atau rincian barang berubah. Periksa kembali jumlah keluar.';
        }
      }else if(chosen){
        forgetSO();$('soNo').value='';$('override').checked=false;
        $('soListState').textContent=chosen+' sudah tidak tersedia untuk pengiriman. Pilih SO lain.';
      }
    }catch(e){
      $('soListState').textContent='Gagal memuat data terbaru. Tekan Refresh. '+(e.message||e);
    }finally{loading=false;renderLock()}
  }`)
 replace("const data=await rpc({action:'dispatchLookup',soNo:number});",`const data=details.get(number);
      if(!data||data.items.includes(null))throw Error('Periksa stok dan kode barang untuk '+number+'. Tekan Refresh.');
      data.ok=true;`)
 replace("}catch(e){forgetSO();message('status',e.message||String(e),true)}","}catch(e){forgetSO();$('itemRows').textContent=e.message||String(e);message('status',e.message||String(e),true)}")
 replace("$('soNo').addEventListener('change',findSO);","$('soNo').addEventListener('change',()=>{$('override').checked=false;findSO()});")
 replace("$('soNo').disabled=blocked()", "$('soNo').disabled=loading||blocked()")
 replace("$('refreshSO').disabled=blocked()", "$('refreshSO').disabled=loading||blocked()")
 replace("el.disabled=blocked());","el.disabled=loading||blocked());")
 replace("disabled=blocked()||!ownerData","disabled=loading||!fresh||blocked()||!ownerData")
 replace("$(key).disabled=blocked();","$(key).disabled=loading||blocked();")
 replace("if(OWNER_MODE)await refreshOwner();","")
 replace("forgetSO();await refreshSOChoices();await refreshOwner();","forgetSO();await refreshSOChoices();")
 block('async function refreshOwner()', "const rows=$('availabilityRows')",`function paintOwner(r){
    ownerData=r;`)
 replace("if(OWNER_MODE){if(!pending)refreshSOChoices();refreshOwner().catch(e=>message('correctionStatus',e.message||String(e),true))}","refreshSOChoices();")
 replace("refreshOwner().catch(e=>message('correctionStatus',e.message||String(e),true))","refreshSOChoices()")
 replace("$('soFilter').addEventListener('input',renderSOChoices);","$('soFilter').addEventListener('input',()=>{const text=$('soListState').textContent;renderSOChoices();if(!fresh)$('soListState').textContent=text});")
 replace("if(!OWNER_MODE){\n    deviceToken=true; refreshSOChoices();\n  }","")
 replace("clearForm();showPending();message('status','Pending dibatalkan.", "clearForm();showPending();refreshSOChoices();message('status','Pending dibatalkan.")
 replace("if(!r?.pending&&r?.ok===false){correctionPending=null;webPending.removeItem(CORRECTION_KEY);","if(!r?.pending&&r?.ok===false){correctionPending=null;webPending.removeItem(CORRECTION_KEY);if(!fresh)await refreshSOChoices();")
 return html
}

