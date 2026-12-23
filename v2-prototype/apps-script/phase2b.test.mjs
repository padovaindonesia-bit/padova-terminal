/**
 * Run locally from the repository:
 *
 *   node v2-prototype/apps-script/four-workbook-pilot.test.mjs
 *
 * This uses NO Google account, no browser, no network and no real Sheets.
 * It loads the same five Apps Script modules that will be deployed to a
 * separate owner-only Apps Script test project. The fixture simulates four
 * independent workbooks with irreversible write failures injected at the
 * cross-workbook boundaries, then tests safe same-request retries.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const moduleNames = [
  'PADOVA_V2_Inventory_Staging.gs',
  'PADOVA_V2_Payments_Staging.gs',
  'PADOVA_V2_Invoices_Staging.gs',
  'PADOVA_V2_Finance_Staging.gs',
  'PADOVA_V2_Supplier_AP_Staging.gs',
  'PADOVA_V2_Pilot_Audit_Staging.gs'
];
const source = moduleNames
  .map(name => fs.readFileSync(new URL('./' + name, import.meta.url), 'utf8'))
  .join('\n;\n');
const fixture = fs.readFileSync(
  new URL('./four-workbook-pilot.fixture.js', import.meta.url), 'utf8');
// Execute each failure in a fresh in-memory company. No external RPC.
function run(test,arg){
  const body=test.toString().slice(test.toString().indexOf('{')+1,-1);
  const code=fixture.slice(0,fixture.indexOf('    const dispatchReq='))+
    fixture.slice(fixture.indexOf('    let ap='),fixture.indexOf('    const supplierPayment='))+
    'const arg='+JSON.stringify(arg)+';'+helpers.toString().split('/*body*/')[1]+body+
    fixture.slice(fixture.lastIndexOf('  `;'));
  const ctx=vm.createContext({});
  vm.runInContext(code,ctx);
  ctx.runPadovaFourWorkbookPilot(source);
}
function helpers(){/*body*/
 const rows=n=>v2Sheet_(ss,n).rows.slice(1);
 const call=b=>{const r=v2OwnerApi(b);must(r.ok,b.action+' '+r.message);return r};
 const base={action:'saveSO',requestId:'new-order',customer:'FAKE CUSTOMER',soNo:'SO-V2-030',status:'Confirmed',orderDate:'2026-12-01',items:[{itemCode:'BP1W',qty:10,price:100000}],shipping:0,other:0};
 inventory.appendRow(['BP1W','Fixture','Finished Goods','pcs',12,'YES','']);
 const fail=(tabs,n,b)=>{
   let count=0;
   for(const name of tabs){
     const sh=v2Sheet_(ss,name),get=sh.getRange;
     const wrap=(obj,k)=>{const fn=obj[k];obj[k]=function(...args){
       const result=fn.apply(this,args);
       if(++count===n)throw Error('fixture interruption '+name);
       return result;
     }};
     wrap(sh,'appendRow');
     sh.getRange=function(...args){const r=get.apply(this,args);wrap(r,'setValues');wrap(r,'setValue');return r};
   }
   const error=v2OwnerApi(b);
   must(!error.ok&&count===n,JSON.stringify([b.action,n,error.message]));
   must(v2Pending_()&&!v2OwnerApi({...b,requestId:'competing'}).ok,'pending protects overlapping save');
   must(!v2OwnerApi({...b,notes:'changed'}).ok,'changed payload rejected');
   call(b);must(!v2Pending_()&&call(b).duplicate,'completed, retry idempotent');
 };
 /*body*/}
run(()=>{
 const line=base.items[0];
 must(p2Name_('PADOVA-BANK-A')==='Owner Account'&&p2Name_('PADOVA-BANK-B')==='Manager Account','confirmed bank mapping');
 call({...base,items:[{...line,notes:'260×240'},{...line,notes:'230×240',qty:2,price:20000}]});
 call({...base,requestId:'order2',soNo:'SO-V2-031',orderDate:'2027-01-02',items:[{...line,notes:'260×240',price:120000}]});
 const before=rows('Cash Book').length;
 const expense={action:'recordExpense',expenseDate:'2026-12-01',period:'2026-12',accountId:'DEMO-CASH',description:'Fixture',amount:80000};
 call({...expense,requestId:'split',splits:[{category:'CLEAN',amount:25000},{category:'WELFARE',amount:55000}]});
 must(rows('Cash Book').length===before+1,'one cash movement');
 call({...expense,requestId:'private',amount:13500,splits:[{category:'BOSS',amount:13500}]});
 call({action:'transferAccounts',period:'2026-12',transferDate:'2026-12-01',requestId:'bank-move',amount:10000000,fromAccount:'DEMO-BANK-A',toAccount:'DEMO-CASH'});
 const a=p2Reports_(ss),data=i=>a[i].rows;
 must(a.length===20&&JSON.stringify(a)===JSON.stringify(p2Reports_(ss)),'repeatable');
 must(data(0).length===5&&data(1).length===4&&data(1).some(r=>r[3]===1040000),JSON.stringify(data(1).map(r=>r.slice(0,7))));
 must(data(1).some(r=>r[4]===70000&&r[5]===70000&&r[6]===130000),'deposit');
 must(data(3)[0][6]===100000&&data(3)[0][7]===20000,'compare identical sizes');
 must(data(4)[0][6]==='kg'&&data(4)[0][8]==='ball','units');
 must(data(7).length===3&&data(7).find(r=>r[0]==='BP1W')[8]===22,'stock');
 must(data(11).reduce((n,r)=>n+r[5],0)===0&&data(11).reduce((n,r)=>n+r[4],0)===93500,'transfer exclusion');
 must(data(12).length===2&&data(13).length===1&&data(12)[0][1]===data(12)[1][1],'allocations');
 const cached=p2Cache_(a[0]);must(cached.filter(r=>r.at(-2)==="'2027-01"&&r.at(-1).includes('260×240')).length===1,'year and search');
 must(p2Cache_({rows:[['=1+2']],dateIndex:-1})[0][0]==="'=1+2",'formula safety');
 must(p2Cache_({...a[0],rows:Array(10000).fill(data(0)[0])}).length===10000,'volume');
});
run(()=>{
 const sh=SpreadsheetApp.openById(V2_SPLIT_BOOK_IDS.finance).insertSheet('Management Events');sh.appendRow(['ID','Hash','JSON']);
 const make=(kind,amount,extra={})=>{
   const b={kind,action:'previewManagement',date:'2026-12-01',staff:'Fixture',accountId:'DEMO-CASH',amount,rate:300000,confirm:true,reason:'Test',reference:kind,requestId:'mg-'+kind,...extra};
   const x=call(b).event;
   return {...b,action:'management',expected:JSON.stringify([x.before,x.projected,x.after,x.system,x.delta,x.individual])};
 };
 must(p2Level_(3000000)==='Normal review'&&p2Level_(3000001)==='Extra review'&&p2Level_(4000000)==='Extra review'&&p2Level_(4000001)==='Override required','boundaries');
 call(make('terms',5000000));call(make('request',4100000));
 const advance=make('disburse',4100000,{reviewed:true,override:true});fail(['Cash Book'],1,advance);
 call(make('defer',0));
 must(p2Reports_(ss,sh.rows.slice(1))[18].rows[0][2]===4100000,'defer preserves principal');
 must(p2Loan_(100,500,300,0,100,false)[7]===100,'final deduction capped');
 const account=v2Sheet_(ss,'Payment Accounts').rows.find(r=>r[0]==='DEMO-CASH');
 account[4]='2026-12-01';account[5]=5000000;account[6]='VERIFIED';
 const rec=make('reconcile',800000,{adjust:true,unexplained:true});
 call(rec);must(call(rec).duplicate,'retry');
 must(rows('Cash Book').filter(r=>r[6]==='ACCOUNT_ADJUSTMENT').length===1&&p2Reports_(ss,sh.rows.slice(1))[17].rows[0][4]===-100000,'adjustment');
});
console.log('Management report and event fixtures passed');
run(()=>{
 const line=(lineId,supplierQty,stockQty,unitCost)=>({lineId,supplierQty,stockQty,unitCost});
 const mb={action:'saveInvoicePurchase',invoiceDate:'2026-12-01',supplier:'MULTI',terms:'30 days',dueDate:'2026-12-31'};
      inventory.appendRow(['HCSSP01','Dacron','Raw Material','ball',0,'YES','','kg']);
      inventory.appendRow(['PEKM03','Padding','Raw Material','roll',0,'YES','','kg']);
      v2StockIn_({itemCode:'HCSSP01',qty:4,staffId:'TEST',supplierDoc:'U1',requestId:'unit-receipt'});
      const invoice={...mb,requestId:'unit-save',invoice:'U1',lines:[
        {...line('dacron',150,10,22000),itemCode:'HCSSP01',supplierUnit:'kg',stockUnit:'ball'},
        {...line('padding',15.7,1,40000),itemCode:'PEKM03',supplierUnit:'kg',stockUnit:'roll',adjustmentMinus:1000}]};
      const us=v2OwnerApi(invoice);must(us.ok,'purchase with independent units');
 const a=p2Reports_(ss);
 must(a[4].rows.filter(r=>r[0]==='U1').length===2&&a[5].rows.filter(r=>r[0]==='U1').length===1,'one obligation');
 must(a[6].rows.some(r=>r[0]==='U1'&&r[4]===4&&r[5]===6&&r[6]==='ball'),'partial receipt');
});
