import {open,tick,map} from './controller-fixture.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const visible=fs.readFileSync(new URL('./PADOVA_V2_Dispatch_Staging.html',import.meta.url),'utf8').replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]+>/g,'');
assert.doesNotMatch(visible,/Harga Beli|Harga Jual|Unit Cost|Invoice Amount|Payment Status|Subtotal|Margin|Sales Amount/i);
for(const owner of [true,false]){
 const storage=map();
 if(!owner){
 const denied=await open('Dispatch',false,storage);assert.equal(denied.e.soNo.disabled,true);
 assert.equal(denied.e.ownerPanel.hidden,true);
 }if(!owner){storage.setItem('padova-shadow-staff-device-v1','device');storage.setItem('authorized','device')}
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
 assert.equal(Object.keys(ctx.done).length,owner?2:1);
 assert.ok(ctx.calls.every(c=>!('price' in c)&&!('unitCost' in c)));
 for(const action of owner?['dispatchBatchConfirm','editDispatch']:['dispatchBatchConfirm']){
   const writes=ctx.calls.filter(b=>b.action===action);assert.equal(writes.length,2);assert.equal(writes[0].requestId,writes[1].requestId)
 }
 assert.equal(e.staffId.value,'');assert.equal(e.soNo.value,'');if(owner)assert.equal(e.correctionQty.value,'');
}
console.log('PASS owner and staff Dispatch, edit and same-ID retries');
