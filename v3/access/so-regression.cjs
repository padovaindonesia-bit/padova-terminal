const {chromium}=require('playwright'),fs=require('fs'),http=require('http')
const server=http.createServer((req,res)=>{let path='.'+req.url.split('?')[0];if(path.endsWith('/'))path+='index.html';if(!/^\.\/(staff|management)\/(app.js|index.html|camera.js)$/.test(path))return res.writeHead(404).end();res.setHeader('content-type',path.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(path))}).listen(8765,'127.0.0.1')
;(async()=>{
 const browser=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),env:{...process.env,FONTCONFIG_PATH:'/etc/fonts',FONTCONFIG_FILE:'/etc/fonts/fonts.conf'},args:['--no-sandbox']})
 try{
 const assert=require('node:assert/strict')
 const page=await browser.newPage({viewport:{width:1100,height:900}})
 page.setDefaultTimeout(3000)
 const errors=[],orders=new Set(),payments=new Set(),attempts=[]
 page.on('pageerror',e=>errors.push(e.message))
 let failList=false,fail=false,legacy=!!process.env.PREVIOUS_APP
 await page.route('**/*',async r=>{
  if(r.request().url().startsWith('http://127.0.0.1:8765/')){
   if(legacy&&r.request().url().includes('/app.js'))return r.fulfill({path:process.env.PREVIOUS_APP,contentType:'text/javascript'})
   return r.continue()
  }
  if(!r.request().url().startsWith('https://script.google.com/'))return r.abort()
  assert.equal(r.request().postDataJSON().token,undefined);assert.equal(r.request().postDataJSON().path,'management')
  const {path,body}=r.request().postDataJSON(),a=body.arg||{}
  let result={ok:true,safe:true,paired:true,detail:'One matching order. Retry the same request.',accounts:[{id:'cash',name:'Cash'}],orders:[{id:'example',no:'SO-X',status:'Confirmed',revision:1,customer:'Fixture',date:'2026-12-30',shipping:0,other:0,grandTotal:500,items:[{id:'a',itemCode:'P',qty:3,price:100,shipped:1,notes:'Dispatched'},{id:'b',itemCode:'P',qty:2,price:100,shipped:0,notes:'Other'}]}],items:[{code:'P',name:'Pillow',unit:'pc',category:'FINISHED_GOODS'}],suggestedNo:'SO-'+(orders.size+1)}
  if(failList&&a.action==='soSnapshot'){failList=false;result={ok:false,message:'Interrupted read'}}
  if(a.action==='saveSO')orders.add(a.requestId)
  if(a.action==='receivePayment'){payments.add(a.requestId);attempts.push(a.requestId);if(fail){fail=false;return r.abort()}}
  return r.fulfill({json:{accepted:true,result}})
 })
 const p=page
 await p.goto('http://127.0.0.1:8765/management/?ui=sales-orders')

 const save=async amount=>{
  const enter=(selector,value)=>p.locator(selector).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},value)
  await enter('#customer','Fixture')
  await enter('#soNo','SO-'+(orders.size+1))
  await enter('[data-field=itemCode]','P')
  await enter('[data-field=price]','100')
  if(amount){await enter('#depositAmount',String(amount));await enter('#depositAccount','cash')}
  await p.click('#save')
 }
 const ready=()=>p.waitForSelector('#save:enabled')
 await ready()
 for(const width of [1280,390]){
  await p.setViewportSize({width,height:880})
  await p.click('#addLine')
  await p.click('[data-remove="0"]')
  assert.equal(await p.locator('#lines .line').count(),1,'Remove first blank line')
  await p.click('#addLine');await p.click('#addLine')
  const prices=p.locator('#lines [data-field=price]')
  for(let i=0;i<3;i++)await prices.nth(i).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},String(100*(i+1)))
  const total=async()=>Number((await p.textContent('#total')).replace(/\D/g,''))
  assert.equal(await total(),600)
  await p.click('[data-remove="1"]')
  assert.deepEqual(await prices.evaluateAll(xs=>xs.map(x=>x.value)),['100','300'])
  assert.equal(await total(),400)
  await p.click('[data-remove="1"]')
  assert.equal(await total(),100)
  await p.click('[data-remove="0"]')
  assert.equal(await total(),0)
  await p.click('#addLine')
 }
 console.log('Desktop and mobile: blank, middle, reindexed, last line removal and totals passed')
 await p.click('#history button')
 assert.equal(await p.isDisabled('[data-remove="0"]'),true)
 await p.click('[data-remove="1"]')
 assert.equal(await p.locator('#lines .line').count(),1)
 assert.equal(await p.inputValue('[data-field=notes]'),'Dispatched')
 assert.equal(await p.isDisabled('[data-remove="0"]'),true)
 assert.equal(orders.size,0)
 await p.click('#new')
 console.log('Edit keeps shipped line locked; no save triggered')
 await ready();await save(0);if(legacy){await p.waitForSelector('#retry:enabled')
 assert.match(await p.textContent('#statusMessage'),/another tab/)
 console.log('Original bug reproduced')
 legacy=false;await p.reload();await p.click('#retry:enabled')}await ready()
 assert.equal(orders.size,1);assert.equal(payments.size,0)
 await save(0);await ready();assert.equal(orders.size,2);assert.equal(payments.size,0)
 await save(40);await ready();assert.equal(payments.size,1)
 fail=true;await save(100);await p.waitForSelector('#retry:enabled')
 for(const width of [1100,390]){
  await p.setViewportSize({width,height:900})
  assert.ok((await p.locator('#retry').boundingBox()).width>150)
 }
 failList=true
 await p.reload()
 await p.waitForSelector('#retry:enabled')
 await p.waitForSelector('#refresh:enabled')
 assert.match(await p.textContent('#listState'),/Interrupted read/)
 assert.match(await p.textContent('#pending'),/SO-4/)
 assert.equal(await p.isVisible('#lines'),false)
 await p.click('#refresh')
 await p.waitForSelector('#history button:disabled')
 assert.equal(await p.isEnabled('#search'),true)
 assert.match(await p.textContent('#history'),/SO-X/)
 assert.equal(attempts.length,2)
 console.log('Reload: visible pending reference, failed read and read-only list recovery without payment resubmission passed')
 await p.click('#retry:enabled');await ready()
 assert.equal(orders.size,4);assert.equal(payments.size,2);assert.equal(attempts.length,3)
 await p.evaluate(()=>{const k='padova-official27-so-pending-v1';webPending.setItem(k,'other-tab')})
 await save(0)
 assert.match(await p.textContent('#statusMessage'),/Another tab/)
 assert.equal(orders.size,4)
 assert.equal(await p.evaluate(()=>webPending.getItem('padova-official27-so-pending-v1')),'other-tab')
 assert.deepEqual(errors,[])
 console.log('Old request recovery, no payment, DP, full payment interrupted retry, desktop and mobile buttons passed')
 }catch(e){console.log(await pagex());throw e}finally{await browser.close();server.close()}
 async function pagex(){return (await browser.contexts()[0].pages()[0].textContent('#statusMessage')).slice(-600)}
})().catch(e=>{console.error(e);process.exit(1)})
