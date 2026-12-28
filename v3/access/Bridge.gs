// Only packaged into a dedicated API version of the existing V3 Field Test project.
// No HTML responses, Google client calls, or shared browser credentials.
let websiteRole_='';
function doGet(){return v2Json_({accepted:false})}
function webPrincipal_(){
 return websiteRole_==='manager'?V2_OWNER_EMAIL:Session.getActiveUser().getEmail()
}
function siteRequest_(e){
 const raw=e?.postData?.contents
 if(!V3_FIELD||!raw||raw.length>280000||Session.getEffectiveUser().getEmail()!==V2_OWNER_EMAIL)throw Error('Denied')
 const {data,mac,registration}=JSON.parse(raw)
 if(typeof data!=='string'||typeof mac!=='string'||!/^[a-f0-9]{64}$/.test(mac))throw Error('Denied')
 const {role,at,nonce,method,arg}=JSON.parse(data)
 if(!['staff','manager'].includes(role)||!Number.isSafeInteger(at)||Math.abs(Date.now()-at)>60000||typeof nonce!=='string'||!/^[a-f0-9]{64}$/.test(nonce))throw Error('Denied')
 const props=PropertiesService.getScriptProperties(),keyName='FT_SITE_'+role.toUpperCase()
 const stored=props.getProperty(keyName)
 if(!stored && method!=='verifySite')throw Error('Not configured')
 const secret=stored||registration
 if(!stored && (typeof secret!=='string'||!/^[a-f0-9]{64}$/.test(secret)||v2Hash_(secret)!==SITE_PINS_[role]))throw Error('Invalid registration')
 if(!/^[a-f0-9]{64}$/.test(secret))throw Error('Not configured')
 const expected=Utilities.computeHmacSha256Signature(data,secret,Utilities.Charset.UTF_8)
 let diff=0
 for(let i=0;i<32;i++)diff|=(expected[i]&255)^parseInt(mac.slice(i*2,i*2+2),16)
 if(diff!==0)throw Error('Denied')
 const lock=LockService.getScriptLock();lock.waitLock(12000)
 try{
  if(!stored){
   const current=props.getProperty(keyName)
   if(current&&current!==secret)throw Error('Already configured')
   if(!current)props.setProperty(keyName,secret)
  }
  const replay=JSON.parse(props.getProperty('FT_NONCE_'+nonce[0])||'{}'),t=Date.now()
  if(replay[nonce]||Math.abs(t-at)>60000)throw Error('Replay')
  for(const n of Object.keys(replay))if(replay[n]<t)delete replay[n]
  replay[nonce]=at+60000
  props.setProperty('FT_NONCE_'+nonce[0],JSON.stringify(replay))
 }finally{lock.releaseLock()}
 websiteRole_=role
 try{
  if(method==='verifySite'){
   const check=v2Sheet_(v2Open_(),'Item Master')
   if(check.getParent().getId()!==V2_SPLIT_BOOK_IDS.inventory||check.getRange(1,1,1,1).getDisplayValues()[0][0]!=='Item Code')throw Error('Inventory mapping')
   return {connected:true,role}
  }
  if(role==='staff'){
   if(method!=='v2StaffApi'||!['stockChoices','itemLookup','stockIn','stockOut','dispatchChoices','dispatchLookup','dispatchBatchConfirm'].includes(arg?.action))throw Error('Denied')
   const {action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items}=arg
   const clean={action,staffId,requestId,itemCode,itemType,qty,supplierDoc,soNo,sjNo,evidenceUrl,items:items?.map(({itemCode,soLineId,qty})=>({itemCode,soLineId,qty})),overrideReservation:false}
   return v2StaffApi(clean)
  }
  v2AuthorizeOwner_()
  switch(method){
   case 'v3Dashboard':return v3Dashboard(arg===true)
   case 'v3View':return v3View(arg)
   case 'v2OwnerApi':return v2OwnerApi(arg)
   case 'refreshShadowReports':return refreshShadowReports()
   default:throw Error('Denied')
  }
 }finally{websiteRole_=''}
}
function doPost(e){
 try{return v2Json_({accepted:true,result:siteRequest_(e)})}
 catch(_){return v2Json_({accepted:false})}
}

const SITE_PINS_={manager:'MANAGER_DIGEST',staff:'STAFF_DIGEST'}
