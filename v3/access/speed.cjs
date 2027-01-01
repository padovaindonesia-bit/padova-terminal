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
 const p=page
 let calls=[]
 await p.route('**/*',async r=>{
  if(r.request().url().startsWith('http://127.0.0.1:8765/'))return r.continue()
  if(!r.request().url().startsWith('https://script.google.com/'))return r.abort()
  assert.equal(r.request().postDataJSON().token,undefined);assert.equal(r.request().postDataJSON().path,'management')
  const {path,body}=r.request().postDataJSON(),a=body.arg||{}
  calls.push(a.action||body.method||path)
  const result={ok:true,paired:true,accounts:[{id:'cash',name:'Cash'}],suggestedNo:'SO-new',items:[{code:'P',name:'Pillow',unit:'pc',category:'FINISHED_GOODS'}]}
  if(['soSnapshot','saveSO'].includes(a.action))result.orders=Array.from({length:1000},(_,i)=>({no:'SO-'+i,id:String(i),customer:'Fixture',status:'Confirmed',grandTotal:200,items:[1,2].map(n=>({itemCode:'P',itemName:'Pillow',notes:'Size-'+i+'-'+n,price:100,lineTotal:100,qty:1}))}))
  if(['saveSO','receivePayment'].includes(a.action))result.reportsPending=true
  if(body.method==='v3Dashboard')result.recovery=true
  if(body.method==='refreshShadowReports')result.message='20 registers refreshed'
  return r.fulfill({json:{accepted:true,result}})
 })
 const base='http://127.0.0.1:8765/management/'
 await p.goto(base+'?ui=sales-orders')

 await p.waitForSelector('#save:enabled')
 const search=async q=>p.locator('#search').evaluate((el,v)=>{const t=performance.now();el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));return performance.now()-t},q)
 const times=[]
 for(let j=0;j<12;j++)times.push(await search('Size-999-2'))
 assert.equal(await p.locator('#history .order').count(),1)
 await search('')
 assert.equal(await p.locator('#history .order').count(),45)
 console.log('1000 orders, repeated search median ms',times.sort((a,b)=>a-b)[6])
 const save=async amount=>{
  const enter=(selector,value)=>p.locator(selector).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))},value)
  await enter('#customer','Fixture')
  await enter('#soNo','SO-'+(orders.size+1))
  await enter('[data-field=itemCode]','P')
  await enter('[data-field=price]','100')
  if(amount){await enter('#depositAmount',String(amount));await enter('#depositAccount','cash')}
  await p.click('#save')
 }
 calls=[]
 await save(40)
 await p.waitForSelector('#save:enabled')
 console.log('Order + DP',calls)
 assert.deepEqual(calls,['saveSO','receivePayment'])
 await p.goto(base)
 await p.click('#updateSheets')
 await p.getByText('20 registers refreshed',{exact:true}).waitFor()
 assert.equal(calls.filter(x=>x==='refreshShadowReports').length,1)
 assert.deepEqual(errors,[])
 console.log('Manual refresh passed')
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
