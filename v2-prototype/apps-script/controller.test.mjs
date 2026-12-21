import {open,tick,map} from './controller-fixture.mjs';
import assert from 'node:assert/strict';
const store=map();
for(const active of [false,true,true,false]){
 const {e}=await open('Staff',false,store);
 for(let i=0;i<30&&!e.deviceState.textContent;i++)await new Promise(r=>setTimeout(r,2));
 assert.equal(e.lookup.disabled,!active);
 store.setItem('authorized',store.getItem('padova-shadow-staff-device-v1'));
 if(active&&e.deviceState.textContent.includes('aktif.'))store.m.set('visits',1+(store.m.get('visits')||0));
 if(store.m.get('visits')===2)store.removeItem('authorized');
}
console.log('PASS tablet storage and revocation');
