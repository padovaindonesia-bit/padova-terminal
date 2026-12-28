// Server-side owner views. No permissions, prices or financial data are supplied by the staff RPC.
function v3Due_(date,terms,manual){
  if(manual)return v2Date_(manual);
  const m=/^(?:net\s*)?(\d{1,3})\s*(?:days?|hari)?$/i.exec(String(terms||'').trim());
  if(!m)return '';
  const d=new Date(v2Date_(date)+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()+Number(m[1]));
  return d.toISOString().slice(0,10);
}
function v3Books_(){
  return Object.fromEntries(Object.entries(V2_SPLIT_BOOK_IDS).map(([k,id])=>{
    const book=SpreadsheetApp.openById(id);
    if(book.getId()!==id||book.getName().includes('FIELD TEST')!==V3_FIELD)throw Error('Environment mismatch '+k);
    return [k,book];
  }));
}
function v3Summary_(ss,events,today){
  const month=today.slice(0,7),tasks=[],pending=[],ar=[],ap=[],expense=[],units=new Map(),paid=new Map();
  const task=(label,detail,route,tone='gold')=>tasks.push({label,detail,route,tone});
  const active=new Map(v2PayRows_(ss).filter(p=>p[11]==='ACTIVE').map(p=>[p[0],+p[12]]));
  for(const r of v2PayAllocationRows_(ss))if(active.get(r[1])===+r[5])paid.set(r[2],(paid.get(r[2])||0)+Number(r[4]));
  for(const r of v2InvoiceRows_(ss)){
    if(r[7]!=='ISSUED'||!r[0])continue;
    const so=JSON.parse(r[9]),due=so.grandTotal-(paid.get(r[2])||0);
    if(due>0){ar.push([r[1],r[3],so.customer,due]);task(r[1]+' · '+so.customer,'Customer balance outstanding','payments')}
  }
  const catalog=v2Rows_(v2Sheet_(ss,'Item Master'),9).filter(r=>r[0]);
  const physical=new Map(catalog.map(r=>[r[0],Number(r[4])||0]));
  for(const r of v2Rows_(v2Sheet_(ss,'Stock Movements'),12))if(r[10]==='POSTED')
    physical.set(r[3],(physical.get(r[3])||0)+(r[5]==='IN'?1:-1)*Number(r[6]));
  const orders=v2SOSnapshot_(ss,v2AllDispatchStats_(ss),catalog).orders.filter(o=>o.status==='CONFIRMED');
  const held=new Map(),requests=[];
  for(const o of orders){
    const byCode=new Map(),qty=new Map();
    for(const l of o.items)if(l.remaining>0){
      for(const [map,key] of [[held,l.itemCode],[byCode,l.itemCode],[qty,l.unit],[units,l.unit]])map.set(key,(map.get(key)||0)+l.remaining);
    }
    if(byCode.size)requests.push({o,byCode,qty});
  }
  const quantities=m=>Array.from(m,([u,n])=>n+' '+u).join(' · ');
  for(const {o,byCode,qty} of requests){
    const blocked=[...byCode.keys()].filter(code=>held.get(code)>(physical.get(code)||0));
    const status=(o.items.some(l=>l.shipped)?'Partial · ':'')+(blocked.length?'Production needed · '+blocked.join(', '):'Ready for dispatch');
    pending.push([o.no,o.customer,quantities(qty),status]);
    task(o.no+' · '+o.customer,status,blocked.length?'stock':'dispatch-owner',blocked.length?'red':'green');
  }
  for(const b of v2SupplierBills_(ss)){
    if(!b.complete){task(b.invoice,'Check supplier invoice amount','owner');continue}
    if(b.outstanding<=0)continue;
    ap.push([b.invoice,b.supplier,b.dueDate||'No due date',b.outstanding]);
    if(b.dueDate&&Number.isFinite(Date.parse(b.dueDate))&&Date.parse(b.dueDate)-Date.parse(today)<=7*86400000)
      task(b.invoice+' · '+b.supplier,(b.dueDate<today?'Overdue · ':'Due · ')+b.dueDate,'supplier-payments',b.dueDate<today?'red':'gold');
  }
  let incoming=0,outgoing=0,adjustments=0;
  const accounts=p2Accounts_(ss),entries=new Map(v2FinanceExpenseRows_(ss).map(r=>[r[0],r]));
  const names=new Map(v2FinanceCategories_(ss).map(c=>[c.code,c.name]));
  for(const r of p2Ledger_(ss)){
    const a=accounts.get(r[3]),date=p2Date_(r[2]),value=(r[4]==='IN'?1:-1)*r[5],voided=r[6].includes('_VOID');
    if(!a)throw Error('Unregistered cash account');
    if(a.start&&date>=a.start&&date<=today)a.net+=value;
    if(!date.startsWith(month)||r[6].startsWith('TRANSFER_'))continue;
    if(voided||r[6]==='ACCOUNT_ADJUSTMENT')adjustments+=value;
    else if(value>0)incoming+=value;else outgoing-=value;
    const e=entries.get(r[7]);
    if(e)for(const l of v2FinanceSavedPlan_(e))if(['OPERATING_EXPENSE','NON_OPERATING_EXPENSE'].includes(l.type))
      expense.push([e[1],names.get(l.category)||l.category,e[5],l.amount*(voided?-1:1)]);
  }
  const history=events.map(r=>JSON.parse(r[2])),latest=new Map();
  for(const e of history)if(e.action==='reconcile')latest.set(e.account,e);
  for(const e of latest.values())if(e.delta&&!e.cash)task(e.name,'Unresolved account difference · '+e.ref,'reconcile','red');
  for(const x of p2Team_(history).values())if(x.ask)task(x.staff,'Kasbon request awaiting decision','kasbon');
  return {today,month,pending,qty:quantities(units),ar,ap,expense,tasks,incoming,outgoing,adjustments,
    accounts:Array.from(accounts.values(),a=>[a.name,a.start&&a.start<=today?a.opening+a.net:null])};
}
function v3Dashboard(force){
  v2AuthorizeOwner_();
  const p=v2Props_(),today=v2Date_(),key='home-'+today+'-'+p.getProperty('V3_REV'),cache=CacheService.getScriptCache();
  if(v2Pending_())return {recovery:true};
  const hit=!force&&cache.get(key);
  if(hit)return JSON.parse(hit);
  const books=v3Books_(),data=v3Summary_(p2Read_(books),v2Rows_(books.finance.getSheetByName('Management Events'),3),today);
  if(v2Pending_()||key!=='home-'+today+'-'+p.getProperty('V3_REV'))return {recovery:true};
  data.stamp=Utilities.formatDate(new Date(),'Asia/Jakarta','HH:mm:ss');data.at=Date.now();
  const json=JSON.stringify(data);
  if(json.length<23000)cache.put(key,json,45);
  return data;
}
function v3View(name){
  v2AuthorizeOwner_();
  if(v2Pending_())throw Error('Resume the interrupted save in Owner Diagnostics first.');
  const books=v3Books_(),ss=p2Read_(books);
  const data=v2Rows_(v2Sheet_(ss,'Item Master'),9).filter(r=>r[0]);
  if(name==='catalog')return {cols:['Code','Item','Type','Production unit','Opening','Active','Purchasing unit','Status'],rows:data.map(r=>[...r.slice(0,4),r[4]===''?'Unverified':r[4],r[5],r[7],r[8]])};
  const events=v2Rows_(books.finance.getSheetByName('Management Events'),3);
  const reports=p2Reports_(ss,events,v2Rows_(books.inventory.getSheetByName('Stock Minimums'),2).filter(r=>r[0]&&Number.isFinite(r[1])));
  const view=reports.find(r=>r.title===name);if(!view)throw Error('Unknown view');
  return JSON.parse(JSON.stringify(view));
}
function v3Opening_(ss,b,logs){
  const stock=b.kind==='stockOpening',id=stock?v2Ref_(b.item):b.accountId;
  const target=stock?'Item Master':'Payment Accounts',sheet=v2Sheet_(ss,target);
  const r=v2Rows_(sheet,9).find(r=>r[0]===id);
  if(!r||!b.confirm||!String(b.amount??'').trim()||!String(b.date||'')||!String(b.reference||'').trim())throw Error('Select a record, date, amount and count reference.');
  const date=v2Date_(b.date),amount=Number(b.amount),ref=v2SafeText_(b.reference,90);
  if(!Number.isFinite(amount)||amount<0||(!stock&&!Number.isSafeInteger(amount))||date>v2Date_()||date.slice(0,7)<=v2Closed_())throw Error('Check opening date and non-negative quantity or whole Rp.');
  if(r[4]!==''||(!stock&&(r[5]!==''||r[6]==='VERIFIED'))||logs.some(e=>e.action===b.kind&&e.target===id))throw Error('Opening already recorded.');
  const movement=v2Rows_(v2Sheet_(ss,stock?'Stock Movements':'Cash Book'),12);
  if(movement.some(m=>m[3]===id&&p2Date_(m[2])<date))throw Error('Opening must precede recorded activity.');
  return {id:'MGT-'+v2ValidRequest_(b.requestId),action:b.kind,date,amount,target:id,ref,name:stock?r[1]+' · '+r[3]:p2Name_(id,r[1]),decision:'Opening before movements',reason:'Owner verified opening',actor:V2_OWNER_EMAIL,stamp:Utilities.formatDate(new Date(),'Asia/Jakarta','yyyy-MM-dd HH:mm:ss')};
}
function v3ApplyOpening_(ss,e){
  const stock=e.action==='stockOpening',sheet=v2Sheet_(ss,stock?'Item Master':'Payment Accounts'),a=v2Rows_(sheet,9),index=a.findIndex(r=>r[0]===e.target);
  if(index<0)throw Error('Opening target missing');
  const r=a[index],values=stock?[e.amount]:[e.date,e.amount,'VERIFIED'];
  if(r[4]!==''){
    if(stock?r[4]!==e.amount:p2Date_(r[4])!==e.date||r[5]!==e.amount||r[6]!=='VERIFIED')throw Error('Opening conflict');
    return;
  }
  sheet.getRange(index+2,5,1,values.length).setValues([values]);
}
