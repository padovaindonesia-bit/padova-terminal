// Only the Sales Order page has a two-stage order/payment request.
export function fixSO(html){
 function edit(from,to){
  if(html.split(from).length!==2)throw Error('SO template drift: '+from)
  html=html.replace(from,()=>to)
 }
 edit('</head>',`<style>.order button{flex:none;white-space:nowrap}.order>div{min-width:0}#pending .actions{display:flex;flex-flow:row wrap;gap:10px}#reconcileResult{flex:1 0 100%;overflow-wrap:anywhere}#pending .actions button{flex:1 1 180px;white-space:normal;overflow-wrap:normal;word-break:normal}</style></head>`)
 edit("pending=JSON.parse(webPending.getItem(KEY)||'null');","stored=webPending.getItem(KEY);pending=JSON.parse(stored||'null');")
 edit('let state=',`let stored=null;
    function updatePending(next){
      const value=next?JSON.stringify(next):null;
      webPending.compareAndSet(KEY,stored,value);
      stored=value;pending=next;
    }
    let state=`)
 edit('pending=payload();webPending.setItem(KEY,JSON.stringify(pending));','updatePending(payload());')
 edit("pending.phase='payment';webPending.setItem(KEY,JSON.stringify(pending));","if(pending.payment)updatePending({...pending,phase:'payment'});")
 edit("pending=null;webPending.removeItem(KEY);editId='';","updatePending(null);editId='';")
 edit("pending=null;webPending.removeItem(KEY);busyState();","try{updatePending(null)}catch(e){notify(e.message,'warn');return}busyState();")
 edit('if(!pending)return;\n      try{\n        busy=true;',`if(!pending||busy)return;
      if(webPending.getItem(KEY)!==stored){notify('Another tab updated this request. Reload to check it.','warn');return}
      try{
        busy=true;`)
 edit('<b>Never make a second manual payment entry while this is pending.</b>','<b id="dpWarning">Never make a second manual payment entry while this is pending.</b>')
 edit("$('pendingTitle').textContent=", "$('dpWarning').hidden=!pending?.payment;$('pendingTitle').textContent=")
 edit("if(!catalogReady){\n          const latest=await rpc({action:'soSnapshot'});\n          if(latest?.ok){state=latest;catalogReady=true}\n        }","if(!catalogReady){location.reload();return}")
 edit(`const i=Number(e.target.dataset.index);
      if(e.target.dataset.remove!==undefined&&lines[i]&&!lines[i].shipped){`,`const button=e.target.closest('button[data-remove]');
      if(!button||button.disabled||busy||pending)return;
      const i=Number(button.dataset.remove);
      if(lines[i]&&!lines[i].shipped){`)
 edit('placeholder="SO-V3-004"','placeholder="Assigned when orders load"')
 edit('<div id="history"></div>','<div id="listState" role="status">Loading saved orders…</div><div id="history"></div>')
 edit("let retryVerified=false;",`let retryVerified=false;
    const listState=$('listState');
    $('heading').before($('pending'));
    const summary=document.createElement('p');
    $('pendingTitle').after(summary);
    async function readPendingHistory(){
      const original=pending;
      if(!original||refreshing||busy)return;
      refreshing=true;busyState();
      listState.textContent='Loading saved orders…';
      try{
        const result=await rpc({action:'soSnapshot'});
        if(original!==pending||busy)return;
        if(!result?.ok||!Array.isArray(result.orders))throw Error(result?.message||'Unable to check saved orders.');
        state=result;history();
        listState.textContent=state.orders.length+' saved orders · Read only while a save is pending';
      }catch(e){
        if(original===pending)listState.textContent='Could not load saved orders. '+e.message;
      }finally{refreshing=false;busyState()}
    }`)
 edit("$('refresh').disabled=locked||refreshing;",`$('refresh').disabled=busy||refreshing;
      $('search').disabled=busy;
      if(pending){
        const o=pending.order;
        summary.textContent=[o.soNo,o.customer,pending.payment?'Payment in request: '+money(pending.payment.amount):'No payment in this request'].join(' · ');
        $('heading').textContent='Order entry paused';
      }else if($('heading').textContent==='Order entry paused'){
        $('heading').textContent=editId?'Edit order':'New Sales Order';
      }`)

 edit("if(pending)reconcilePending();else refresh();",`if(pending){
      $('soNo').value=pending.order.soNo||'';
      $('customer').value=pending.order.customer||'';
      for(const node of Array.from($('heading').parentElement.children)){
        if(!['heading','pending','statusMessage'].includes(node.id))node.style.display='none';
      }
      reconcilePending();readPendingHistory();
    }else refresh();`)
 edit("$('refresh').onclick=()=>{refresh();refreshAccounts()};","$('refresh').onclick=()=>{if(pending){readPendingHistory();reconcilePending();return}refresh();refreshAccounts()};")
 edit("busyState();notify('Pending save discarded. Refresh before submitting again.','warn')","location.reload()")
 edit("refreshing=true;busyState();\n      try{\n        const r=await rpc({action:'soSnapshot'});","refreshing=true;busyState();listState.textContent='Loading saved orders…';\n      try{\n        const r=await rpc({action:'soSnapshot'});")
 edit("renderLines();history();","renderLines();history();listState.textContent='';")
 edit("catch(e){notify('Could not load SO data: '","catch(e){listState.textContent='Unable to load orders. '+e.message+' Use Refresh List.';notify('Could not load SO data: '")
 edit("history();if(pending)await reconcilePending()", "if(!pending||catalogReady||state.orders.length)history();if(pending)await reconcilePending()")
 return html
}
