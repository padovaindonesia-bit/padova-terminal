// Produce two separate self-contained Workers. No backend credentials in the build.
import {build} from 'esbuild'
import fs from 'node:fs'
import {render} from './worker.mjs'
import bundle from './bundle.mjs'
const scan=(await build({entryPoints:['camera.js'],bundle:true,minify:true,write:false,legalComments:'inline'})).outputFiles[0].text
for(const role of ['manager','staff']){
 const staff=role==='staff',html={}
 for(const key of Object.keys(bundle.pages)){
  if(staff!==['dispatch','staff'].includes(key))continue
  let page=render(key,staff).replaceAll('google.script.run','padovaBridge').replaceAll('window.google?.script?.run','window.padovaBridge')
  .replaceAll('Buka halaman ini melalui Apps Script test deployment.','Muat ulang halaman untuk menyambung kembali.')
  .replaceAll('sessionStorage','webPending').replaceAll('padova-ft27-','padova-site-ft27-')
  .replace(/<base[^>]*>/gi,'').replaceAll('target="_top"','target="_self"')
  .replaceAll("'/_staff'", "'https://padova-v3-staff.pastelcrust256.chatgpt.site/'")
  .replace('<head>','<head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">')
  .replace('</head>','<style>body{overflow-wrap:anywhere}input,select,textarea,fieldset,main,section,.row>*{min-width:0}button{touch-action:manipulation}@media(max-width:640px){input,select,textarea{font-size:16px!important;max-width:100%}button{min-height:44px}.v3nav{gap:10px}.row{flex-wrap:wrap}}</style></head>')
  if(staff)page=page.replace(/function v3AfterSave\(r\)\{[\s\S]*?<\/script>/,'function v3AfterSave(){}<\/script>')
  if(key==='staff')page=page.replace('</body>','<script src="/camera.js"></script></body>')
  if(/<iframe|script.google.com\/macros|http-equiv=.refresh|<\?|google\.script\.run/i.test(page))throw Error(key)
  html[key]=page
 }
 const data={staff,html,scan:staff?scan:'',client:fs.readFileSync('web-client.js','utf8'),form:staff?bundle.form.replace('type=password hidden','type=text inputmode=numeric maxlength=8').replace('<h1 id=title></h1>','<h1 id=title>Terminal Staf</h1>').replace('<p id=help></p>','<p id=help>Masukkan kode 8 angka dari pemilik untuk mengaktifkan tablet ini.</p>').replace('button disabled></button','button>Buka terminal</button'):bundle.form.replace('<h1 id=title></h1>','<h1 id=title>Management Terminal</h1>').replace('type=password hidden','inputmode=numeric maxlength=8 hidden').replace('<form>','<form data-pair>').replace('button disabled></button','button>Open dashboard</button')}
 const out=await build({entryPoints:['web-worker.js'],bundle:true,format:'esm',write:false,platform:'browser',define:{SITE:JSON.stringify(data)},minify:false})
 fs.writeFileSync(role+'.generated.js',out.outputFiles[0].text)
}
