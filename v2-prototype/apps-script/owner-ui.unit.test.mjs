import {open,tick,map} from './controller-fixture.mjs';
import assert from 'node:assert/strict';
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
 assert.equal(e.invoice.value,'');assert.equal(e.supplier.value,'');assert.equal(Object.keys(ctx.done).length,1);
 assert.match(e.lines.html,/data-k="stockQty"[^>]*value=""/);assert.equal(ctx.sessionStorage.m.size,0);
 e.history.onclick({target:{dataset:{id:'P'}}});assert.match(e.summary.textContent,/90.000/);
 e.invoice.value='NEW';e.invoice.oninput();e.form.onsubmit({preventDefault(){}});await tick();
 const b=ctx.calls.at(-1);
 assert.deepEqual([b.purchaseId,b.invoice,b.lines[0].manualOverride,ctx.db.snapshot.items[0].stock],['P','NEW',false,23]);
}
console.log('PASS purchasing unit selectors, costing, matching, legacy editing and retry');
