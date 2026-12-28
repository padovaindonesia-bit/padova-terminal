run(()=>{
 const data=()=>v3Summary_(ss,[],'2026-12-01');
 must(v3Due_('2026-12-28','Net 7','')==='2027-01-04','cross year terms');
 must(v3Due_('2026-12-28','30 hari','2027-01-10')==='2027-01-10','manual date');
 must(!v3Due_('2026-12-28','credit',''),'no invented date');
 const a=data();must(!a.ar.length&&a.incoming===70000,'deposit before invoice');
 must(a.ap.length===1&&a.ap[0][3]===500000&&!a.tasks.some(x=>x.route==='supplier-payments'),'no due warning');
 must(a.accounts.every(r=>r[1]===null),'unverified');
 const b={action:'dispatchConfirm',requestId:'v3-deliver',staffId:'OWNER',soNo:'SO-PILOT-01',sjNo:'SJ-101',itemCode:'TEST-PILLOW',qty:2};
 call(b);call(b);
 const c=data();must(c.ar.length===1&&c.ar[0][3]===130000&&c.incoming===70000,'issued AR less DP once');
 must(!c.pending.some(r=>r[0]===b.soNo),'ready task clears');
 call(supReq);must(data().ap[0][3]===400000,'partial AP');
 const ex={action:'recordExpense',expenseDate:'2026-12-01',period:'2026-12',accountId:'DEMO-CASH',description:'Fixture',amount:80000};
 call({...ex,requestId:'split',splits:[{category:'CLEAN',amount:25000},{category:'WELFARE',amount:55000}]});
 call({...ex,requestId:'personal',amount:10000,splits:[{category:'MANAGER',amount:10000}]});
 call({action:'transferAccounts',period:'2026-12',transferDate:'2026-12-01',requestId:'bank-move',amount:10000000,fromAccount:'DEMO-BANK-A',toAccount:'DEMO-CASH'});
 const t=data();must(t.expense.reduce((n,l)=>n+l[3],0)===80000&&t.incoming===70000&&t.outgoing===190000,'exclude principal, personal and transfers');
 must(!v3Summary_(ss,[],'2027-01-01').expense.length,'new year');
 Session.getActiveUser=()=>({getEmail:()=>''});
 for(const ui of ['home','Kasbon','catalog','finance','review','Cash Register','opening','device','pilot-health']){
   let blocked=false;try{doGet({parameter:{ui}})}catch{blocked=true}must(blocked,'owner only '+ui)
 }
 must(!v2OwnerApi({action:'soSnapshot'}).ok&&!v2StaffApi({action:'itemLookup',itemCode:'BP1W'}).ok,'deny unauthorised RPC');
});
run(()=>{
 const sh=SpreadsheetApp.openById(V2_SPLIT_BOOK_IDS.finance).insertSheet('Management Events');sh.appendRow(['ID','Hash','JSON']);
 const open={action:'management',kind:'cashOpening',accountId:'DEMO-CASH',date:'2026-12-01',confirm:true,amount:1000000,reference:'opening',requestId:'testcash'};
 const count=rows('Cash Book').length;call(open);must(call(open).duplicate&&rows('Cash Book').length===count,'no cash movement');
 must(!v2OwnerApi({...open,requestId:'second'}).ok,'protect verified opening');
 inventory.appendRow(['RAW1','Mock','Raw Material','kg','','YES']);
 const stock={...open,kind:'stockOpening',item:'RAW1',amount:1.75,requestId:'teststock'};
 const moves=rows('Stock Movements').length;call(stock);must(call(stock).duplicate&&rows('Stock Movements').length===moves&&v2FindItem_(ss,'RAW1').opening===1.75,'one opening only');
 must(sh.rows.length===3,'audit');
});
for(const n of [100,1000,5000])run(()=>{
 const headers=v2Sheet_(ss,'Sales Orders'),items=v2Sheet_(ss,'SO Lines');
 for(let i=0;i<arg;i++){
   headers.appendRow(['O'+i,'S'+i,'CONFIRMED','Customer','2026-12-01','',0,0,'',1]);
   items.appendRow(['L'+i,'O'+i,'BP1W',1,'pcs','',100,0,'ACTIVE']);
 }
 const start=Date.now(),d=v3Summary_(ss,[],'2026-12-01');
 must(d.pending.length>=arg&&d.tasks.some(t=>t.route==='stock'),'pending & shortage');
 console.log('Local dashboard '+arg+' additional orders '+(Date.now()-start)+' ms');
},n);
