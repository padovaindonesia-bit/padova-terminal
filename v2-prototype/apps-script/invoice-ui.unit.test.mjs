import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const html=fs.readFileSync(new URL('./PADOVA_V2_Invoice_Owner_Staging.html',import.meta.url),'utf8');
const controller=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(controller);new vm.Script(controller);
assert.match(html,/one final invoice for each SO/);
assert.match(html,/TEST ONLY/);
assert.match(html,/recognizing revenue remain separate events/);
assert.match(html,/VAT\/tax treatment/);
class El{
 constructor(id='',tag=''){this.id=id;this.tag=tag;this.value='';this.innerHTML='';this.textContent='';this.className='';this.disabled=false;this.checked=false;this.children=[];this.listeners={};this.classList={add(){},remove(){},toggle(){}};}
 addEventListener(type,fn){this.listeners[type]=fn}
 replaceChildren(...es){this.children=[...es]}
 appendChild(el){this.children.push(el);return el}
 append(...es){this.children.push(...es)}
 click(){this.onclick?.()}
 remove(){}
}
const ids=['soSelect','orderDetail','invoiceNo','issueDate','early','reason','save','reset','status','pending','retry','discard','queue','refresh','search','history'];
const elements=Object.fromEntries(ids.map(id=>[id,new El(id)]));
const descendants=e=>e.children.flatMap(x=>[x,...descendants(x)]);
const all=()=>Object.values(elements).flatMap(x=>[x,...descendants(x)]);
const buttons=new Set(['save','reset','retry','discard','refresh']);
const document={
 getElementById:id=>elements[id],
 createElement:tag=>new El('',tag),
 querySelectorAll:selector=>selector==='input,select,button'?all().filter(e=>['input','select','button'].includes(e.tag)||buttons.has(e.id)||['soSelect','invoiceNo','issueDate','early','reason','search'].includes(e.id)):selector==='#history .invoice button'?elements.history.children.flatMap(descendants).filter(e=>e.tag==='button'):[]
};
const storage=new Map(),requests=[];
const sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
let lost=false,downloaded='';
let orders=[
 {soId:'SO-INV-A',soNo:'SO-INV-101',customer:'DEMO CUSTOMER',status:'CONFIRMED',total:260000,full:false,remaining:2,shipped:0,ordered:2,invoiceIssued:false,invoiceNo:''},
 {soId:'SO-INV-B',soNo:'SO-INV-102',customer:'DEMO CUSTOMER',status:'CONFIRMED',total:160000,full:true,remaining:0,shipped:2,ordered:2,invoiceIssued:true,invoiceNo:'INV-V2-0001'}
],invoices=[
 {id:'INV-EXISTING',invoiceNo:'INV-V2-0001',soId:'SO-INV-B',soNo:'SO-INV-102',customer:'DEMO CUSTOMER',issueDate:'2026-11-25',grandTotal:160000,paidAtIssue:0,paidNow:50000,dueNow:110000,requiresReview:false}
];
const snapshot=()=>({ok:true,orders,invoices,suggestedInvoiceNo:'INV-V2-0002'});
const server={withSuccessHandler(success){return {...this,success}},withFailureHandler(failure){return {...this,failure}},v2OwnerApi(payload){
  requests.push(payload);
  queueMicrotask(()=>{
    if(payload.action==='invoiceSnapshot')return this.success(snapshot());
    if(payload.action==='issueInvoice'){
      if(!invoices.some(i=>i.id==='INV-'+payload.requestId)){
        invoices=[{id:'INV-'+payload.requestId,invoiceNo:payload.invoiceNo,soId:payload.soId,soNo:'SO-INV-101',customer:'DEMO CUSTOMER',issueDate:payload.issueDate,grandTotal:260000,paidAtIssue:90000,paidNow:90000,dueNow:170000,requiresReview:false},...invoices];
        orders[0].invoiceIssued=true;orders[0].invoiceNo=payload.invoiceNo;
      }
      if(lost){lost=false;return this.failure(Error('Response lost'))}
      return this.success({...snapshot(),invoiceNo:payload.invoiceNo,duplicate:requests.filter(r=>r.action==='issueInvoice').length>1});
    }
    if(payload.action==='invoicePdf')return this.success({ok:true,fileName:'PADOVA-INV-V2-0002.pdf',base64:'JVBERi0x'});
    this.failure(Error('Unsupported'));
  });
}};
const originalCreate=document.createElement;
document.createElement=tag=>{const e=originalCreate(tag);if(tag==='a')e.click=()=>{downloaded=e.download};return e};
document.body=new El('body');
const ctx={document,sessionStorage,google:{script:{run:server}},crypto,confirm:()=>true,Number,String,Date,Math,JSON,Promise,Error,Set,Map,console,atob:s=>Buffer.from(s,'base64').toString('latin1'),Uint8Array,Blob,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout(){}};
vm.runInNewContext(controller,ctx);
const settle=async()=>{for(let i=0;i<35;i++)await Promise.resolve()};
await settle();
assert.equal(elements.invoiceNo.value,'INV-V2-0002');
assert.equal(elements.queue.children.length,1,'Only uninvoiced orders appear in issuance queue');
assert.equal(elements.history.children.length,1,'Previously issued invoice listed');
elements.soSelect.value='SO-INV-A';elements.soSelect.listeners.change();
elements.save.click();await settle();
assert.match(elements.status.textContent,/final dispatch is not complete/i);
assert.equal(requests.filter(r=>r.action==='issueInvoice').length,0);
elements.early.checked=true;elements.reason.value='DEMO owner exception';
lost=true;elements.save.click();await settle();
assert.match(elements.status.textContent,/Response lost/);
assert.equal(storage.size,1,'Keep request ID after lost response');
const first=requests.findLast(r=>r.action==='issueInvoice');
assert.equal(first.earlyOverride,true);
assert.equal(first.overrideReason,'DEMO owner exception');
elements.retry.click();await settle();
assert.equal(requests.findLast(r=>r.action==='issueInvoice').requestId,first.requestId);
assert.equal(storage.size,0);
assert.equal(elements.soSelect.value,'','Form resets after issue');
assert.equal(invoices.length,2,'Same request did not issue duplicate invoice');
assert.equal(elements.queue.children.length,0);
assert.equal(elements.history.children.length,2);
elements.history.children[0].children.at(-1).click();await settle();
assert.equal(downloaded,'PADOVA-INV-V2-0002.pdf');
console.log('PASS: invoice owner UI, early-issue validation, stable retry, one-time issuance, PDF and reset');
