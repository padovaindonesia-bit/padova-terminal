const {chromium}=require('playwright'),fs=require('fs'),http=require('http')
const server=http.createServer((req,res)=>{let path='.'+req.url.split('?')[0];if(path.endsWith('/'))path+='index.html';if(!/^\.\/(staff|management)\/(app.js|index.html|camera.js)$/.test(path))return res.writeHead(404).end();res.setHeader('content-type',path.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(path))}).listen(8765,'127.0.0.1')
;(async()=>{
 const browser=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),env:{...process.env,FONTCONFIG_PATH:'/etc/fonts',FONTCONFIG_FILE:'/etc/fonts/fonts.conf'},args:['--no-sandbox','--disable-features=FontationsFontBackend']})
 try{
 const assert=require('node:assert/strict')
 const page=await browser.newPage({viewport:{width:1100,height:900}})
 page.setDefaultTimeout(3000)
 const errors=[],orders=new Set(),payments=new Set(),attempts=[]
 page.on('pageerror',e=>errors.push(e.message))
 const p=page
 let calls=[]
 await p.route('**/*',async r=>{
  if(r.request().url().startsWith('http://127.0.0.1:8765/'))return r.continue()
  if(!r.request().url().startsWith('https://script.google.com/'))return r.abort()
  assert.equal(r.request().postDataJSON().token,undefined);assert.equal(r.request().postDataJSON().path,'management')
  const {body}=r.request().postDataJSON(),a=body.arg||{}
  const line={lineId:'abc',itemCode:'DAC',stockQty:10,supplierQty:150,stockUnit:'ball',supplierUnit:'kg',unitCost:22000,subtotal:3300000,allocations:[]}
  const result=body.method==='v3View'?{cols:['Supplier invoice','Supplier','Material','Expected','Matched','Unmatched','Unit','Status','Receipts','Date','Invoice date','Code','Line ID'],rows:[['CBB','Fixture','Dacron',10,0,10,'ball','Pending','','','','DAC','abc']]}:a.action==='snapshot'?{ok:true,receivingVersion:1,items:[{code:'DAC',name:'Dacron',unit:'ball',purchasingUnit:'kg'}],historicalItems:[],receipts:[],purchases:[{id:'ID',revision:1,invoice:'CBB',supplier:'Fixture',invoiceDate:'2026-12-01',invoiceAmount:3300000,lines:[line]}]}:{ok:true,purchaseId:'ID'}
  if(a.action==='receivePurchase')calls.push(a)
  return r.fulfill({json:{accepted:true,result}})
 })
 for(const width of [1200,390]){
 await p.setViewportSize({width,height:840})
 await p.goto('http://127.0.0.1:8765/management/?ui=Receipt%20Matching')
 await p.click('text=Match Receipt')
 await p.waitForSelector('#heading:has-text("Edit CBB")',{state:"attached"})
 const select=mode=>p.selectOption('[data-k=receive]',mode)
 await select('full')
 assert.equal(await p.isVisible("[data-review]"),false)
 assert.match(await p.textContent('[data-preview]'),/\+10 ball/)
 await select('opening')
 assert.match(await p.textContent('[data-preview]'),/\+0 ball/)
 assert.match(await p.textContent('output'),/10 \/ 10/)
 await select('partial')
 await p.locator('[data-k=receiveQty]').evaluate(el=>{el.value='4';el.dispatchEvent(new Event('input',{bubbles:true}))})
 assert.match(await p.textContent('output'),/4 \/ 10/)
 await p.click('#save')
 await p.waitForSelector('#msg:has-text("Saved purchase")',{state:"attached"})
 const x=calls.at(-1)
 assert.equal(x.purchaseId,'ID');assert.equal(Number(x.lines[0].receiveQty),4);assert.equal(x.lines[0].expectedLeft,10)
 console.log(width,'passed')
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
