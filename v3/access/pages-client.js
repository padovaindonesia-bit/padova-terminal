(()=>{
 const staff=location.pathname.includes('/staff/'),role=staff?'staff':'manager'
 const endpoint='https://script.google.com/macros/s/AKfycbyYAY6raFPPr9U0IsNTrfaMm3E4nboUxOjoX8UBr1Mk9sbzNXWwnGpnuNNET8YYQWQ/exec'
 const storeKey=k=>'padova:field:gh3:'+role+':'+k
 const device=storeKey('device')
 const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
 const unavailable=staff?'Koneksi gagal. Periksa catatan sebelum mengulang.':'Connection interrupted. Check the original record before retrying.'
 async function post(path,body={}){
  const id=path==='pair'?token():localStorage.getItem(device)
  if(!id)throw Error('No session')
  let reply
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),95000)
  try{
   const r=await fetch(endpoint,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',signal:ac.signal,body:JSON.stringify({role,path,body,token:id})})
   if(!r.ok)throw Error()
   reply=await r.json()
  }catch{throw Error(unavailable)}finally{clearTimeout(timer)}
  if(!reply.accepted)throw Error(path==='pair'?(staff?'Kode salah atau kedaluwarsa.':'Code invalid or expired.'):unavailable)
  if(reply.result?.expired===true){
   if(localStorage.getItem(device)===id)localStorage.removeItem(device)
   location.reload();throw Error('Session expired')
  }
  if(path==='pair'&&reply.result?.paired)localStorage.setItem(device,id)
  return reply.result
 }
 window.webPending={getItem:k=>localStorage.getItem(storeKey(k)),setItem:(k,v)=>{const existing=localStorage.getItem(storeKey(k));if(existing&&existing!==v)throw Error('Pending request in another tab. Reload to review it.');localStorage.setItem(storeKey(k),v)},removeItem:k=>localStorage.removeItem(storeKey(k))}
 window.webPending.compareAndSet=(k,prior,next)=>{
  const key=storeKey(k)
  if(localStorage.getItem(key)!==prior)throw Error("Another tab updated this request. Reload to review it.")
  if(next===null)localStorage.removeItem(key);else localStorage.setItem(key,next)
 }
 function runner(ok=()=>{},fail=()=>{}){
  return new Proxy({withSuccessHandler:f=>runner(f,fail),withFailureHandler:f=>runner(ok,f)},{get:(o,k)=>o[k]||((arg)=>post('rpc',{method:k,arg}).then(ok,fail))})
 }
 window.padovaBridge=runner()
 function showPhoneLink(container,code){
  const url=new URL('./',location.href)
  url.hash='connect='+code
  const qr=new PadovaQR(0,0)
  qr.addData(url.href);qr.make()
  const size=qr.getModuleCount(),canvas=document.createElement('canvas')
  canvas.width=canvas.height=(size+8)*7
  canvas.style.cssText='display:block;max-width:100%;height:auto'
  canvas.setAttribute('aria-label','Private Management invitation. Scan with your phone camera.')
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='black'
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*7,(y+4)*7,7,7)
  const copy=document.createElement('button')
  copy.textContent='Copy private link'
  copy.onclick=async()=>{
   try{await navigator.clipboard.writeText(url.href);copy.textContent='Copied'}
   catch{copy.textContent='Use your phone camera instead'}
  }
  container.replaceChildren('Scan with your phone camera and open in Safari or Chrome within 5 minutes. Keep this private. It grants management access.',canvas,copy)
 }
 window.deviceSetup=async()=>{
  const root=document.getElementById('tools'),msg=document.createElement('p');root.replaceChildren()
  let expiry
  for(const tablet of [false,true]){
   const btn=document.createElement('button')
   btn.textContent=tablet?'Connect or replace staff tablet':'Connect my phone'
   btn.onclick=async()=>{
    btn.disabled=true
    clearTimeout(expiry);msg.textContent='Preparing invitation…'
    try{
     const {code}=await post('invite',{staff:tablet})
     if(tablet)msg.textContent='Enter '+code+' within 5 minutes on the staff tablet. Pairing replaces the previous tablet.'
     else showPhoneLink(msg,code)
     expiry=setTimeout(()=>msg.textContent='Invitation expired. Create a new one.',300000)
    }catch{msg.textContent='Could not create an invitation. Please try again.'}
    finally{btn.disabled=false}
   }
   root.append(btn)
  }
  root.append(msg)
  try{for(const d of await post('sessions')){
   const row=document.createElement('p'),b=document.createElement('button')
   row.textContent=(d.role==='staff'?'Staff tablet':'Management')+' · '+new Date(d.created).toLocaleString()+' '
   b.textContent=d.me?'This browser':'Revoke';b.disabled=d.me
   b.onclick=async()=>{if(!confirm('Revoke this browser?'))return;try{await post('revoke',{id:d.id,staff:d.role==='staff'});row.remove()}catch{msg.textContent='Could not confirm revocation.'}}
   row.append(b);root.append(row)
  }}catch{msg.textContent='Could not load connected devices.'}
 }
 if(!staff&&location.hash.startsWith('#connect=')){
  const code=location.hash.slice(9)
  history.replaceState(null,'',location.pathname+location.search)
  if(!localStorage.getItem(device)){
   const help=document.querySelector('#phoneHelp')
   help.textContent='Connecting your phone…'
   document.querySelector('details').hidden=true
   if(!/^\d{8}$/.test(code)){help.textContent='Invalid link. Scan a new invitation on your MacBook.';return}
   post('pair',{code}).then(result=>{
    if(!result?.paired||!localStorage.getItem(device))throw Error()
    location.replace(location.href)
   }).catch(()=>{help.textContent='Could not connect. Choose Connect my phone again on your MacBook and scan the new invitation in a regular browser window.';document.querySelector('details').hidden=false})
   return
  }
 }
 if(localStorage.getItem(device)){
  const {pages,templates}=window.fieldViews
  const key=new URLSearchParams(location.search).get('ui')
  const view=Object.hasOwn(pages,key)?key:staff?'staff':'home'
  const page=templates[pages[view]].replaceAll('@@VIEW@@',view)
  document.open()
  document.write(page)
  document.close()
  addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  return
 }
 const form=document.querySelector('form'),msg=form.querySelector('output'),field=form.querySelector('input'),btn=form.querySelector('button')
 if(!staff)document.querySelector('#owner').href=endpoint+'?setup=owner'
 form.onsubmit=async e=>{
  e.preventDefault();btn.disabled=true;msg.textContent=staff?'Menghubungkan…':'Connecting…'
  try{await post('pair',{code:field.value.trim()});location.reload()}
  catch(err){msg.textContent=err.message;btn.disabled=false;field.value=''}
 }
})()
