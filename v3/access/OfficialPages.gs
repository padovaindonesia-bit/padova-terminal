// Install in a new, independent Apps Script project with the Official workbook build.
function verifyOfficial(){
 v2AuthorizeOwner_()
 if(V3_FIELD!==false||Session.getEffectiveUser().getEmail()!==V2_OWNER_EMAIL)throw Error('Wrong environment')
 const books=v3Books_()
 const check=checkPadovaV2FourWorkbookPilot()
 if(!check.ok||check.checked!==30)throw Error(JSON.stringify(check.failures))
 const count=books.inventory.getSheetByName('Item Master').getLastRow()-1
 if(count<97)throw Error('Check catalog')
 const reports=refreshShadowReports()
 if(!reports.ok||!reports.message.startsWith('20 registers'))throw Error('Review reports')
 // Five-minute timer configured in the Apps Script Triggers panel.
 console.log(JSON.stringify({mappings:check.checked,items:count,reports:reports.message,zone:Session.getScriptTimeZone()}))
}
let websiteRole_=''
function webPrincipal_(){return websiteRole_==='public-management'?'PUBLIC MANAGEMENT':websiteRole_==='manager'?V2_OWNER_EMAIL:Session.getActiveUser().getEmail()}
function pagesLock_(fn){
 const l=LockService.getScriptLock();l.waitLock(10000)
 try{return fn(PropertiesService.getScriptProperties())}finally{l.releaseLock()}
}
function pagesInvite_(role){
 return pagesLock_(p=>{
  const code=String(parseInt(Utilities.getUuid().replace(/-/g,'').slice(0,12),16)%100000000).padStart(8,'0')
  p.setProperty('O27_INV_'+role,JSON.stringify({until:Date.now()+300000,hash:v2Hash_(role+code),tries:5}))
  return {code}
 })
}
function doGet(e){
 if(e?.parameter?.setup==='owner'&&V3_FIELD===false&&Session.getActiveUser().getEmail()===V2_OWNER_EMAIL){
  return ContentService.createTextOutput('PADOVA Management • '+pagesInvite_('manager').code+' • 5 min')
 }
 return v2Json_({app:'PADOVA-OFFICIAL-27',field:V3_FIELD})
}
function pagesRequest_(e){
 const raw=e?.postData?.contents
 if(V3_FIELD!==false||!raw||raw.length>280000||Session.getEffectiveUser().getEmail()!==V2_OWNER_EMAIL)throw Error()
 const {role,path,token,body:b}=JSON.parse(raw)
 // Anonymous Management is restricted to the business API. Device administration stays paired.
 if(role==='manager'&&path==='management'&&token===undefined){
  websiteRole_='public-management'
  try{return managementRequest_(b)}finally{websiteRole_=''}
 }
 if(!['staff','manager'].includes(role)||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error()
 const staff=role==='staff',id=v2Hash_(token),now=Date.now()
 const auth=pagesLock_(p=>{
  const devices=JSON.parse(p.getProperty('O27_DEVICES')||'[]').filter(d=>d.until>now)
  const save=list=>p.setProperty('O27_DEVICES',JSON.stringify(list))
  if(path==='pair'){
   const k='O27_INV_'+role,i=JSON.parse(p.getProperty(k)||'null')
   if(!i||i.until<now||i.tries<=0||devices.length>=24&&!staff)throw Error()
   if(typeof b.code!=='string'||!/^\d{8}$/.test(b.code)||v2Hash_(role+b.code)!==i.hash){
    i.tries--;p.setProperty(k,JSON.stringify(i));throw Error()
   }
   if(devices.some(d=>d.id===id)||staff&&devices.filter(d=>d.role==='staff').length>=5)throw Error()
   save([...devices,{id,role,created:now,until:now+86400000*(staff?180:90)}])
   p.deleteProperty(k)
   return {paired:true}
  }
  if(!devices.some(d=>d.id===id&&d.role===role))return {expired:true}
  if(path==='session')return {ok:true}
  if(path==='logout'){save(devices.filter(d=>d.id!==id));return {ok:true}}
  if(!staff&&path==='rename'){
   const d=devices.find(d=>d.role==='staff'&&d.id===b.id)
   if(!d||typeof b.name!=='string'||!b.name.trim()||b.name.length>40)throw Error()
   d.name=b.name.trim()
   save(devices)
   return {ok:true}
  }
  if(!staff&&path==='sessions')return devices.map(d=>({...d,me:d.id===id}))
  if(!staff&&path==='revoke'&&b.id!==id){save(devices.filter(d=>d.id!==b.id));return {ok:true}}
  return null
 })
 if(auth)return auth
 if(!staff&&path==='invite')return pagesInvite_(b.staff?'staff':'manager')
 if(path!=='rpc')throw Error()
 const {method,arg}=b
 websiteRole_=role
 try{
  if(role==='staff'){
   if(method!=='v2StaffApi'||!['stockChoices','itemLookup','stockIn','stockOut','dispatchChoices','dispatchLookup','dispatchBatchConfirm'].includes(arg?.action))throw Error('Denied')
   const {action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items}=arg
   const clean={action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items:items?.map(({itemCode,soLineId,qty})=>({itemCode,soLineId,qty})),overrideReservation:false}
   return v2StaffApi(clean)
  }
  return managementRequest_(b)
 }finally{websiteRole_=''}
}
function managementRequest_({method,arg}){
  v2AuthorizeOwner_()
  switch(method){
   case 'v3Dashboard':return v3Dashboard(arg===true)
   case 'v3View':return v3View(arg)
   case 'v2OwnerApi':return v2OwnerApi(arg)
   case 'refreshShadowReports':return refreshShadowReports()
   default:throw Error('Denied')
  }
}
function doPost(e){
 try{return v2Json_({accepted:true,result:pagesRequest_(e)})}
 catch(_){return v2Json_({accepted:false})}
}
