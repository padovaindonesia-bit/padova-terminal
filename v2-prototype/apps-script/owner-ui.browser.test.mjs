import {fixture} from './browser-fixture.mjs';
import assert from 'node:assert/strict';
await fixture('Owner',async p=>{
 const k=n=>'[data-k='+n+']';
 await p.fill('#supplier','TEST');await p.fill('#invoice','INV');
 await p.selectOption(k('itemCode'),'D');
 for(const [name,v] of [['supplierUnit','kg'],['stockUnit','ball']]){
 assert.equal(await p.inputValue(k(name)),v);
 await p.selectOption(k(name),'roll');await p.selectOption(k(name),v);
 }
 await p.fill(k('supplierQty'),'150');assert.equal(await p.inputValue(k('stockQty')),'');
 await p.fill(k('stockQty'),'10');await p.fill(k('unitCost'),'1000');
 assert.match(await p.innerText('#summary'),/150.000.*Partially Matched/);
 await p.click('#add');assert.equal(await p.locator('fieldset').count(),2);await p.locator('[data-remove]').last().click();
 await p.click('#save');assert.match(await p.innerText('#msg'),/Reply lost/);
 await p.click('#retry');assert.deepEqual(await p.evaluate(()=>calls.filter(c=>c.requestId).map(c=>c.requestId)),await p.evaluate(()=>Array(2).fill(calls[1].requestId)));
 assert.equal(await p.evaluate(()=>Object.keys(done).length),1);
 for(const sel of ['#invoice','#supplier',k('stockQty')])assert.equal(await p.inputValue(sel),'');
 assert.equal(await p.evaluate(()=>sessionStorage.length),0);
 await p.click('[data-id=P]');assert.match(await p.innerText('#summary'),/90.000/);
 await p.fill('#invoice','NEW');await p.click('#save');
 assert.deepEqual(await p.evaluate(()=>[calls.at(-1).purchaseId,calls.at(-1).invoice,calls.at(-1).lines[0].manualOverride,db.snapshot.items[0].stock]),['P','NEW',false,23]);
});
