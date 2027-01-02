const {chromium}=require('playwright'),fs=require('fs'),http=require('http')
const server=http.createServer((req,res)=>{let path='.'+req.url.split('?')[0];if(path.endsWith('/'))path+='index.html';if(!/^\.\/(staff|management)\/(app.js|index.html|pair-scanner.js|camera.js)$/.test(path))return res.writeHead(404).end();res.setHeader('content-type',path.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(path))}).listen(8765,'127.0.0.1')
;(async()=>{
 const browser=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),env:{...process.env,FONTCONFIG_PATH:'/etc/fonts',FONTCONFIG_FILE:'/etc/fonts/fonts.conf'},args:['--no-sandbox']})
 try{
 const assert=require('node:assert/strict')
 const base='http://127.0.0.1:8765/management/'
 const manager=await browser.newPage(),phone=await browser.newPage({viewport:{width:390,height:844}})
 const requests=[]
 for(const p of [manager,phone]){
  p.setDefaultTimeout(3500)
  p.on('pageerror',err=>console.error(err.message))
  await p.route('**/*',async r=>{
   if(r.request().url().startsWith('http://127.0.0.1:8765/'))return r.continue()
   if(!r.request().url().startsWith('https://script.google.com/'))return r.abort()
   const {path,body,role}=r.request().postDataJSON()
   if(path==='pair')requests.push([role,body.code])
   const result=path==='sessions'?[]:path==='invite'?{code:'00123456'}:path==='pair'?{paired:true}:{}
   return r.fulfill({json:{accepted:path!=='pair'||requests.length===2,result}})
  })
 }
 await manager.addInitScript(()=>localStorage.setItem('padova:official27:manager:device','a'.repeat(64)))
 await manager.goto(base+'?ui=device')
 await manager.getByText('Connect or replace staff tablet',{exact:true}).click()
 const url=await manager.locator('#tools canvas').evaluate(c=>c.toDataURL())
 await phone.goto(base.replace('management','staff'))
 const click=name=>phone.getByRole('button',{name,exact:true}).click()
 await phone.evaluate(()=>navigator.mediaDevices.getUserMedia=async()=>{throw Error()})
 await click('Pindai QR')
 await phone.getByText(/Kamera tidak tersedia/).waitFor({state:'attached'})
 for(const key of '9⌫00123456')await click(key==='⌫'?'Hapus satu angka':key)
 await click('Buka terminal')
 await phone.getByText(/Kode salah/).waitFor({state:'attached'})
 await phone.evaluate(async url=>{
  const im=new Image();im.src=url;await im.decode()
  const c=document.createElement('canvas');c.width=c.height=im.width
  navigator.mediaDevices.getUserMedia=async()=>{
   const stream=c.captureStream(5);window.track=stream.getVideoTracks()[0]
   setTimeout(()=>c.getContext('2d').drawImage(im,0,0),100);return stream
  }
 },url)
 await click('Pindai QR')
 await phone.getByText(/QR terbaca/).waitFor({state:'attached'})
 assert.equal(await phone.inputValue('#code'),'00123456')
 assert.equal(await phone.evaluate(()=>track.readyState),'ended')
 await click('Buka terminal')
 await phone.waitForFunction(()=>!!localStorage.getItem('padova:official27:staff:device'))
 assert.deepEqual(requests,[['staff','00123456'],['staff','00123456']])
 console.log('Management QR, denied camera, keypad, retry, camera decode, cleanup and pairing passed')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
