import {fixture} from './browser-fixture.mjs';
import assert from 'node:assert/strict';
for(const owner of [true,false])await fixture('Dispatch',async p=>{
 assert.doesNotMatch(await p.innerText('body'),/Harga Beli|Harga Jual|Unit Cost|Invoice Amount|Payment Status|Subtotal|Margin|Sales Amount/i);
 assert.equal(await p.isVisible('#ownerPanel'),owner);
 if(!owner){
 assert.ok(await p.isDisabled('#soNo'));
 await p.evaluate(()=>{const k='padova-shadow-staff-device-v1';localStorage.setItem(k,'mock');localStorage.setItem('authorized','mock')});await p.reload();
 }
 await p.selectOption('#soNo','SO-V2-030');await p.fill('#dispatch-qty-0','3');
 assert.match(await p.innerText('#itemRows'),/Sisa SO: 7/);
 await p.fill('#staffId','TEST');await p.fill('#sjNo','SJ1');await p.click('#confirmDispatch');
 assert.match(await p.innerText('#status'),/Reply lost/);
 await p.click('#retry');
 for(const k of ['soNo','staffId','sjNo'])assert.equal(await p.inputValue('#'+k),'');
 assert.equal(await p.evaluate(()=>stock),5);
 if(owner){
 await p.selectOption('#correctionDispatch','dispatch');await p.fill('#correctionQty','9');await p.fill('#correctionReason','test');
 await p.click('#correct');assert.match(await p.innerText('#correctionStatus'),/Reply lost/);
 await p.click('#retryCorrection');assert.equal(await p.evaluate(()=>stock),6);
 assert.equal(await p.inputValue('#correctionQty'),'');
 }
 assert.equal(await p.evaluate(()=>sessionStorage.length),0);
 assert.equal(await p.evaluate(()=>Object.keys(done).length),owner?2:1);
 assert.ok(await p.evaluate(()=>calls.every(c=>!('unitCost' in c)&&!('price' in c))));
},owner);
