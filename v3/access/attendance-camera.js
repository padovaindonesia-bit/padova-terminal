import jsQR from 'jsqr'
// Match the detector interface used by the existing employee-card scanner.
if(!window.BarcodeDetector){
 window.BarcodeDetector=class {
  constructor(){this.canvas=document.createElement('canvas')}
  async detect(video){
   if(!video.videoWidth)return []
   const scale=Math.min(1,960/video.videoWidth)
   const w=this.canvas.width=Math.round(video.videoWidth*scale),h=this.canvas.height=Math.round(video.videoHeight*scale)
   const ctx=this.canvas.getContext('2d',{willReadFrequently:true})
   ctx.drawImage(video,0,0,w,h)
   const qr=jsQR(ctx.getImageData(0,0,w,h).data,w,h)
   return qr?[{rawValue:qr.data}]:[]
  }
 }
}
