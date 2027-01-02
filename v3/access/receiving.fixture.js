 const stock=()=>send({action:'itemLookup',itemCode:b.itemCode}).stockAfter
 const state=()=>manage({action:'snapshot'})
 const buy=(invoice,receive,qty=10)=>({action:'receivePurchase',invoice,requestId:'req'+invoice,invoiceDate:'2027-01-02',supplier:'Fixture',lines:[{lineId:'l'+invoice,itemCode:b.itemCode,supplierQty:150,supplierUnit:'kg',stockQty:qty,stockUnit:'ball',unitCost:22000,receive,expectedLeft:qty,reviewed:state().receipts.map(r=>r.id)}]})
 const ok=x=>{const r=manage(x);must(r.ok,JSON.stringify(r));return r.purchaseId}
 const check=id=>state().purchases.find(x=>x.id===id)
 const full=buy('A','full'),aid=ok(full)
 must(ok(full)===aid&&stock()===13&&check(aid).matchedQty===10&&check(aid).invoiceAmount===3300000,'full and retry')
 must(!send({...b,requestId:'after',supplierDoc:'A',qty:10}).ok&&stock()===13,'later staff duplicate')
 const opening=buy('B','opening'),bid=ok(opening)
 must(check(bid).matchedQty===10&&stock()===13,'opening')
 must(ok({...opening,requestId:'editB',purchaseId:bid,revision:1,lines:[{...opening.lines[0],receive:'wait'}]})===bid&&check(bid).matchedQty===10&&stock()===13,'opening edit')
 const partial=buy('C','partial');partial.lines[0].receiveQty=4
 const cid=ok(partial)
 must(check(cid).matchedQty===4&&stock()===17,'partial')
 ok({...partial,requestId:'editC',purchaseId:cid,revision:1,lines:[{...partial.lines[0],receive:'full',expectedLeft:6}]})
 must(check(cid).matchedQty===10&&stock()===23,'remainder')
 must(check(ok(buy('D','wait'))).matchedQty===0&&stock()===23,'pending')
 must(check(ok(buy('TEST-REF','wait',4))).matchedQty===4&&stock()===23,'staff first')
 const stale=buy('E','full')
 must(send({...b,supplierDoc:'E',requestId:'staffE'}).ok&&!manage(stale).ok&&stock()===27,'race')
 const z=buy('Z','full'),sh=v2Sheet_(ss,'Stock Movements'),append=sh.appendRow
 sh.appendRow=function(row){append.call(sh,row);throw Error('interrupted')}
 must(!manage(z).ok&&v2Pending_(),'interrupt')
 sh.appendRow=append
 must(check(ok(z)).matchedQty===10&&stock()===37&&!v2Pending_(),'recovery')
 console.log('Management receiving tests passed')
