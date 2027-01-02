const {chromium}=require('playwright'),fs=require('fs'),http=require('http')
const server=http.createServer((q,r)=>r.end()).listen(8765,"127.0.0.1")
;(async()=>{
 const browser=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),env:{...process.env,FONTCONFIG_PATH:'/etc/fonts',FONTCONFIG_FILE:'/etc/fonts/fonts.conf'},args:['--no-sandbox']})
 try{
 const assert=require('node:assert/strict')
 const base='https://padova.test/staff/'
 const page=await browser.newPage({viewport:{width:800,height:1024}})
 page.setDefaultTimeout(8500)
 page.on('pageerror',e=>console.error(e.message))
 const writes=[],calls=[]
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url())
  if(url.hostname==='padova.test'){
   const f=url.pathname==='/staff/'?'staff/index.html':url.pathname.slice(1)
   if(f.includes('Logo'))return r.abort()
   if(!/^(staff\/)?[\w.-]+$/.test(f))return r.abort()
   return r.fulfill({path:f.startsWith('staff/')?f:require('path').join(process.env.PADOVA_ORIGINAL_DIR || '../../..',f)})
  }
  if(url.hostname!=='script.google.com')return r.abort()
  if(req.method()==='POST'){
   const {path,body}=req.postDataJSON()
   calls.push(body.arg?.action||path)
   return r.fulfill({json:{accepted:true,result:{ok:true,items:[],orders:[],choices:[]}}})
  }
  const q=url.searchParams,action=q.get('action')
  if(action==='record')writes.push(q.get('status'))
  const reply={ok:true,staff:{id:q.get('staffId'),name:'Demo'},action:writes.length?'check_out':'check_in',status:writes.length?'check-out':'check-in'}
  return r.fulfill({contentType:'text/javascript',body:q.get('callback')+'('+JSON.stringify(reply)+')'})
 })
 await page.addInitScript(()=>{
  localStorage.setItem('padova:official27:staff:device','a'.repeat(64))
  navigator.mediaDevices.getUserMedia=async()=>{
   const c=document.createElement('canvas');c.width=c.height=480
   const g=c.getContext('2d'),qr=new PadovaQR(0,0);qr.addData('PDV-S001');qr.make()
   const stream=c.captureStream(10)
   setInterval(()=>{
    g.fillStyle='white';g.fillRect(0,0,480,480);g.fillStyle='black'
    for(let y=0;y<qr.getModuleCount();y++)for(let x=0;x<qr.getModuleCount();x++)if(qr.isDark(y,x))g.fillRect(72+16*x,72+16*y,16,16)
   },100)
   return stream
  }
 })
 await page.addInitScript({content:require('fs').readFileSync('phone-qr.js','utf8')+';window.PadovaQR=PadovaQR;'})
 await page.goto(base)
 for(const [w,h] of [[390,844],[800,1024],[1024,600]]){
  await page.setViewportSize({width:w,height:h})
  assert.equal(await page.locator('nav a').count(),4)
  assert(await page.evaluate(()=>[...document.links].every(a=>a.getBoundingClientRect().bottom<=innerHeight&&a.getBoundingClientRect().right<=innerWidth)))
 }
 for(const [name,activity] of [['Stok Bahan','RAW_MATERIAL'],['Produksi','FINISHED_GOODS'],['Surat Jalan',null]]){
  await page.locator('nav a').filter({hasText:name}).click()
  if(activity)assert.equal(await page.inputValue('#activity'),activity)
  await page.getByText(/Menu utama/).click()
 }
 await page.locator('nav a').filter({hasText:'Absensi'}).click()
 await page.waitForURL('**/?ui=attendance')
 await page.waitForURL(base,{timeout:13000}).catch(async e=>{console.log(await page.locator('body').innerText(),calls,writes);throw e})
 assert.deepEqual(writes,['check-in'])
 await page.locator('nav a').filter({hasText:'Absensi'}).click()
 await page.waitForURL('**/?ui=attendance')
 await page.waitForURL(base,{timeout:15000})
 assert.deepEqual(writes,['check-in','check-out'])
 console.log('Homepage layouts, navigation, scanned card, selfie, single mocked save, automatic return passed',calls)
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
