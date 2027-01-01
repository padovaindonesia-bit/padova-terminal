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
 for(const page of [phone,manager]){
  await page.goto(base)
  await page.waitForSelector('#reload')
  assert.equal(await page.locator('form input[aria-label="Owner code"]').count(),0)
  await page.reload();await page.waitForSelector('#reload')
  await page.goto(base+'?ui=device')
  await page.waitForSelector('input[aria-label="Owner code"]')
 }
 assert.equal(pairs,0)
 console.log('Fresh desktop and mobile dashboard and reload without pairing. Device administration protected.')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
