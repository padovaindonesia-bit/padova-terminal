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
 return html
}
