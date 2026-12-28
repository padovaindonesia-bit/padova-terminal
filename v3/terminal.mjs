import fs from 'node:fs';
import assert from 'node:assert/strict';
const src=n=>fs.readFileSync('v3/src/'+n,'utf8');
export function terminal(image,main,field){
 const label=field?'FIELD TEST':'PRE-LAUNCH',namespace=field?'ft27':'official27';
 const audit='PADOVA_V2_Pilot_Audit_Staging.gs';
 // Supplier settlement after close updates only the derived payment-status column.
 image[audit]=image[audit].replace('const status={Payments:11', 'const status={Purchasing:12,Payments:11');
 const home='PADOVA_V2_Pilot_Home_Staging.html';
 image[home]=src('Home.html').replaceAll('FIELD TEST',label);
 let code=image[main].replace('if(!e?.triggerUid||Session.', 'if(!e?.triggerUid||e.authMode!==ScriptApp.AuthMode.FULL||Session.');
 const routes=['Items & Prices','Orders & Payments','Delivery & References','Customer Prices','Items & Costs','Invoices & Payments','Receipt Matching','Stock Overview','Movement History','Reservations','Cash Register','Account Balances','Business Expenses','Personal & Household','Receipt Detail','Category Guide','Account Checks','Kasbon','Kasbon History','catalog','device','opening','modules'];
 code=code.replace('function v2ShadowTemplate_(file){',"function v2ShadowTemplate_(file,section='home'){")
 .replace('page.shadowBaseUrl=base;','page.shadowBaseUrl=base;page.section=section;')
 .replace('const ui=e?.parameter?.ui;',`const ui=e?.parameter?.ui;
  if(${JSON.stringify(routes)}.includes(ui)){
    v2AuthorizeOwner_();return v2ShadowTemplate_('PADOVA_V2_Pilot_Home_Staging',ui).setTitle('PADOVA · '+ui);
  }
  if(['transfer','personal','other','review','deduct','defer'].includes(ui)){
    v2AuthorizeOwner_();return v2ShadowTemplate_(['deduct','defer'].includes(ui)?'V3_kasbon':'PADOVA_V2_Finance_Owner_Staging',ui).setTitle('PADOVA · '+ui);
  }`)
 .replace("v2Props_().setProperty('P2_DIRTY','1');","v2Props_().setProperty('P2_DIRTY','1');v2Props_().setProperty('V3_REV',Utilities.getUuid());")
 .replace('finally{lock.releaseLock()}\n}\nfunction v2Code_', "finally{lock.releaseLock()}\n}\nfunction v2Code_")
 .replace("dueDate=body.dueDate?v2Date_(body.dueDate):''","dueDate=v3Due_(body.invoiceDate,terms,body.dueDate)")
 .replace("const event=p2Decision_(ss,body,", "const opening=['cashOpening','stockOpening'].includes(body.kind);const event=(opening?v3Opening_:p2Decision_)(ss,body,")
 .replace('const x=event;if(body.expected','const x=event;if(!opening&&body.expected')
 .replace('if(e.cash)v2PayCash_', "if(['cashOpening','stockOpening'].includes(e.action))v3ApplyOpening_(ss,e);\n  if(e.cash)v2PayCash_")
 .replace("const e=p.event,sh=p2Log_();","const e=p.event,sh=p2Log_();")
 .replace("return [...map.values()];\n}\nfunction p2Group_", "for(const c of map.values())c.alias=P2_GUIDE.find(x=>x[0]===c.code)?.[4]||'';return [...map.values()];\n}\nfunction p2Group_")
 .replace("if(!pending && !['pilotAuditSnapshot'", "if(!pending && !['pilotAuditSnapshot'")
 .replace("if(response?.ok && v2Props_()", "if(response?.ok && !/snapshot|choices|lookup|preview|check|refresh/i.test(body.action)&&v2Props_()")
 .replace("if(body.action==='soSnapshot')return Object.assign({ok:true},v2SOSnapshot_(v2Open_()));",`if(body.action==='soSnapshot'){
      const ss=v2Open_(),result=v2SOSnapshot_(ss);
      const doc=new Map(v2InvoiceRows_(ss).map(r=>[r[2],r[1]]));
      for(const o of result.orders)o.invoiceNo=doc.get(o.id)||'';
      return {ok:true,...result};
    }`)
 .replace("finally{lock.releaseLock()}\n}\nfunction v2FindItem_", "finally{try{v2Props_().setProperty('V3_REV',Utilities.getUuid())}finally{lock.releaseLock()}}\n}\nfunction v2FindItem_")
 .replace("const books={};\n    for(const k of Object.keys(V2_SPLIT_BOOK_IDS))books[k]=SpreadsheetApp.openById(V2_SPLIT_BOOK_IDS[k]);","const books=v3Books_();")
 .replaceAll(' Staging\'',' '+label+"'").replaceAll('Pilot Diagnostics','Owner Diagnostics')
 .replace('return [code,label,type,unit,+opening||0,ins,outs,physical,held,free,min,free<0?', "return [code,label,type,unit,opening===''?'Unverified':opening,ins,outs,physical,held,free,min,free<0?")
 .replace("'Shortage':!physical?'Empty'", "'Shortage':opening===''?'Opening unverified':!physical?'Empty'")

 .replace('v3-2027.1','v3-'+namespace+'.1');
 const invoice='PADOVA_V2_Invoices_Staging.gs';
 if(field)image[invoice]=image[invoice].replace('TEST ONLY — NOT A','FIELD TEST — NOT A');
 image[main]='const V3_FIELD='+field+';\n'+code+'\n'+src('Terminal.gs');
 const nav='<div class="v3nav"><strong>PADOVA</strong><span>'+label+'</span><a target="_top" href="<?= shadowBaseUrl ?>">Home</a><a target="_top" href="<?= shadowBaseUrl ?>?ui=modules">All modules</a>';
 const a=(k,t)=>'<a target="_top" href="<?= shadowBaseUrl ?>?ui='+encodeURIComponent(k)+'">'+t+'</a>';
 for(const [path,original] of Object.entries(image)){
   if(!path.endsWith('.html'))continue;
   let s=original.replaceAll('padova-v3-','padova-'+namespace+'-').replaceAll("'v3-kasbon-pending'","'"+namespace+"-kasbon-pending'").replaceAll("'v3-reconcile-pending'","'"+namespace+"-reconcile-pending'");
   if(path===home){image[path]=s;continue}
   const staff=path.includes('Staff_'),dispatch=path.includes('Dispatch_');
   const tabs=path.includes('Finance_Owner')?a('personal','Personal &amp; Household')+a('reconcile','Reconcile')+a('review','Review &amp; Reclassify')+a('Cash Register','Cash Book'):
      path.includes('Sales_Orders')?a('Customer Prices','Price history')+a('Items & Prices','Order lines'):
      path.includes('V3_kasbon')?a('Kasbon','Staff overview')+a('Kasbon History','History'):
      path.includes('V3_reconcile')?a('finance','Finance')+a('Account Checks','History')+a('opening','Opening balances'):
      path.includes('V2_Owner')?a('Receipt Matching','Receipt matching')+a('supplier-payments','Supplier payments'):'';
   const stock='<div class="v3nav"><strong>PADOVA</strong><span>'+label+'</span>'+a(staff?'dispatch':'staff',staff?'Surat Jalan':'Terminal Stok')+'</div>';
   const bar=nav+tabs+'</div>';
   s=s.replace(/<div style="padding:6px 16px;background:#fff3ce[^>]*>[^<]*<\/div>/,'')
    .replace(/<nav aria-label="PADOVA (?:V2 pilot|Terminal pilot|V3) navigation"[\s\S]*?<\/nav>/,'')
    .replace(/<a style="display:inline-block;padding:12px;color:#a82929[^>]*>[^<]*<\/a>/g,'')
    .replace('</head>','<style>'+src('theme.css')+'</style></head>')
    .replace('<body>','<body>'+(staff?stock:dispatch?'<? if(ownerMode){ ?>'+bar+'<? }else{ ?>'+stock+'<? } ?>':bar))
    .replaceAll('PRE-LAUNCH',label).replaceAll('Pilot Diagnostics','Owner Diagnostics').replaceAll('V2 pilot','V3').replaceAll('V2 attempts','PADOVA attempts')
    .replaceAll('Staging Terminal','Terminal').replaceAll('TEST ONLY — BUKAN LIVE',label).replaceAll(' Staging</title>',' '+label+'</title>')
    .replaceAll("inventory staging","inventory").replaceAll("V2 modules","modules").replaceAll("Apps Script staging","Apps Script").replaceAll('Four-workbook test','Four workbooks');
   if(path.includes('Sales_Orders'))s=s.replace("(o.no+' '+o.customer)", "[o.no,o.customer,o.notes,o.invoiceNo,...o.items.flatMap(l=>[l.itemCode,l.itemName,l.notes])].join(' ')")
     .replace("const btn=document.createElement('button');btn.textContent='EDIT'",`for(const l of o.items){const line=document.createElement('small');line.textContent=[l.itemName,l.notes,l.qty+' × '+money(l.price),money(l.lineTotal)].filter(Boolean).join(' · ');text.appendChild(line)}
     const btn=document.createElement('button');btn.textContent='EDIT'`);
   if(path.includes('V2_Owner'))s=s.replace("+' · '+p.status)", "+' · '+p.status+' · '+p.paymentStatus)").replace('<input id="terms">','<input id="terms" placeholder="Optional · Net 30 or 30 hari">');
   if(path.includes('Finance_Owner')){
     s=s.replace("const select=document.createElement('select');\n    select.dataset.i=i;",`const select=document.createElement('select');
    if(!other){
      const filter=document.createElement('input');filter.type='search';filter.placeholder='Search categories · e.g. listrik';
      filter.oninput=()=>{for(const opt of select.options){const c=state.categories.find(x=>x.code===opt.value);opt.hidden=!!c&&!(c.name+' '+c.alias).toLowerCase().includes(filter.value.trim().toLowerCase())}};
      label.appendChild(filter);
    }
    select.dataset.i=i;`)
     .replace('freshExpense();freshTransfer()',`freshExpense('<?= section ?>'==='other'?'other':'expense');freshTransfer();
      const page='<?= section ?>';
      if(page==='transfer')showTab('transfer');
      if(page==='personal'){splits=[{category:'BOSS',amount:''}];drawSplits();$('expenseHeading').hidden=false;$('expenseHeading').textContent='Personal & household · select beneficiary';}
      if(page==='review')$('cashHistory').scrollIntoView()`)
     .replace("splits=[{category:'BOSS',amount:''}]", "splits=[{category:'',amount:''}];$('optional').open=true")
     .replace('for(const c of other?state.exceptionTypes:state.categories)',"for(const c of other?state.exceptionTypes:[...state.categories].sort((a,b)=>'<?= section ?>'==='personal'?Number(b.name.startsWith('Personal'))-Number(a.name.startsWith('Personal')):0))");
   }
   if(path.startsWith('V3_')){
     const recon=path.includes('reconcile');
     s=s.replace('<form id="management"', '<p id="lookup" class="muted"></p><form id="management"')
     .replace(' reset();f.oninput=update;',` reset();f.oninput=update;
     const page='<?= section ?>';if(['defer','deduct'].includes(page)){el.kind.value=page;update()}
     function balances(){
       google.script.run.withSuccessHandler(r=>{
         const show=()=>{
           const i=el.accountId.selectedIndex-1,staff=el.staff.value.trim().toLowerCase();
           const line=r.rows.find(row=>String(row[0]).toLowerCase()===staff);
           const acct=r.rows.find(row=>row[0]===el.accountId.options[i+1].textContent);
           get('lookup').textContent=${recon?"!acct?'Choose an account to see its recorded position.':acct[8]===''?'Unverified opening · net movement Rp'+acct[7].toLocaleString('id-ID'):'Recorded closing Rp'+acct[8].toLocaleString('id-ID')":"line?'Outstanding Rp'+line[2]+' · Allowance Rp'+line[3]+' · Company Rp'+line[7]+' · Requested Rp'+line[5]+' · Next deduction Rp'+line[13]:'Enter approved terms first. Harian / Uang makan · Mingguan / Transport · Bulanan / Staff salary · Hourly overtime'"};
         };
         if(!${recon}){const list=document.getElementById('staffNames')||document.createElement('datalist');list.id='staffNames';list.replaceChildren(...r.rows.map(l=>new Option(l[0],l[0])));f.appendChild(list);el.staff.setAttribute('list','staffNames')}
         f.addEventListener('input',show);show()
       }).withFailureHandler(e=>get('lookup').textContent=e.message).v3View('${recon?'Account Balances':'Kasbon'}')
     }
     balances();`).replace('if(r.ok)reset();','if(r.ok){reset();balances()}');
   }
   image[path]=s;
 }
}
