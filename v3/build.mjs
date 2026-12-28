// From repository root run node v3/build.mjs field or specify official for an offline pre-launch build.
// V2 is a source dependency, never a data source. This build makes no Google API calls.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {terminal} from './terminal.mjs';
const target=process.argv[2];
assert(['field','official'].includes(target),'Specify field or official. No default target.');
const field=target==='field';
const official={
  "sales": "1n3nfJziGFaw8AKDCeMJVLTcRKYPKTo5L9V1XPH3SUow",
  "inventory": "121nkCcb_kapThxeBo7W6fQrQePnKLejJLDjTg3K1YvQ",
  "purchasing": "1gpGEkL81pz_KSyCoHP7vrN17ffzHLc2dagJ__byAC3Q",
  "finance": "1MFsBG7EtFxAwFTCjFoSSmkOSc41Jy3cjPlh7RVyWRQs"
};
const fieldBooks=JSON.parse(fs.readFileSync('v3/field.json','utf8'));
const ids=field?fieldBooks:official;
assert.deepEqual(Object.keys(fieldBooks).sort(),Object.keys(official).sort());
assert(Object.values(fieldBooks).every(x=>/^[A-Za-z0-9_-]{40,60}$/.test(x)));
assert.equal(new Set([...Object.values(official),...Object.values(fieldBooks)]).size,8);
const root='v2-prototype/apps-script/',out='v3/'+target+'-dist/',test='v3/'+target+'-checks/';
const read=n=>fs.readFileSync(root+n,'utf8');
const main='PADOVA_V2_Inventory_Staging.gs',health='PADOVA_V2_Pilot_Health_Staging.html';
const old=Object.fromEntries([...read(main).matchAll(/^  (sales|finance|inventory|purchasing): '([^']+)'/gm)].map(m=>[m[1],m[2]]));
assert.equal(Object.keys(old).length,4);
assert.equal(new Set([...Object.values(old),...Object.values(ids)]).size,8);
const paths=["PADOVA_V2_Inventory_Staging.gs","PADOVA_V2_Payments_Staging.gs","PADOVA_V2_Invoices_Staging.gs","PADOVA_V2_Finance_Staging.gs","PADOVA_V2_Supplier_AP_Staging.gs","PADOVA_V2_Pilot_Audit_Staging.gs","PADOVA_V2_Pilot_Home_Staging.html","PADOVA_V2_Staff_Staging.html","PADOVA_V2_Owner_Staging.html","PADOVA_V2_Sales_Orders_Staging.html","PADOVA_V2_Receive_Payment_Staging.html","PADOVA_V2_Invoice_Owner_Staging.html","PADOVA_V2_Finance_Owner_Staging.html","PADOVA_V2_Supplier_AP_Owner_Staging.html","PADOVA_V2_Pilot_Health_Staging.html","PADOVA_V2_Dispatch_Staging.html"];
const image={};
function route(s){
 for(const k in old)s=s.replaceAll(old[k],ids[k]);
 return s.replaceAll('padova-v2-','padova-v3-').replaceAll('padova-shadow-','padova-v3-').replaceAll('SHADOW_STAFF_BROWSER_V1','V3_STAFF_BROWSER_V1').replaceAll('-V2-', '-V3-');
}
const owner=read(health);
const form=owner.slice(owner.indexOf('<form id="management"'),owner.indexOf('</form></details>')+7);
const logic=owner.split('<script>')[1].split(" get('refreshBooks').onclick")[0];
const refresh=owner.split('\n').find(x=>x.includes("get('refreshBooks').onclick"));
const link=(ui,label)=>'<a style="display:inline-block;padding:12px;color:#a82929;font-weight:bold" target="_top" href="<?= shadowBaseUrl ?>?ui='+ui+'">'+label+'</a>';
for(const [ui,title] of [['kasbon','Staff & Payroll · Kasbon'],['reconcile','Finance · Reconcile Account']]){
 const options=form.replace(/<option value="(reconcile|terms|request|disburse|decline|defer|deduct|repay)">[^<]+<\/option>/g,(tag,k)=>(k==='reconcile')===(ui==='reconcile')?tag:'');
 image['V3_'+ui+'.html']=owner.split('<body>')[0].replace(/<title>.*?<\/title>/,'<title>'+title+'</title>')+
 '<body>'+link('home','← PADOVA Terminal')+'<main><section class="panel"><h1>'+title+'</h1>'+options+'</section></main><script>'+logic.replace('shadow-p2-pending','v3-'+ui+'-pending')+'})();</script></body></html>';
}
for(const path of paths){
 let s=read(path);
 if(path===main){
 s=s.slice(s.indexOf('const V2_STAGING_SPREADSHEET_ID'))
 .replace(/\/\/ One-time Shadow cutover[\s\S]*?(?=\/\/ One write-ahead)/,'')
 .replace('shadow-phase2b.2','v3-2027.1')
 .replace('function doGet(e) {',`function doGet(e) {
  const ui=e?.parameter?.ui;
  if(ui==='reconcile'||ui==='kasbon'){
    v2AuthorizeOwner_();
    return v2ShadowTemplate_('V3_'+ui).setTitle('PADOVA Official Systems');
  }`)
 .replace('function v2OwnerData_(ss){',`function v2OwnerData_(ss){
  const statusById=v3BillStatus_(ss);`)
 .replace("paymentStatus:String(r[12]||'')","paymentStatus:statusById.get(String(r[0]))||'REVIEW'")
 .replace('const result=action(ss);SpreadsheetApp.flush();return result',`const result=action(ss);
    if(['savePurchase','saveInvoicePurchase','paySupplier','voidSupplierPayment','reallocateSupplierPayment','setSupplierDue'].includes(body.action))v3SyncBills_(ss);
    SpreadsheetApp.flush();return result`)
 .replace('return v2Replay_(ss,pending);','const recovered=v2Replay_(ss,pending);v3SyncBills_(ss);return recovered;')
 .replace("props.deleteProperty('P2_DIRTY');","v3SyncBills_(v2Open_());")
 .replace('reports=p2Reports_(p2Read_', 'props.deleteProperty("P2_DIRTY");reports=p2Reports_(p2Read_')
 .replace("props.setProperty('P2_DAY',v2Date_());","props.setProperty('P2_DAY',v2Date_());props.setProperty('V3_LAST',stamp);")
 .replace("const response=v2OwnerBridge_(body);",`const response=v2OwnerBridge_(body);
    if(response?.ok && v2Props_().getProperty('P2_DIRTY') && !v2Pending_())response.reportsPending=true;`)
 .replace(/    if\(\['SALARY'.*includes\(code\)\)continue;/,'')
 .replace("kind==='Personal'?'OTHER_CASH_OUTFLOW':'OPERATING_EXPENSE'","kind==='Personal'?'OTHER_CASH_OUTFLOW':kind==='Non-operating'?'NON_OPERATING_EXPENSE':'OPERATING_EXPENSE'");
 s+=`
function v3BillStatus_(ss){
  const map=new Map();
  for(const bill of v2SupplierBills_(ss))for(const id of bill.purchaseIds)map.set(id,bill.status);
  return map;
}
function v3SyncBills_(ss){
  const map=v3BillStatus_(ss),sheet=v2Sheet_(ss,'Purchasing'),rows=v2Rows_(sheet,20);
  if(rows.some(r=>r[0]&&map.get(String(r[0]))!==r[12]))
    sheet.getRange(2,13,rows.length,1).setValues(rows.map(r=>[r[0]?map.get(String(r[0]))||'REVIEW':'']));
}
function v3ReportState(){
  v2AuthorizeOwner_();
  const p=v2Props_();
  return {stamp:p.getProperty('V3_LAST')||'',pending:!!p.getProperty('P2_DIRTY')||p.getProperty('P2_DAY')!==v2Date_()||!!v2Pending_()};
}
`;
 }
 if(path===health)s=s.replace(/<details><summary>Owner decisions[\s\S]*?<\/form><\/details>/,'').replace(/<script>[\s\S]*?<\/script>/,'<script>(()=>{const get=id=>document.getElementById(id),rpc=(b,ok,fail)=>google.script.run.withSuccessHandler(ok).withFailureHandler(fail).v2OwnerApi(b);'+refresh+'})();</script>');
 if(path.includes('Pilot_Home')){
 const tile=s.split('\n').find(x=>x.includes('class="tile"')&&x.includes('?ui=finance'));
 s=s.replace(tile,tile+'\n'+tile.replace('?ui=finance','?ui=kasbon').replace(/<strong>.*?<\/small>/,'<strong>Staff &amp; Payroll</strong><small>Kasbon, limits, deductions and deferments</small>'))
 .replace('Existing 2026 PADOVA records remain official.','Separate 2027 workspace.')
 .replace('</header>','</header><div class="wrap"><span id="v3stamp"></span> <button id="v3refresh">Refresh reports</button></div><script>(()=>{const msg=document.getElementById("v3stamp"),btn=document.getElementById("v3refresh"),fail=()=>{msg.textContent="Reports may be outdated";btn.disabled=false},load=()=>google.script.run.withFailureHandler(fail).withSuccessHandler(r=>{msg.textContent=(r.pending?"Refresh pending · ":"")+"Last refresh "+(r.stamp||"unavailable");btn.disabled=false}).v3ReportState();btn.onclick=()=>{btn.disabled=true;google.script.run.withFailureHandler(fail).withSuccessHandler(load).refreshShadowReports()};load()})();</script>');
 }
 if(path.includes('Finance_Owner'))s=s.replace('</header>','</header>'+link('reconcile','Reconcile Account')).replace('Edit categories','Review & reclassify');
 image[path]=route(s);
}
terminal(image,main,field);
fs.mkdirSync(test,{recursive:true});
fs.mkdirSync(out,{recursive:true});
for(const [path,original] of Object.entries(image)){
 let s=original.replaceAll('shadow field test','V3 pre-launch').replaceAll('shadow inventory','V3 inventory').replaceAll('PADOVA · SHADOW FIELD TEST / NOT LIVE','PADOVA Official Systems · V3 · PRE-LAUNCH')
 .replaceAll('PADOVA V2','PADOVA Terminal').replaceAll('Four-workbook pilot','PADOVA Official Systems').replaceAll('TEST ONLY · NOT LIVE','PRE-LAUNCH').replaceAll('>SHADOW<','>V3<')
 .replaceAll('Shadow Only','V3').replaceAll('Shadow owner dashboard','V3 owner dashboard');
 if(path.endsWith('.html')){
   s=s.replaceAll('.withSuccessHandler(resolve)', '.withSuccessHandler(r=>{v3AfterSave(r);resolve(r)})')
    .replaceAll('.withSuccessHandler(ok)', '.withSuccessHandler(r=>{v3AfterSave(r);ok(r)})')
    .replace('</body>',`<script>function v3AfterSave(r){
 if(!r?.reportsPending)return;
 const note=document.createElement('aside');note.setAttribute('role','status');document.body.prepend(note);
 note.textContent='Updating reports…';
 const fail=()=>note.textContent='Reports may be outdated. Use Refresh reports on Home.';
 google.script.run.withFailureHandler(fail).withSuccessHandler(x=>{if(x?.ok)note.remove();else fail()}).refreshShadowReports();
}</script></body>`);
   if(s.includes('v3AfterSave(r);'))assert(s.includes('function v3AfterSave'));
   for(const m of s.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1].replace(/<\?[\s\S]*?\?>/g,'true'),{filename:path});
 }else new vm.Script(s,{filename:path});
 assert(!Object.values(old).some(id=>s.includes(id)));
 assert(!s.includes('shadow-cutover-'));
 assert(!Object.values(field?official:fieldBooks).some(id=>s.includes(id)));
 assert(!s.includes('AKfycb'));
 fs.writeFileSync(test+path,s);
 // No fixture initializers, one-time migration or demo setup in the new app.
 if(path===main)s=s.replace(/function setupPadovaV2Staging.*?\n/,'').replace(/function v2InitializeStaging_[\s\S]*?\n\}/,'');
 if(path.endsWith('.gs'))s=s.replace(/function v2Init(?:Payment|Finance|Invoice|Supplier)Tabs_[\s\S]*?\n\}/g,'');
 fs.writeFileSync(out+path,s);
}
const generated=paths.filter(n=>n.endsWith('.gs')).map(n=>fs.readFileSync(out+n,'utf8')).join('\n;\n');
new vm.Script(generated);
assert(!generated.includes('DEMO-CASH'));
assert(image['V3_kasbon.html'].includes('value="defer"')&&!image['V3_kasbon.html'].includes('value="reconcile"'));
assert(image['V3_reconcile.html'].includes('value="reconcile"')&&!image['V3_reconcile.html'].includes('value="defer"'));
assert(!image[health].includes('id="management"'));
fs.writeFileSync(test+'four-workbook-pilot.fixture.js',route(read('four-workbook-pilot.fixture.js')));
fs.writeFileSync(test+'phase2b.test.mjs',route(read('phase2b.test.mjs'))+`
run(()=>{
 const status=()=>rows('Purchasing').find(r=>r[2]===bill.invoice)[12];
 must(!bill.dueDate&&bill.status==='UNPAID','optional date');
 call(supReq);must(status()==='PARTIAL','partial payment');
 call({...supReq,requestId:'remaining',amount:400000,allocations:[{key:bill.key,amount:400000}]});
 must(status()==='PAID','settlement');
 const n=rows('Cash Book').length;
 const e=call({action:'recordExpense',requestId:'new-tire',expenseDate:'2027-01-02',payee:'TEST',description:'Tambal Ban Motor',amount:15000,accountId:'DEMO-CASH',splits:[{category:'REPAIRS',amount:15000}],period:'2027-01'});
 const fix={action:'reclassifyExpense',expenseId:e.expenseId,requestId:'correct-tire',reason:'Vehicle',expectedRevision:1,splits:[{category:'VEHICLE',amount:15000}],period:'2027-01'};
 call(fix);call(fix);
 must(rows('Cash Book').length===n+1&&rows('Expense Events').filter(r=>r[1]===fix.requestId).length===1,'single payment and audited reclassification');
});
console.log('V3 supplier status and expense correction passed');
`);
execFileSync(process.execPath,[test+'phase2b.test.mjs'],{stdio:'inherit'});

const files=fs.readdirSync(out);
assert.deepEqual(files.sort(),Object.keys(image).sort());
const templates=Object.fromEntries(files.filter(n=>n.endsWith('.html')).map(n=>[n.slice(0,-5),fs.readFileSync(out+n,'utf8')]));
const packed=generated.replaceAll('HtmlService.createTemplateFromFile(', 'v3Template_(')+
 '\nfunction v3Template_(key){const pages='+JSON.stringify(templates,null,1)+';if(!Object.hasOwnProperty.call(pages,key))throw Error("Unknown template");return HtmlService.createTemplate(pages[key])}\n';
new vm.Script(packed);
fs.writeFileSync('v3/'+target+'-Code.gs',packed);
