import {startRegistration,startAuthentication} from '@simplewebauthn/browser';
const $=s=>document.querySelector(s),button=$('button'),code=$('input'),msg=$('output');
async function post(path,body={}){
 const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok)throw Error('Access unavailable');
 return r.json()
}
async function init(){
 const {staff,setup}=await post('mode');
 $('#title').textContent=staff?'Terminal Stok':'Management';
 $('#help').textContent=staff?'Masukkan kode sekali dari pemilik. Gunakan hanya di tablet staf.':setup?'Enter your private setup code to register your first management passkey.':'Use your passkey on a trusted personal device. This browser will remember you.';
 code.hidden=!(staff||setup);code.required=!code.hidden;
 if(staff){code.inputMode='numeric';code.placeholder='Kode sekali pakai';code.maxLength=8}
 button.textContent=staff?'Buka terminal':setup?'Register passkey':'Continue with passkey';button.disabled=false;
 $('form').onsubmit=async e=>{
  e.preventDefault();button.disabled=true;msg.textContent='';
  try{
   if(staff)await post('pair',{code:code.value});
   else{
    const optionsJSON=await post('begin',{code:code.value});
    const result=await (setup?startRegistration:startAuthentication)({optionsJSON});
    await post('finish',{result})
   }
   location.replace('/');
  }catch{msg.textContent=staff?'Kode tidak berlaku atau kedaluwarsa. Minta kode baru.':'Access was not completed. Check your passkey or setup code and try again.'}
  finally{button.disabled=false;code.value=''}
 }
}
init().catch(()=>msg.textContent='Connection unavailable. Reload to retry.')
