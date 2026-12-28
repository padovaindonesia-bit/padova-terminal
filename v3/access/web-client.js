(()=>{
 const staff=location.hostname.startsWith('padova-v3-staff.')
 const storeKey=k=>'v3-web:'+k
 window.webPending={getItem:k=>localStorage.getItem(storeKey(k)),setItem:(k,v)=>{const existing=localStorage.getItem(storeKey(k));if(existing&&existing!==v)throw Error('Pending request in another tab. Reload to review it.');localStorage.setItem(storeKey(k),v)},removeItem:k=>localStorage.removeItem(storeKey(k))}
 async function post(path,body={}){
  const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error'})
  if(r.status===401){location.reload();throw Error('Access expired')}
  if(!r.ok||!r.headers.get('Content-Type')?.includes('application/json'))throw Error(staff?'Gagal terhubung. Periksa transaksi tertunda sebelum mencoba lagi.':'Connection unavailable. Check the original request before retrying.')
  return r.json()
 }
 function runner(ok=()=>{},fail=()=>{}){
  return new Proxy({withSuccessHandler:f=>runner(f,fail),withFailureHandler:f=>runner(ok,f)},{get:(o,k)=>o[k]||((arg)=>post('rpc',{method:k,arg}).then(ok,fail))})
 }
 window.padovaBridge=runner()
 window.deviceSetup=async()=>{
  const root=document.getElementById('tools'),msg=document.createElement('p');root.replaceChildren()
  for(const tablet of [true,false]){
   const btn=document.createElement('button')
   btn.textContent=tablet?'Connect or replace staff tablet':'Add personal device'
   btn.onclick=async()=>{
    btn.disabled=true
    try{const {code}=await post('invite',{staff:tablet});msg.textContent='Enter '+code+' within 5 minutes on the '+(tablet?'staff tablet. Pairing replaces the previous tablet.':'new personal device after signing into your private site.');setTimeout(()=>msg.textContent='',300000)}
    catch{msg.textContent='Could not issue a code. Verify the website connection.'}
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
 if(location.pathname==='/login.js')return
 const form=document.querySelector('form[data-pair],form[data-first]')||document.querySelector('main form')
 if(form&&document.querySelector('output')&&document.getElementById('code')){
  const first=form.hasAttribute('data-first'),field=form.querySelector('input'),b=form.querySelector('button'),msg=form.querySelector('output')
  if(!staff){
   document.getElementById('help').textContent=first?'Use this private browser for owner access.':'On an authorized browser, open Device management and choose Add personal device.'
   if(!first)b.textContent='Connect this browser'
  }
  field.hidden=first;field.required=!first;field.placeholder=staff?'Kode 8 angka':'8-digit code'
  form.onsubmit=async e=>{
   e.preventDefault();b.disabled=true
   try{await post('pair',{code:field.value.trim()});location.reload()}
   catch{msg.textContent=staff?'Kode salah atau kedaluwarsa. Minta kode baru.':'Unable to connect. Check the device code and try again.';b.disabled=false;field.value=''}
  }
 }
 addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
})()
