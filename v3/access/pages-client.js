(()=>{
 const staff=location.pathname.includes('/staff/'),role=staff?'staff':'manager'
 const endpoint='https://script.google.com/macros/s/AKfycbyYAY6raFPPr9U0IsNTrfaMm3E4nboUxOjoX8UBr1Mk9sbzNXWwnGpnuNNET8YYQWQ/exec'
 const storeKey=k=>'padova:field:gh3:'+role+':'+k
 const device=storeKey('device')
 const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
 const unavailable=staff?'Koneksi gagal. Periksa catatan sebelum mengulang.':'Connection interrupted. Check the original record before retrying.'
 async function post(path,body={}){
  const direct=!staff&&path==='rpc'
  if(direct)path='management'
  const id=direct?undefined:path==='pair'?token():localStorage.getItem(device)
  if(!direct&&!id)throw Error('No session')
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
 window.deviceSetup=async()=>{
  const root=document.getElementById('tools'),msg=document.createElement('p');root.replaceChildren()
  let expiry
  for(const tablet of [true]){
   const btn=document.createElement('button')
   btn.textContent='Connect or replace staff tablet'
   btn.onclick=async()=>{
    btn.disabled=true
    clearTimeout(expiry);msg.textContent='Preparing invitation…'
    try{
     const {code}=await post('invite',{staff:tablet})
     if(tablet)msg.textContent='Enter '+code+' within 5 minutes on the staff tablet. Pairing replaces the previous tablet.'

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
 if(!staff&&location.hash.startsWith('#connect='))history.replaceState(null,'',location.pathname+location.search)
 const admin=new URLSearchParams(location.search).get('ui')==='device'
 if((!staff&&!admin)||localStorage.getItem(device)){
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
 if(!staff){
  document.querySelector('main').innerHTML='<small>STAFF DEVICE ADMINISTRATION</small><h1>Owner access</h1><p id="phoneHelp"><a id="owner" target="_blank" rel="noopener noreferrer">Get owner code</a> to manage staff tablet access.</p><form><input required inputmode="numeric" maxlength="8" pattern="[0-9]{8}" aria-label="Owner code"><button>Manage devices</button><output role="status"></output></form><a href="./">Back to dashboard</a>'
 }
 const form=document.querySelector('form'),msg=form.querySelector('output'),field=form.querySelector('input'),btn=form.querySelector('button')
 if(!staff)document.querySelector('#owner').href=endpoint+'?setup=owner'
 form.onsubmit=async e=>{
  e.preventDefault();btn.disabled=true;msg.textContent=staff?'Menghubungkan…':'Connecting…'
  try{await post('pair',{code:field.value.trim()});location.reload()}
  catch(err){msg.textContent=err.message;btn.disabled=false;field.value=''}
 }
})()
