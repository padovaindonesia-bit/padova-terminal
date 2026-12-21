import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const html=fs.readFileSync(new URL('./PADOVA_V2_Sales_Orders_Staging.html',import.meta.url),'utf8');
const controller=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(controller);new vm.Script(controller);
assert.match(html,/Owner only/);
assert.match(html,/adjustment/i);
assert.match(html,/TEST ONLY/);
assert.match(html,/does <b>not<\/b> change physical stock/);
class El{
 constructor(id=''){this.id=id;this.value='';this.textContent='';this.innerHTML='';this.className='';this.dataset={};this.style={};this.disabled=false;this.children=[];this.listeners={};this.classList={toggle(){},remove(){},add(){}};}
 addEventListener(type,fn){this.listeners[type]=fn}
 replaceChildren(...c){this.children=[...c]}
 appendChild(e){this.children.push(e);return e}
 append(...es){this.children.push(...es)}
 hasAttribute(){return false}
 click(){this.onclick?.()}
}
const ids=[...Array.from(html.matchAll(/id="([^"]+)"/g),m=>m[1]),'heading','soNo','status','customer','orderDate','lines','shipping','other','paymentTerms','notes','subtotal','charges','total','save','new','search','refresh','history','statusMessage','pending','retry','discard','addLine'];
const elements=Object.fromEntries(ids.map(id=>[id,new El(id)]));
const requests=[];let responseLost=false;
let serverOrders=[{id:'SO-TEST-001',no:'SO-V2-001',status:'CONFIRMED',customer:'DEMO',date:'2026-11-25',notes:'',shipping:0,other:0,paymentTerms:'',revision:1,items:[{itemCode:'TEST-PILLOW',qty:7,price:10000,adjustment:0,notes:'',shipped:4}],grandTotal:70000}];
const items=[{code:'TEST-PILLOW',name:'Bantal Classic — DEMO',unit:'pcs'}];
const snapshot=()=>({ok:true,items,orders:serverOrders,suggestedNo:'SO-V2-004'});
const server={withSuccessHandler(success){return {...this,success}},withFailureHandler(failure){return {...this,failure}},v2OwnerApi(payload){
 requests.push(payload);
 queueMicrotask(()=>{
  if(payload.action==='paymentAccountChoices')return this.success({ok:true,accounts:[]});if(payload.action==='checkPendingSO')return this.success({ok:true,safe:true});if(payload.action==='soSnapshot')return this.success(snapshot());
  if(payload.action==='saveSO'){
   if(responseLost){responseLost=false;return this.failure(Error('Reply lost'))}
   const replacement={id:payload.soId||'SO-NEW',no:payload.soNo,status:payload.status.toUpperCase(),customer:payload.customer,date:payload.orderDate,notes:payload.notes,shipping:Number(payload.shipping),other:Number(payload.other),paymentTerms:payload.paymentTerms,revision:(payload.expectedRevision||0)+1,items:payload.items.map(i=>({...i,shipped:0})),grandTotal:215000};
   serverOrders=serverOrders.filter(o=>o.id!==replacement.id);serverOrders.unshift(replacement);return this.success(snapshot());
  }
  this.success({ok:false,message:'Unsupported'});
 });
}};
const storage=new Map();
const document={getElementById:id=>elements[id],createElement:()=>new El(),querySelectorAll:selector=>selector==='#history button'?elements.history.children.flatMap(row=>row.children.filter(el=>el.textContent==='EDIT')):[]};
const sessionStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
vm.runInNewContext(controller,{document,sessionStorage,window:{scrollTo(){}},google:{script:{run:server}},crypto,confirm:()=>true,Number,String,Date,Math,JSON,Promise,Error,Set,console});
const settle=async()=>{for(let i=0;i<15;i++)await Promise.resolve()};
await settle();
assert.equal(elements.soNo.value,'SO-V2-004');
assert.equal(elements.status.value,'Pending');
assert.equal(elements.lines.children.length,1);
assert.equal(elements.history.children[0].children[1].disabled,false,'History Edit buttons must activate after initial load');
elements.customer.value='DEMO CUSTOMER D';elements.shipping.value='20000';elements.status.value='Pending';elements.paymentTerms.value='DP';
for(const [field,value] of Object.entries({itemCode:'TEST-PILLOW',qty:'2',price:'100000',adjustmentType:'discount',adjustmentAmount:'5000',adjustmentReason:'Fixture discount'}))elements.lines.listeners.input({target:{dataset:{index:'0',field},value}});
assert.equal(elements.total.textContent,'Rp215.000');
responseLost=true;elements.save.click();await settle();
assert.match(elements.statusMessage.textContent,/Reply lost/);
assert.equal(storage.size,1);
const firstRequest=requests.findLast(x=>x.action==='saveSO').requestId;
elements.retry.click();await settle();
assert.equal(requests.findLast(x=>x.action==='saveSO').requestId,firstRequest);
assert.equal(storage.size,0);
assert.equal(elements.customer.value,'');
assert.equal(serverOrders[0].no,'SO-V2-004');
assert.equal(requests.find(x=>x.action==='saveSO').items[0].adjustment,-5000);
const seeded=elements.history.children.find(e=>e.children?.[0]?.innerHTML?.includes('SO-V2-001'));
assert.ok(seeded);seeded.children[1].click();
assert.equal(elements.soNo.disabled,true,'Operational SO number is fixed during edit');
assert.equal(elements.customer.value,'DEMO');
assert.equal(elements.lines.children.length,1);
assert.match(elements.lines.children[0].innerHTML,/already dispatched/);
console.log('PASS: owner SO mobile-form controller, totals, pending retries, reset, edit lock, and private pricing');

