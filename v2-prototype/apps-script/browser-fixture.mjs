import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright');
export async function fixture(name,test,owner=true){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const html=readFileSync(new URL('./PADOVA_V2_'+name+'_Staging.html',import.meta.url),'utf8').replace('<?= ownerMode ?>',String(owner));
 try{
 const open=async state=>{
 const p=await browser.newPage({storageState:state});p.setDefaultTimeout(2800);
 p.on('pageerror',e=>console.error(e.message));p.on('dialog',d=>d.accept());
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
 await p.addInitScript(()=>{
 window.calls=[];window.done={};window.stock=8;
 const no='SO-V2-030',itemCode='BP1W',itemName='Fixture',unit='pc',customer='TEST',id='dispatch',soLineId='L1';
 const item={itemCode,itemName,unit,soLineId,remaining:7,ordered:7,shipped:0,onHand:8,reserved:7,dispatchable:7};
 const data={
 snapshot:{items:[{code:'D',name:'Dacron',unit:'ball',purchasingUnit:'kg',stock:23}],historicalItems:[],receipts:[{id:'R',supplierDoc:'INV',itemCode:'D',availableQty:5,netQty:5,unit:'ball'}],purchases:[{id:'P',invoice:'OLD',supplier:'TEST',invoiceDate:'2026-12-01',invoiceAmount:90000,revision:1,lines:[{lineId:'A',itemCode:'D',supplierQty:100,stockQty:10,supplierUnit:'kg',stockUnit:'ball',unitCost:1000,subtotal:90000,allocations:[]}]}]},
 dispatchChoices:{orders:[{no,customer,remainingLines:1}]},dispatchLookup:{so:{no,customer,status:'CONFIRMED'},items:[item]},
 dispatchSnapshot:{availability:[item],dispatches:[{id,itemCode,soNo:no,sjNo:'INV 260087',qty:10,net:10,unit,date:'2026-12-16',revision:'r'}]},
 itemLookup:{itemCode:'TEST-DACRON',itemType:'RAW_MATERIAL',itemName:'Dacron',unit:'ball',stockAfter:8}
 };
 window.db=data;
 window.google={script:{run:{
 withSuccessHandler(s){return {...this,s}},withFailureHandler(f){return {...this,f}},
 v2StaffApi(b){if(!b.deviceToken||b.deviceToken!==localStorage.getItem('authorized'))return this.s({ok:false,message:'Device not authorized'});this.v2OwnerApi(b)},
 v2OwnerApi(b){
 calls.push(structuredClone(b));
 if(b.action==='deviceStatus')return this.s({ok:true});
 if(data[b.action])return this.s({ok:true,...structuredClone(data[b.action])});
 if(!b.requestId)throw Error(b.action);
 if(!done[b.requestId]){
 done[b.requestId]=true;
 if(b.action==='dispatchBatchConfirm')stock-=b.items[0].qty;
 if(b.action==='editDispatch')stock+=10-Number(b.qty);
 if(b.action==='stockIn')stock+=b.qty;
 return this.f(Error('Reply lost'));
 }
 this.s({ok:true,duplicate:true,purchaseId:'P',items:b.items,soRemaining:4,stockAfter:stock})
 }}}};
 });
 await p.goto('https://fixture.invalid/');return p
 };
 const p=await open();try{await test(p,open)}catch(e){console.error((await p.locator('body').innerText()).slice(-470));throw e}
 }finally{await browser.close()}
}
