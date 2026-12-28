import fs from 'node:fs';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const read=f=>fs.readFileSync(f,'utf8'),root='../field-dist/';
const file=n=>read(root+(n.startsWith('V3_')?n:'PADOVA_V2_'+n+'_Staging')+'.html');
const source=read(root+'PADOVA_V2_Inventory_Staging.gs');
assert(source.includes('const V3_FIELD=true;'));
for(const id of Object.values(JSON.parse(read('../field.json'))))assert(source.includes(id));
const views=JSON.parse(source.match(/if\((\["Items & Prices".*?\])\.includes\(ui\)/)[1]);
const pages={home:'Pilot_Home',owner:'Owner','sales-orders':'Sales_Orders',payments:'Receive_Payment',invoices:'Invoice_Owner',finance:'Finance_Owner','supplier-payments':'Supplier_AP_Owner','pilot-health':'Pilot_Health','dispatch-owner':'Dispatch',staff:'Staff',dispatch:'Dispatch',kasbon:'V3_kasbon',reconcile:'V3_reconcile'};
for(const v of views)pages[v]='Pilot_Home';
for(const v of ['personal','other','review','transfer'])pages[v]='Finance_Owner';
for(const v of ['deduct','defer'])pages[v]='V3_kasbon';
const templates={};
for(const name of new Set(Object.values(pages))){
 let s=file(name);
 if(name==='Pilot_Home')s=s.replace(/<template id="activation">[\s\S]*?function opening\(r\)/,'<script>function opening(r)').replace("el('tools').innerHTML=document.getElementById('activation').innerHTML;",'').replace("const href=k=>base+", "const href=k=>k==='staff'?'/_staff':base+");
 if(name==='Staff')s=s.replace(/<section class="card">\s*<h2>Tablet staf[\s\S]*?<\/section>/,'').replace(/async function recognizeTablet[\s\S]*?\n  recognizeTablet\(\);/,'deviceToken=true;').replace(/ *if\(result\?\.message==='Device not authorized'.*\n/,'\n').replace('Contoh: TEST-DACRON','Ketik kode barang').replace(/<p class="subtle">Untuk uji awal.*<\/p>/,'').replace('setelah tablet aktif','untuk melanjutkan').replace('di sandbox','di sistem');
 if(name==='Dispatch')s=s.replace(/<section class="card" id="authCard">[\s\S]*?<\/section>/,'<div id="authCard" hidden><span id="deviceState"></span></div>').replace(/    try\{deviceToken=localStorage[\s\S]*?\n  \}/,"    deviceToken=true; refreshSOChoices();\n  }");
 templates[name]=s.replace('<head>','<head><script src="/client.js"></script>').replaceAll('<?= shadowBaseUrl ?>','/');
 if(name==='Pilot_Home'&&!templates[name].includes('/client.js'))templates[name]=templates[name].replace('<title>','<script src="/client.js"></script><title>');
 assert(templates[name].includes('/client.js'),name)
}
const login=(await build({entryPoints:['login.js'],bundle:true,minify:true,write:false})).outputFiles[0].text;
fs.writeFileSync('bundle.mjs','export default '+JSON.stringify({pages,templates,login,client:read('client.js'),form:read('login.html')}));
