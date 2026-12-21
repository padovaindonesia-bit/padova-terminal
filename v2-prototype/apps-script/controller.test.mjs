// Offline VM counterpart to the Playwright suites. No live browser or Sheets.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const read=n=>fs.readFileSync(new URL('./'+n,import.meta.url),'utf8');
const mock=read('browser-fixture.mjs').split('await p.addInitScript(()=>{')[1].split(' });\n await p.goto')[0];
const tick=()=>new Promise(r=>setImmediate(r));
class Element {
 constructor(){Object.assign(this,{value:'',dataset:{},children:[],elements:[],style:{},textContent:''})}
 addEventListener(k,f){this['on'+k]=f}
 replaceChildren(...c){this.children=c;this.value=''}
 appendChild(c){this.children.push(c)}
 set innerHTML(s){this.html=s;this.children=Array.from(s.matchAll(/<fieldset/g),()=>new Element())}
 querySelector(){return this.out??=new Element()}
 focus(){}select(){}scrollIntoView(){}
}
const map=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}};
async function open(name,owner=true,localStorage=map()){
 const html=read('PADOVA_V2_'+name+'_Staging.html');
 const e=Object.fromEntries([...html.matchAll(/id="([\w-]+)"/g)].map(m=>[m[1],new Element()]));
 if(e.ownerMode)e.ownerMode.value=String(owner);
 const walk=n=>[n,...n.children.flatMap(walk)];
 const document={getElementById:k=>e[k],createElement:()=>new Element(),querySelectorAll:k=>k==='[data-dispatch-line]'?walk(e.itemRows).filter(i=>i.dataset.dispatchLine):[]};
 const ctx={crypto:crypto.webcrypto,TextEncoder,structuredClone,confirm:()=>true,document,sessionStorage:map(),localStorage,console};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(mock,ctx);
 vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
 await tick();return {e,ctx,document};
}
{
 const {e,ctx}=await open('Owner');
 const input=(k,value)=>e.lines.oninput({target:{dataset:{k},value,closest:()=>({dataset:{i:0}})}});
 e.supplier.value='TEST';e.invoice.value='INV';input('itemCode','D');
 assert.match(e.lines.html,/select required data-k="supplierUnit"/);assert.match(e.lines.html,/select required data-k="stockUnit"/);
 input('supplierQty','150');input('stockQty','10');input('unitCost','1000');
 assert.match(e.summary.textContent,/150.000.*Partially Matched/);
 e.add.onclick();assert.equal(e.lines.children.length,2);
 e.lines.onclick({target:{hasAttribute:()=>true,closest:()=>({dataset:{i:1}})}});
 e.form.onsubmit({preventDefault(){}});await tick();assert.match(e.msg.textContent,/Reply lost/);
 await e.retry.onclick();assert.equal(ctx.calls[1].requestId,ctx.calls[2].requestId);
 const l=ctx.calls[1].lines[0];assert.deepEqual([l.stockUnit,l.supplierUnit],['ball','kg']);
 assert.equal(e.invoice.value,'');assert.equal(ctx.sessionStorage.m.size,0);
 e.history.onclick({target:{dataset:{id:'P'}}});assert.match(e.summary.textContent,/90.000/);
}
for(const owner of [true,false]){
 const storage=map();if(!owner){storage.setItem('padova-shadow-staff-device-v1','device');storage.setItem('authorized','device')}
 const {ctx,e,document}=await open('Dispatch',owner,storage);
 assert.equal(e.ownerPanel.hidden,!owner);
 e.soNo.value='SO-V2-030';await e.soNo.onchange();await tick();
 const qty=document.querySelectorAll('[data-dispatch-line]')[0];
 assert.ok(qty,e.status.textContent);qty.value='3';e.staffId.value='TEST';e.sjNo.value='123';e.confirmDispatch.onclick();await tick();
 assert.match(e.status.textContent,/Reply lost/);await e.retry.onclick();await tick();
 assert.equal(ctx.stock,5);assert.equal(e.sjNo.value,'');
 if(owner){
 e.correctionDispatch.value='dispatch';e.correctionDispatch.onchange();assert.equal(e.correct.disabled,false);
 e.correctionQty.value='9';e.correctionReason.value='TEST';e.correct.onclick();await tick();
 assert.match(e.correctionStatus.textContent,/Reply lost/);await e.retryCorrection.onclick();await tick();assert.equal(ctx.stock,6);
 }
 assert.equal(ctx.sessionStorage.m.size,0);
}
const store=map();
for(const active of [false,true,true,false]){
 const {e}=await open('Staff',false,store);
 for(let i=0;i<30&&!e.deviceState.textContent;i++)await new Promise(r=>setTimeout(r,2));
 assert.equal(e.lookup.disabled,!active);
 store.setItem('authorized',store.getItem('padova-shadow-staff-device-v1'));
 if(active&&e.deviceState.textContent.includes('aktif.'))store.m.set('visits',1+(store.m.get('visits')||0));
 if(store.m.get('visits')===2)store.removeItem('authorized');
}
console.log('PASS offline purchasing, owner/staff dispatch, tablet storage and revocation');
