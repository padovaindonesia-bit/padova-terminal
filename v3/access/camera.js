import jsQR from 'jsqr'
const get=id=>document.getElementById(id)
const read=get('lookup'),input=get('itemCode'),btn=document.createElement('button'),box=document.createElement('div')
btn.textContent='Pindai QR barang';btn.type='button';btn.style='margin:10px 0;width:100%'
box.innerHTML='<video playsinline muted hidden style="max-width:100%;border-radius:12px"></video><div role="status"></div>'
input.parentElement.after(btn,box)
const video=box.firstChild,msg=box.lastChild,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
let camera,timer,epoch=0
function stop(){
 epoch++;clearTimeout(timer);camera?.getTracks().forEach(t=>t.stop());camera=null
 video.srcObject=null;video.hidden=true;btn.textContent='Pindai QR barang'
}
function scan(){
 if(!camera||read.disabled)return stop()
 if(video.readyState>=2&&video.videoWidth){
  const scale=Math.min(1,720/Math.max(video.videoWidth,video.videoHeight))
  const w=canvas.width=Math.round(video.videoWidth*scale),h=canvas.height=Math.round(video.videoHeight*scale)
  ctx.drawImage(video,0,0,w,h)
  const code=jsQR(ctx.getImageData(0,0,w,h).data,w,h)?.data.trim().toUpperCase()
  if(code){
   stop()
   if(!/^[A-Z0-9._/-]{1,64}$/.test(code)){msg.textContent='QR bukan kode barang. Ketik kode secara manual.';return}
   msg.textContent='Periksa nama barang sebelum mencatat stok.'
   input.value=code;read.click();return
  }
 }
 timer=setTimeout(scan,160)
}
btn.onclick=async()=>{
 if(camera){stop();return}
 if(read.disabled){msg.textContent='Selesaikan transaksi yang tertunda terlebih dahulu.';return}
 const n=++epoch;btn.disabled=true;msg.textContent=''
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}})
  if(n!==epoch)return stream.getTracks().forEach(t=>t.stop())
  camera=stream;video.hidden=false;video.srcObject=stream;await video.play()
  btn.textContent='Tutup kamera';scan()
 }catch{stop();msg.textContent='Kamera tidak tersedia. Izinkan akses kamera atau ketik kode barang.'}
 finally{btn.disabled=false}
}
addEventListener('pagehide',stop)
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
