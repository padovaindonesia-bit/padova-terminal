import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const html=fs.readFileSync(new URL('./PADOVA_V2_Receive_Payment_Staging.html',import.meta.url),'utf8');
const controller=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(controller,'Payment controller exists');
new vm.Script(controller);
assert.match(html,/Owner only/);
assert.match(html,/TEST ONLY/);
assert.match(html,/does not create an invoice or recognize sales revenue/);
assert.match(html,/not actual bank balances/);
assert.match(html,/does not send money back/);

class El {
  constructor(id=''){
    this.id=id;this.value='';this.textContent='';this.innerHTML='';this.className='';this.dataset={};this.style={};this.disabled=false;this.checked=false;this.children=[];this.listeners={};
    this.classList={add(){},remove(){},toggle(){}};
  }
  addEventListener(type,fn){this.listeners[type]=fn}
  replaceChildren(...es){this.children=[...es]}
  appendChild(el){this.children.push(el);return el}
  append(...es){this.children.push(...es)}
  remove(){}
  click(){this.onclick?.()}
  querySelectorAll(selector){if(selector==='button')return descendants(this).filter(x=>x.tag==='button');return []}
}
function descendants(el){return el.children.flatMap(c=>[c,...descendants(c)])}
const ids=[...Array.from(html.matchAll(/id="([^"]+)"/g),m=>m[1]),'unallocatedLabel','remainingTotal','receivedTotal','heading','editHint','customer','amount','paymentDate','account','method','paymentType','reference','allocations','override','overrideWrap','overrideReason','notes','correctionReasonWrap','correctionReason','receivedTotal','allocatedTotal','remainingTotal','save','new','statusMessage','pending','retry','discard','search','refresh','history','voidBox','voidTitle','voidReason','confirmVoid','cancelVoid','accounts','addAllocation'];
const elements=Object.fromEntries(ids.map(id=>[id,new El(id)]));
const all=()=>Object.values(elements).concat(...Object.values(elements).map(descendants));
const document={
  getElementById:id=>elements[id],
  createElement:tag=>Object.assign(new El(),{tag}),
  querySelectorAll:selector=>selector==='input,select,textarea'?all().filter(x=>['input','select','textarea'].includes(x.tag)||ids.filter(x=>['customer','amount','paymentDate','account','method','paymentType','reference','override','overrideReason','notes','correctionReason','search','voidReason'].includes(x)).includes(x.id)):selector==='button'?all().filter(x=>x.tag==='button'||ids.filter(id=>['save','new','retry','discard','refresh','confirmVoid','cancelVoid','addAllocation'].includes(id)).includes(x.id)):selector==='#history .pay'?elements.history.children:[]
};
const storage=new Map(),requests=[];
const sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
const accounts=[{id:'DEMO-CASH',name:'Kas DEMO',type:'CASH',recordedNet:0},{id:'DEMO-BANK-A',name:'Bank DEMO',type:'BANK',recordedNet:0}];
const orders=[{id:'SO-1',no:'SO-V2-005',customer:'PELANGGAN DEMO',status:'CONFIRMED',grandTotal:200000,paid:0,due:200000},{id:'SO-2',no:'SO-V2-006',customer:'PELANGGAN DEMO',status:'CONFIRMED',grandTotal:300000,paid:0,due:300000}];
let payments=[],lost=false,downloaded='';
const snapshot=()=>({ok:true,accounts,orders,payments});
const server={withSuccessHandler(success){return {...this,success}},withFailureHandler(failure){return {...this,failure}},v2OwnerApi(payload){
  requests.push(payload);
  queueMicrotask(()=>{
    if(payload.action==='paymentSnapshot')return this.success(snapshot());
    if(payload.action==='receivePayment'){
      if(lost){lost=false;return this.failure(Error('Network reply lost'))}
      if(!payments.some(p=>p.id==='PAY-'+payload.requestId)){
        payments=[{id:'PAY-'+payload.requestId,receiptNo:'PB-V2-0001',date:payload.paymentDate,customer:payload.customer,amount:payload.amount,accountId:payload.accountId,method:payload.method,reference:payload.reference,type:payload.paymentType,notes:payload.notes,status:'ACTIVE',revision:1,allocations:payload.allocations,allocated:payload.allocations.reduce((n,a)=>n+a.amount,0),unallocated:payload.amount-payload.allocations.reduce((n,a)=>n+a.amount,0)},...payments];
        accounts[1].recordedNet+=payload.amount;
      }
      return this.success({...snapshot(),receiptNo:'PB-V2-0001'});
    }
    if(payload.action==='reallocatePayment'){
      const p=payments.find(x=>x.id===payload.paymentId);p.revision++;p.allocations=payload.allocations;p.allocated=payload.allocations.reduce((n,a)=>n+a.amount,0);p.unallocated=p.amount-p.allocated;
      return this.success(snapshot());
    }
    if(payload.action==='paymentAcknowledgementPdf')return this.success({ok:true,fileName:'PADOVA-PB-V2-0001.pdf',base64:'JVBERi0x'});
    if(payload.action==='voidPayment'){
      payments.find(p=>p.id===payload.paymentId).status='VOID';accounts[1].recordedNet=0;return this.success(snapshot());
    }
    this.failure(Error('Unknown action'));
  });
}};
const fakeURL={createObjectURL:()=> 'blob:test-pdf',revokeObjectURL:()=>{}};
const oldCreate=document.createElement;document.createElement=tag=>{const el=oldCreate(tag);if(tag==='a')el.click=()=>{downloaded=el.download};return el};
const context={document,sessionStorage,window:{scrollTo(){}},google:{script:{run:server}},crypto,confirm:()=>true,Number,String,Date,Math,JSON,Promise,Error,Set,Map,console,atob:s=>Buffer.from(s,'base64').toString('latin1'),Uint8Array,Blob,URL:fakeURL,setTimeout(){}};
document.body=new El('body');
vm.runInNewContext(controller,context);
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
await settle();
assert.equal(elements.customer.value,'');
assert.equal(elements.account.children.length,3,'Account options loaded');
elements.customer.value='PELANGGAN DEMO';elements.amount.value='150000';elements.account.value='DEMO-BANK-A';elements.method.value='BANK TRANSFER';elements.paymentType.value='DP';
elements.addAllocation.click();
elements.allocations.listeners.change({target:{dataset:{field:'soNo',index:'0'},value:'SO-V2-005'}});
assert.equal(elements.allocatedTotal.textContent,'Rp150.000','Choosing SO suggests allocation up to amount due');
elements.addAllocation.click();
elements.allocations.listeners.input({target:{dataset:{field:'amount',index:'0'},value:'100000'}});
elements.allocations.listeners.change({target:{dataset:{field:'soNo',index:'1'},value:'SO-V2-006'}});
assert.equal(elements.allocatedTotal.textContent,'Rp150.000');
lost=true;elements.save.click();await settle();
assert.match(elements.statusMessage.textContent,/Network reply lost/);
const req=requests.findLast(x=>x.action==='receivePayment');
assert.equal(storage.size,1,'Keep the same ID after an uncertain save');
assert.equal(req.allocations.length,2,'One payment allocates across two SOs');
elements.retry.click();await settle();
assert.equal(requests.findLast(x=>x.action==='receivePayment').requestId,req.requestId);
assert.equal(accounts[1].recordedNet,150000,'Cash posts once despite retry');
assert.equal(storage.size,0);
assert.equal(elements.customer.value,'','Input resets following successful save');
assert.equal(elements.history.children.length,1);
let historyButtons=elements.history.children[0].children[1].children;
assert.ok(historyButtons.every(b=>!b.disabled),'Active payment actions are enabled');
historyButtons[0].click();await settle();
assert.equal(downloaded,'PADOVA-PB-V2-0001.pdf');
historyButtons[1].click();await settle();
assert.equal(elements.customer.value,'PELANGGAN DEMO');
assert.equal(elements.amount.disabled,true,'Actual amount is locked during reallocation');
elements.allocations.listeners.input({target:{dataset:{field:'amount',index:'1'},value:'30000'}});
elements.correctionReason.value='Reassign DP';elements.save.click();await settle();
assert.equal(accounts[1].recordedNet,150000,'Reallocating never creates another cash entry');
assert.equal(elements.customer.value,'','Allocation correction resets form');
historyButtons=elements.history.children[0].children[1].children;
historyButtons[2].click();elements.voidReason.value='Original receipt was a test error';elements.confirmVoid.click();await settle();
assert.equal(accounts[1].recordedNet,0,'Bookkeeping void offsets cash');
assert.equal(payments[0].status,'VOID');
assert.equal(elements.history.children[0].children[1].children[0].disabled,true,'Voided payment cannot produce PDF');
console.log('PASS: payment owner UI, two-SO allocations, same-ID retry, PDF, reallocation, void, and input reset');

