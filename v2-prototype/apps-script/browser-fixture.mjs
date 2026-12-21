import {rpcFixture} from './rpc-fixture.mjs';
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
 await p.addInitScript(rpcFixture);
 await p.goto('https://fixture.invalid/');return p
 };
 const p=await open();try{await test(p,open)}catch(e){console.error((await p.locator('body').innerText()).slice(-470));throw e}
 }finally{await browser.close()}
}
