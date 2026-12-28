async function padovaCall(path,body={}){
 const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(r.status===401){location.replace('/');throw Error('Session ended')}
 if(!r.ok)throw Error('Connection unavailable. Check the original request before retrying.');
 return r.json()
}
function runner(ok=()=>{},fail=()=>{}){
 return new Proxy({withSuccessHandler:f=>runner(f,fail),withFailureHandler:f=>runner(ok,f)},{
 get:(o,k)=>o[k]||((arg)=>padovaCall('rpc',{method:k,arg}).then(ok,fail))})
}
window.google={script:{run:runner()}};
addEventListener('DOMContentLoaded',()=>{
 const exit=document.createElement('button');exit.textContent='Sign out / Keluar';exit.style='display:block;margin:24px auto;padding:12px;color:#992c30;background:white;border:1px solid #ddd;border-radius:8px';
 exit.onclick=async()=>{await padovaCall('logout');location.replace('/')};document.body.append(exit);
});
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function deviceSetup(){
 const root=document.getElementById('tools');
 root.replaceChildren();
 const btn=document.createElement('button'),msg=document.createElement('p');
 btn.textContent='Connect a staff tablet';root.append(btn,msg);
 btn.onclick=async()=>{btn.disabled=true;try{const {code}=await padovaCall('invite');msg.textContent='Enter '+code+' on the staff tablet within 5 minutes. Single use.'}catch{msg.textContent='Unable to issue code.'}finally{btn.disabled=false}};
 for(const d of await padovaCall('sessions')){
  const line=document.createElement('p'),b=document.createElement('button');
  line.textContent=d.role+' · '+new Date(d.created).toLocaleString()+' ';
  b.textContent=d.me?'This device':'Revoke';b.disabled=d.me;
  b.onclick=async()=>{await padovaCall('revoke',{id:d.id});line.remove()};line.append(b);root.append(line)
 }
}
