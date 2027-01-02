import {receivingUI} from "./receive-ui.mjs"
import {dispatchPicker} from "./dispatch-picker.mjs"
import {streamline} from "./speed.mjs"
import {fixSO} from "./fix-so.mjs"
import {build} from 'esbuild'
import fs from 'node:fs'
import {render} from './worker.mjs'
import bundle from './bundle.mjs'
const save=(p,s)=>fs.writeFileSync(p,s)
for(const staff of [false,true]){
 const dir=staff?'staff':'management',pages={},templates={}
 fs.mkdirSync(dir,{recursive:true})
 for(const [key,name] of Object.entries(bundle.pages)){
  if(staff!==['staff','dispatch'].includes(key))continue
  pages[key]=name
  bundle.templates[name]=bundle.templates[name].replaceAll("<?= section ?>","@@VIEW@@")
  let page=render(key,staff).replaceAll('google.script.run','padovaBridge').replaceAll('window.google?.script?.run','window.padovaBridge')
  .replaceAll('sessionStorage','webPending').replaceAll('padova-ft27-','padova-gh3-')
  .replace(/<base[^>]*>/gi,'').replaceAll('target="_top"','target="_self"')
  .replaceAll("'/_staff'","'../staff/'").replaceAll('href="/','href="./').replaceAll("base='/'","base='./'")
  .replace('<script src="/client.js"></script>','')
  .replace('<head>','<head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">')
  .replace('</head>','<style>body{overflow-wrap:anywhere}input,select,textarea,fieldset,main,section,.row>*{min-width:0}button{touch-action:manipulation}@media(max-width:640px){input,select,textarea{font-size:16px!important;max-width:100%}button{min-height:44px}.v3nav{gap:10px}.row{flex-wrap:wrap}}</style></head>')
  if(key==='sales-orders')page=fixSO(page)
  if(key==='dispatch-owner'&&!staff)page=dispatchPicker(page)
  if(!staff)page=streamline(key,page)
  if(!staff)page=receivingUI(key,page)
  if(staff)page=page.replace(/function v3AfterSave\(r\)\{[\s\S]*?<\/script>/,'function v3AfterSave(){}<\/script>')
  if(key==='staff')page=page.replace('</body>','<script src="./camera.js"></script></body>')
  if(/<iframe|script.google.com\/macros|http-equiv=.refresh|<\?|google\.script\.run|chatgpt\.site|src="\//i.test(page))throw Error(key)
  if(!templates[name])templates[name]=page
  else if(templates[name]!==page)pages[key]=name+'-'+key,templates[pages[key]]=page
  bundle.templates[name]=bundle.templates[name].replaceAll("<?= section ?>","@@VIEW@@")
 }
 const title=staff?'Terminal Staf':'Management Terminal'
 const hint=staff?'Buka Device management di terminal pemilik. Pilih Connect or replace staff tablet.':'<a id="owner" target="_blank" rel="noopener noreferrer">Get my one-time code ↗</a> using the PADOVA Google account. Enter it here within 5 minutes. This browser will be remembered for 90 days.'
 const html=bundle.form.replace('<script src=', '<script defer src=').replace('<title>PADOVA Terminal','<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>PADOVA · '+title).replace('<h1 id=title></h1>','<h1 id=title>'+title+'</h1>').replace('<p id=help></p>','<p id=help>'+hint+'</p>').replace('type=password hidden','required inputmode=numeric maxlength=8 pattern="[0-9]{8}" placeholder="'+(staff?'Kode 8 angka':'8-digit code')+'"').replace('<button disabled></button>','<button>'+(staff?'Buka terminal':'Open dashboard')+'</button>').replace('/login.js','./app.js').replace('</style>','a{color:#96292b;font-weight:650}button{cursor:pointer}input{letter-spacing:2px}</style>')
 save(dir+'/index.html',staff?html:html.replace('<p id=help>', '<p id="phoneHelp">On your connected MacBook, choose <b>Device management → Connect my phone</b>. Scan the invitation with your phone camera. This browser will remember you for 90 days.</p><details><summary>Recover access without a connected device</summary><p id=help>').replace('</form>','</form></details>'))
 save(dir+'/app.js','window.fieldViews='+JSON.stringify({pages,templates})+';\n'+ (staff?'':fs.readFileSync('phone-qr.js','utf8')+'\n;')+fs.readFileSync('pages-client.js','utf8'))
}
await build({entryPoints:['camera.js'],bundle:true,minify:true,legalComments:'inline',outfile:'staff/camera.js'})
fs.copyFileSync('node_modules/jsqr/LICENSE','staff/jsqr-LICENSE.txt')

await build({entryPoints:['pair-scanner.js'],bundle:true,minify:true,legalComments:'inline',outfile:'staff/pair-scanner.js'})
