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
  const count=document.createElement('p')
  root.append(count)
  let sessions
  try{sessions=await post('sessions')}catch{count.textContent='Could not load devices. Click Refresh.';return}
  const used=sessions.filter(d=>d.role==='staff').length
  count.textContent=used+' of 5 staff devices connected.'+(used>=5?' Revoke a device before adding another.':'')

  for(const tablet of [true]){
   const btn=document.createElement('button')
   btn.textContent='Add staff device'
   btn.disabled=used>=5
   btn.onclick=async()=>{
    btn.disabled=true
    clearTimeout(expiry);msg.textContent='Preparing invitation…'
    try{
     const {code}=await post('invite',{staff:tablet})
     msg.textContent='Scan with Pindai QR in Staff Terminal or enter these 8 digits within 5 minutes.'
     const digits=document.createElement('strong')
     digits.style.cssText='display:block;font-size:30px;letter-spacing:4px'
     digits.textContent=code
     msg.append(digits)
     try{
      const qr=new PadovaQR(0,0)
      qr.addData('PADOVA-STAFF:'+code);qr.make()
      const n=qr.getModuleCount(),canvas=document.createElement('canvas')
      canvas.width=canvas.height=(n+8)*8
      canvas.style.cssText='display:block;max-width:100%;height:auto'
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.fillStyle='#000'
      for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*8,(y+4)*8,8,8)
      msg.append(canvas)
     }catch{msg.append('QR unavailable. Use the digits above. ')}
     msg.append('Verification lasts 180 days. Other devices stay connected. Click Refresh after pairing to name this device.')
     expiry=setTimeout(()=>msg.textContent='Invitation expired. Create a new one.',300000)
    }catch{msg.textContent='Could not create an invitation. Please try again.'}
    finally{btn.disabled=false}
   }
   root.append(btn)
  }
  root.append(msg)
  try{for(const d of sessions){
   const row=document.createElement('p'),b=document.createElement('button')
   const name=d.role==='staff'?(d.name||'Staff device '+d.id.slice(0,6)):'Management'
   row.textContent=name+' · '+new Date(d.created).toLocaleString()+' '
   if(d.role==='staff')row.textContent+='· Verify again '+new Date(d.until).toLocaleDateString('en-GB',{timeZone:'Asia/Jakarta',dateStyle:'medium'})+' '
   if(d.role==='staff'){
    const rename=document.createElement('button')
    rename.textContent='Rename'
    rename.onclick=async()=>{
     const next=prompt('Device name (up to 40 characters)',name)?.trim()
     if(!next||next===name)return
     if(next.length>40){alert('Use up to 40 characters.');return}
     rename.disabled=true
     try{await post('rename',{id:d.id,name:next});await window.deviceSetup()}
     catch{rename.disabled=false;alert('Could not rename device. Refresh and try again.')}
    }
    row.append(rename,' ')
   }
   b.textContent=d.me?'This browser':'Revoke';b.disabled=d.me
   b.onclick=async()=>{if(!confirm('Revoke access for '+name+'?'))return;try{await post('revoke',{id:d.id,staff:d.role==='staff'});await window.deviceSetup()}catch{msg.textContent='Could not confirm revocation.'}}
   row.append(b);root.append(row)
  }}catch{msg.textContent='Could not load connected devices.'}
 }
 if(!staff&&location.hash.startsWith('#connect='))history.replaceState(null,'',location.pathname+location.search)
 const admin=new URLSearchParams(location.search).get('ui')==='device'
 if((!staff&&!admin)||localStorage.getItem(device)){
  const {pages,templates}=window.fieldViews
  const key=new URLSearchParams(location.search).get('ui')
  const view=staff&&['materials','production'].includes(key)?'staff':Object.hasOwn(pages,key)?key:'home'
  if(staff&&view==='attendance'){
   document.querySelector('main').innerHTML='<h1>Absensi</h1><p>Memeriksa perangkat…</p><a href="./">← Menu utama</a>'
   post('session').then(result=>{
    if(!result?.ok)throw Error()
    openView()
   }).catch(()=>document.querySelector('main p').textContent='Periksa koneksi lalu coba lagi.')
   return
  }
  openView()
  return
  function openView(){
  const page=templates[pages[view]].replaceAll('@@VIEW@@',view)
  document.open()
  document.write(page)
  document.close()
  addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  }
 }
 if(!staff){
  document.querySelector('main').innerHTML='<small>STAFF DEVICE ADMINISTRATION</small><h1>Owner access</h1><p id="phoneHelp"><a id="owner" target="_blank" rel="noopener noreferrer">Get owner code</a> to manage staff tablet access.</p><form><input required inputmode="numeric" maxlength="8" pattern="[0-9]{8}" aria-label="Owner code"><button>Manage devices</button><output role="status"></output></form><a href="./">Back to dashboard</a>'
 }
 const form=document.querySelector('form'),msg=form.querySelector('output'),field=form.querySelector('input'),btn=form.querySelector('button')
 if(!staff)document.querySelector('#owner').href=endpoint+'?setup=owner'
 if(staff){
  document.querySelector('main').style.cssText='margin:12px auto;padding:16px'
  document.querySelector('#help').textContent='Pindai QR atau masukkan 8 angka dari Device management. Verifikasi berlaku 180 hari.'
  field.style.cssText='margin:12px 0;text-align:center;font-size:21px'
  field.oninput=()=>{field.value=field.value.replace(/[^0-9]/g,'').slice(0,8);msg.textContent=''}
  const pad=document.createElement('div')
  pad.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:6px'
  for(const key of [...'123456789','Hapus','0','⌫']){
   const k=document.createElement('button')
   k.type='button';k.textContent=key
   k.style.cssText='margin:0;padding:8px;min-height:48px;background:#faf7f4;color:#84272a;font-size:20px;touch-action:manipulation'
   if(key==='⌫')k.setAttribute('aria-label','Hapus satu angka')
   k.onclick=()=>{
    if(btn.disabled)return
    field.value=key==='Hapus'?'':key==='⌫'?field.value.slice(0,-1):(field.value+key).slice(0,8)
    field.dispatchEvent(new Event('input'))
    if(field.value.length===8)btn.scrollIntoView({block:'nearest'})
   }
   pad.append(k)
  }
  field.after(pad)
  const scanner=document.createElement('script')
  scanner.src='./pair-scanner.js?v=1'
  scanner.onload=()=>window.installPairScanner(form,field,btn,msg)
  scanner.onerror=()=>msg.textContent='Pemindai gagal dimuat. Gunakan tombol angka.'
  document.head.append(scanner)
 }
 form.onsubmit=async e=>{
  e.preventDefault();if(btn.disabled)return;btn.disabled=true;msg.textContent=staff?'Menghubungkan…':'Connecting…'
  try{await post('pair',{code:field.value.trim()});location.reload()}
  catch(err){msg.textContent=err.message;btn.disabled=false;field.value=''}
 }
})()
