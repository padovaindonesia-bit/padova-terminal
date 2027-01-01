const {chromium}=require('playwright'),fs=require('fs'),http=require('http')
const server=http.createServer((req,res)=>{let path='.'+req.url.split('?')[0];if(path.endsWith('/'))path+='index.html';if(!/^\.\/(staff|management)\/(app.js|index.html|camera.js)$/.test(path))return res.writeHead(404).end();res.setHeader('content-type',path.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(path))}).listen(8765,'127.0.0.1')
;(async()=>{
 const browser=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),env:{...process.env,FONTCONFIG_PATH:'/etc/fonts',FONTCONFIG_FILE:'/etc/fonts/fonts.conf'},args:['--no-sandbox']})
 try{
 const assert=require('node:assert/strict')
 const base='http://127.0.0.1:8765/management/'
 const manager=await browser.newPage(),phone=await browser.newPage({viewport:{width:390,height:844}})
 let used=false,pairs=0
 for(const p of [manager,phone]){
  p.setDefaultTimeout(4000)
  p.on('pageerror',err=>console.error(err.message))
  await p.route('**/*',async r=>{
   if(r.request().url().startsWith(base))return r.continue()
   if(!r.request().url().startsWith('https://script.google.com/'))return r.abort()
   const {path,body,role}=r.request().postDataJSON()
   assert.equal(role,'manager')
   let result=path==='sessions'?[]:path==='invite'?{code:'00123456'}:{recovery:true}
   if(path==='pair'){
    pairs++
    if(p===phone){assert.equal(body.code,'00123456');assert.equal(used,false);used=true}
    result={paired:true}
   }
   return r.fulfill({json:{accepted:true,result}})
  })
 }
 await manager.goto(base+'?ui=device')
 await manager.click('summary')
 await manager.fill('#code','11112222');await manager.click('form button')
 await manager.getByText('Connect my phone',{exact:true}).click()
 const {array,w}=await manager.locator('canvas').evaluate(el=>({array:Array.from(el.getContext('2d').getImageData(0,0,el.width,el.height).data),w:el.width}))
 const decoded=require('jsqr')(new Uint8ClampedArray(array),w,w)
 assert.equal(decoded.data,base+'#connect=00123456')
 await phone.goto(decoded.data)
 await phone.waitForSelector('#reload')
 assert.equal(phone.url(),base)
 await phone.reload();await phone.waitForSelector('#reload')
 await manager.reload();await manager.getByText('Connect my phone',{exact:true}).waitFor()
 assert.equal(pairs,2)
 console.log('QR decoded; separate mobile browser entered management, removed invitation and reopened without pairing. Mac session retained.')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
