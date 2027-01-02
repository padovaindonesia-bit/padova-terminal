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
  const result={ok:true}
  const line=(id,qty)=>({id,itemCode:'BP1W',itemName:'Bantal',unit:'pc',qty,shipped:1,remaining:qty-1,notes:id})
  const orders=Array.from({length:29},(_,i)=>({id:'S'+i,no:'SO-V3-'+String(i+1).padStart(3,'0'),customer:[20,21].includes(i)?'MEUBEL AYU':'Other',status:'CONFIRMED',items:[line(i+'A',qty),line(i+'B',5)]}))
  if(closed)orders[20].status='CANCELLED'
  if(a.action==='soSnapshot')Object.assign(result,{orders})
  else if(a.action==='dispatchSnapshot'){
    Object.assign(result,{availability:[{itemCode:'BP1W',itemName:'Bantal',unit:'pc',onHand:stock,reserved:200,available:stock-200}],dispatches:[]})
    if(fail)return r.abort()
  }else throw Error(a.action)
  return r.fulfill({json:{accepted:true,result}})
 })
 let qty=6,stock=194,closed=false,fail=false
 const read=()=>p.waitForSelector('#refreshSO:enabled')
 const filter=async v=>p.locator('#soFilter').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},v)
 const pick=()=>p.selectOption('#soNo','SO-V3-021')
 const refresh=async()=>{await p.click('#refreshSO');await read()}
 const field='#dispatch-qty-0'
 for(const width of [1200,390]){
  closed=false;qty=6;stock=194;calls=[]
  await p.setViewportSize({width,height:850})
  await p.goto('http://127.0.0.1:8765/management/?ui=dispatch-owner')
  await p.waitForSelector('#soNo:enabled')
  await filter('meubel ayu')
  assert.equal(await p.locator('#soNo option').count(),3)
  const ms=await p.evaluate(()=>{const start=performance.now();const s=document.querySelector('#soNo');s.value='SO-V3-021';s.dispatchEvent(new Event('change'));return performance.now()-start})
  assert.equal(await p.locator('[data-dispatch-line]').count(),2)
  assert.match(await p.textContent('#itemRows'),/tanpa override: 3/)
  await p.locator(field).evaluate(el=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}))})
  await filter('');await filter('other');await filter('')
  assert.equal(await p.inputValue('#soNo'),'SO-V3-021')
  assert.equal(await p.inputValue(field),'2')
  assert.equal(calls.length,2)
  stock=220;await refresh()
  assert.match(await p.textContent('#itemRows'),/Stok fisik: 220/)
  assert.equal(await p.inputValue(field),'2')
  fail=true;await refresh();assert.equal(await p.isDisabled('#confirmDispatch'),true)
  fail=false;await refresh();assert.equal(await p.isEnabled('#confirmDispatch'),true)
  await p.selectOption('#soNo','SO-V3-022');await pick()
  assert.equal(await p.inputValue(field),'')
  assert.equal(calls.length,8)
  closed=true;await refresh()
  assert.equal(await p.inputValue('#soNo'),'')
  assert.equal(await p.locator('[data-dispatch-line]').count(),0)
  assert.equal(await p.isDisabled('#confirmDispatch'),true)
  console.log(width,'selection ms',ms,'query, draft, refresh, retry and closure passed',calls.length)
 }
 assert.deepEqual(errors,[])
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
