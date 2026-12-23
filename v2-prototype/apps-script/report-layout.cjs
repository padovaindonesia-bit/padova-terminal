// Additive, per-workbook Sheets batchUpdate. No data from transactions in the template.
module.exports=function layout(schema,book,original){
 const tabs=schema.filter(r=>r.book===book),req=[];
 const rgb=h=>Object.fromEntries(['red','green','blue'].map((k,i)=>[k,parseInt(h.slice(i*2,i*2+2),16)/255]));
 const red=rgb('c94140'),dark=rgb('25242a'),white=rgb('ffffff'),cream=rgb('faf8f6'),gold=rgb('ffe495'),grey=rgb('f2eeea');
 const col=n=>n<26?String.fromCharCode(65+n):'A'+String.fromCharCode(65+n-26);
 const money={type:'NUMBER',pattern:'"Rp " #,##0;[Red]("Rp " #,##0);"-"'};
 const value=v=>typeof v==='string'&&v.startsWith('=')?{formulaValue:v}:{stringValue:v};
 const cells=(sheetId,rowIndex,columnIndex,a)=>req.push({updateCells:{start:{sheetId,rowIndex,columnIndex},rows:a.map(row=>({values:row.map(v=>({userEnteredValue:value(v)}))})),fields:'userEnteredValue'}});
 const protect=(sheetId,description,unprotectedRanges=[])=>req.push({addProtectedRange:{protectedRange:{range:{sheetId},description,warningOnly:true,unprotectedRanges}}});
 for(const t of original)if(t.title!=='Overview')protect(t.sheetId,'PADOVA · source data · use the application');
 if(['finance','inventory'].includes(book)){
   const log=book==='finance',sheetId=log?2623199:2623198;
   req.push({addSheet:{properties:{sheetId,title:log?'Management Events':'Stock Minimums',hidden:log,gridProperties:{frozenRowCount:1,columnCount:3,rowCount:500}}}});
   cells(sheetId,0,0,[log?['Event ID','Request hash','Decision JSON']:['Item code','Minimum','Owner note']]);
   if(log)protect(sheetId,'Owner audit log');
 }
 for(const r of [...tabs].reverse()){
   const sheetId=r.id,n=r.cols.length;
   req.push({addSheet:{properties:{sheetId,title:r.title,index:0,tabColor:red,gridProperties:{rowCount:600,columnCount:22+n,frozenRowCount:5,frozenColumnCount:1,hideGridlines:true}}}});
 }
 for(const r of tabs){
   const {id:sheetId,title,cols,dateIndex}=r,n=cols.length,j=sheetId-2623101,compare=dateIndex===-2;
   const range=(startRowIndex,endRowIndex,startColumnIndex,endColumnIndex)=>({sheetId,startRowIndex,endRowIndex,startColumnIndex,endColumnIndex});
   const fmt=(range,userEnteredFormat)=>req.push({repeatCell:{range,cell:{userEnteredFormat},fields:Object.keys(userEnteredFormat).map(k=>'userEnteredFormat.'+k).join(',')}});
   const dim=(dimension,startIndex,endIndex,properties)=>req.push({updateDimensionProperties:{range:{sheetId,dimension,startIndex,endIndex},properties,fields:Object.keys(properties).join(',')}});
   const merge=(i,c,end)=>req.push({mergeCells:{range:range(i,i+1,c,end),mergeType:'MERGE_ALL'}});
   const font=(foregroundColor,bold=false,fontSize=10)=>({foregroundColor,bold,fontSize,fontFamily:'Arial'});
   dim('COLUMNS',n,22+n,{hiddenByUser:true});dim('ROWS',0,600,{pixelSize:32});dim('ROWS',0,1,{pixelSize:41});dim('ROWS',4,5,{pixelSize:43});
   fmt(range(0,undefined,0,n),{verticalAlignment:'MIDDLE',textFormat:font(dark),wrapStrategy:'CLIP',backgroundColor:white});
   for(const [i,bg,fg,size] of [[0,red,white,12],[1,cream,red,9],[2,grey,dark,10],[3,white,dark,10],[4,dark,white,10]])
     fmt(range(i,i+1,0,n),{backgroundColor:bg,textFormat:font(fg,true,size),wrapStrategy:i===4?'WRAP':'CLIP'});
   merge(0,1,4);merge(0,4,n);merge(2,4,Math.min(n,8));
   cells(sheetId,0,0,[['  PADOVA','  '+title.toUpperCase()+'    /    SHADOW','','','Preparing register…']]);
   const adjacent=tabs.filter(t=>t!==r).sort((a,b)=>[14,16,12,13].includes(j)?([14,12,13,16].includes(b.id-2623101)?1:0)-([14,12,13,16].includes(a.id-2623101)?1:0):0);
   cells(sheetId,1,0,[adjacent.slice(0,n).map(t=>'=HYPERLINK("#gid='+t.id+'","'+t.title+'")')]);
   cells(sheetId,2,0,[[compare?' Previous':dateIndex<0?' Scope':' Period',compare?'2026-11':dateIndex<0?'All dates':'All','',compare?' Current':' Search',compare?'2026-12':'']]);
   const free=[];
   for(const i of dateIndex<0&&!compare?[4]:[1,4]){
     const area=range(2,3,i,i+1);free.push(area);fmt(area,{backgroundColor:gold,numberFormat:{type:'TEXT',pattern:'@'}});
     if(i===1||compare){
       const values=[...(compare?[]:['All']),...Array.from({length:72},(_,m)=>(2025+Math.floor(m/12))+'-'+String(m%12+1).padStart(2,'0'))].map(userEnteredValue=>({userEnteredValue}));
       req.push({setDataValidation:{range:area,rule:{condition:{type:'ONE_OF_LIST',values},strict:false,showCustomUi:true}}});
     }
   }
   protect(sheetId,'PADOVA · managed register · edit gold cells only',free);
   const band=(formula,backgroundColor,foregroundColor,bold=false)=>req.push({addConditionalFormatRule:{index:0,rule:{ranges:[range(5,undefined,0,n)],booleanRule:{condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:formula}]},format:{backgroundColor,textFormat:{foregroundColor,bold}}}}}});
   band('=ISEVEN(ROW())',cream,dark);
   for(const [pattern,bg,fg] of [['^(OK|Matched|Paid|Delivered|Within limit)$','e1f4e8','166441'],['^(Pending|Partial|Review|Low stock|New|Deferred|Extra review|Empty)','fff1cf','965308'],['^(Shortage|Overdue|Over limit|Override required)','ffe5e3','ad2927']])
     band('=REGEXMATCH(TO_TEXT(A6),"(?i)'+pattern+'")',rgb(bg),rgb(fg),true);
   cols.forEach((s,i)=>{
     const isMoney=/^(Unit price|Adjustment|Line total|Order total|Deposit|Paid|Remaining|Previous|Change|Latest price|Unit cost|Invoice total|Money in|Money out|Running balance|Running movement|Verified opening|External in|External out|Net transfers|Adjustments|Net movement|Closing balance|Amount|Receipt total|Current|System|Counted|Difference|Limit|Allowance|Deduction|Requested|Projected|Company before|Company after|Next deduction|Final deduction|Principal after)$/.test(s)||j===18&&i===2;
     let width=/^(Description and search terms)$/.test(s)?540:/^(Description|Reference|Product|Item|Material|Classification|Group|Category|Order notes|Notes|Reason|Transaction type|Delivery dates × qty|Treatment)$/.test(s)?238:/^(Customer|Supplier|Staff|Account|Specification|Expense no|Supplier invoice)$/.test(s)?185:isMoney?148:/^(Qty|In|Out|Unit|Code|Opening|Ordered|Delivered|Available|Reserved|On hand|Minimum)$/.test(s)?87:132;
     dim('COLUMNS',i,i+1,{pixelSize:Math.max(width,[148,176,151,128,140][i]||0)});
     if(isMoney||s==='Change %')fmt(range(5,undefined,i,i+1),{horizontalAlignment:'RIGHT',numberFormat:isMoney?money:{type:'PERCENT',pattern:'0.0%;[Red]-0.0%;0%'}});
   });
   const summary=['Lines','Order total','Lines','Prices','Lines','Outstanding','Lines','Shortages','Movements','Reservations','External in','Net movement','Business','Personal total','Allocations','Entries','Change','Checks','Outstanding','Events'][j];
   const calc=['','SUM(D6:D)','','','','SUM(G6:G)','','COUNTIF(L6:L,"Shortage")','','','SUMIF(J6:J,"External",F6:F)','SUM(H6:H)','SUM(G6:G)','SUM(G6:G)','','','SUM(E6:E)','','SUM(C6:C)',''][j];
   let totals=[' '+summary,'='+(calc||'COUNTIF(A6:A,"?*")')];
   if(calc&&j!==7)fmt(range(3,4,1,2),{numberFormat:money});
   if(j===10)totals.push('External out','=SUMIF(J6:J,"External",G6:G)','Net','=SUM(F6:F)-SUM(G6:G)');
   if(j===13)for(const who of ['Household','Owner','Manager'])totals.push(who,'=SUMIF(D6:D,"'+who+'",G6:G)');
   if([10,13].includes(j))for(let c=3;c<totals.length;c+=2)fmt(range(3,4,c,c+1),{numberFormat:money});
   if([12,14,16].includes(j)){merge(3,2,7);totals.push('  Open Receipt Detail and search an expense number or category.')}
   cells(sheetId,3,0,[totals,cols]);
   const ok='U6:U<>""',month=col(20+n),search=col(21+n),last=col(19+n);
   if(!compare){
     const period=dateIndex<0?'':',IF(B3="All",'+ok+','+month+'6:'+month+'=B3)';
     cells(sheetId,5,0,[['=IFNA(FILTER(U6:'+last+','+ok+period+',IF(E3="",'+ok+',ISNUMBER(FIND(LOWER(SUBSTITUTE(TO_TEXT(E3)," ","")),'+search+'6:'+search+')))),"")']]);
   }else{
     const sum=(name,period)=>"SUMIFS('"+name+"'!AA$6:AA,'"+name+"'!Y$6:Y,A6,'"+name+"'!AH$6:AH,"+period+")";
     cells(sheetId,5,0,[['=ARRAYFORMULA(U6:V)']]);
     const expressions=['$B$3','$E$3'].map(p=>sum('Business Expenses',p)+'+'+sum('Personal & Household',p)).concat(['D6-C6','IF(C6=0,"",E6/ABS(C6))','IF(C6=0,IF(D6>0,"New",IF(D6<0,"Credit","")),IF(E6=0,"Stable",IF(E6>0,"Up","Down")))']);
     expressions.forEach((expr,i)=>req.push({repeatCell:{range:range(5,600,2+i,3+i),cell:{userEnteredValue:value('=IF(A6="","",'+expr+')')},fields:'userEnteredValue'}}));
   }
 }
 return req;
};
