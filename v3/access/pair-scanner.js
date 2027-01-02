import jsQR from 'jsqr'

// Load the decoder only when the tablet needs pairing.
window.installPairScanner = (form,field,submit,status)=>{
 const tools=document.createElement('div')
 tools.innerHTML='<button type="button">Pindai QR</button><video hidden muted playsinline style="width:100%;max-height:38vh;margin-top:8px"></video><div role="status"></div>'
 form.before(tools)
 const [scan,video,info]=tools.children
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
 let active=false,generation=0,timer
 function stop(){
  generation++;active=false;clearTimeout(timer)
  video.srcObject?.getTracks().forEach(t=>t.stop())
  video.srcObject=null;video.hidden=true
  scan.textContent='Pindai QR';info.textContent=''
 }
 function failed(){
  stop();info.textContent='Kamera tidak tersedia. Izinkan akses kamera atau gunakan tombol angka.'
 }
 function read(id){
  if(id!==generation)return
  try{
   if(video.readyState>=2 && video.videoWidth){
    const scale=Math.min(1,800/Math.max(video.videoWidth,video.videoHeight))
    const w=canvas.width=Math.round(video.videoWidth*scale),h=canvas.height=Math.round(video.videoHeight*scale)
    ctx.drawImage(video,0,0,w,h)
    const qr=jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'})
    if(qr){
     const match=/^PADOVA-STAFF:([0-9]{8})$/.exec(qr.data)
     if(match){
      stop();field.value=match[1];status.textContent=''
      info.textContent='QR terbaca. Tekan Buka terminal untuk menghubungkan tablet ini.'
      submit.scrollIntoView({block:'nearest'})
      return
     }
     info.textContent='Gunakan QR aktivasi tablet PADOVA.'
    }
   }
   timer=setTimeout(()=>read(id),220)
  }catch{failed()}
 }
 scan.onclick=async()=>{
  if(active)return stop()
  if(submit.disabled)return
  active=true;const id=++generation
  scan.textContent='Tutup kamera';info.textContent='Izinkan akses kamera…'
  try{
   const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})
   if(id!==generation)return stream.getTracks().forEach(t=>t.stop())
   video.srcObject=stream;video.hidden=false
   stream.getVideoTracks()[0].onended=()=>{if(id===generation)failed()}
   await video.play()
   if(id!==generation)return
   info.textContent='Arahkan kamera ke QR di Device management.'
   read(id)
  }catch{if(id===generation)failed()}
 }
 form.addEventListener('submit',stop)
 field.addEventListener('input',stop)
 window.addEventListener('pagehide',stop)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
}
