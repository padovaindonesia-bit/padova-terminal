// The server marks writes dirty. pollShadowReports coalesces dirty writes every five minutes.
export function streamline(key,page){
 if(key==='sales-orders'){
  const from=page.indexOf('const orders=state.orders.filter(o=>')
  const to=page.indexOf('.slice(0,45).forEach',from)
  if(from<0||to<0)throw Error('Sales history changed')
  page=page.slice(0,from)+`const orders=[];
      for(const o of state.orders){
        if(q){
          if(!searchIndex.has(o))searchIndex.set(o,[o.no,o.customer,o.notes,o.invoiceNo,...o.items.flatMap(l=>[l.itemCode,l.itemName,l.notes])].join(' ').toUpperCase());
          if(!searchIndex.get(o).includes(q))continue;
        }
        orders.push(o);
        if(orders.length===45)break;
      }
      orders`+page.slice(to)
  page=page.replace('function history(){','const searchIndex=new WeakMap();function history(){').replace('history();reset();','reset();')
 }
 if(page.includes('function v3AfterSave(r)')){
  page=page.replace(/function v3AfterSave\(r\)\{[\s\S]*?<\/script>/,'function v3AfterSave(){}<\/script>')
  if(page.includes('refreshShadowReports()'))throw Error('Unexpected refresh on '+key)
 }
 if(page.includes('function load(force)')&&page.includes('v3Dashboard(force)')){
  if(!page.includes("el('reload').onclick=()=>load(true);"))throw Error('Home changed')
  page=page.replace("el('reload').onclick=()=>load(true);",`el('reload').onclick=()=>load(true);
  if(!isView){
    const b=document.createElement('button'),msg=document.createElement('div');
    b.id='updateSheets';b.textContent='Refresh Sheets reports';
    msg.setAttribute('role','status');msg.className='muted';msg.style.minHeight='1.5em';
    msg.textContent='Sheets reports check for updates every 5 minutes.';
    el('reload').after(b);b.parentElement.after(msg);
    b.onclick=()=>{
      if(b.disabled)return;
      b.disabled=true;msg.textContent='Refreshing Sheets reports…';
      const done=t=>{b.disabled=false;msg.textContent=t};
      padovaBridge.withFailureHandler(()=>done('Refresh unavailable. Check the report timestamp.'))
      .withSuccessHandler(r=>done(r?.message||'Check the report timestamp.')).refreshShadowReports()
    }
  }`)
 }
 return page
}
