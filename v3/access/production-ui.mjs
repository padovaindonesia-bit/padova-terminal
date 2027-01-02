// Run from v3/access after building official. The public clients contain no credentials.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
const id=process.argv[2]
if(!/^AKfy[\w-]{55,100}$/.test(id)||fs.readFileSync('pages-client.js','utf8').includes(id))throw Error('Provide an independent official deployment ID')
const read=f=>fs.readFileSync(f,'utf8')
const change=(f,s)=>fs.writeFileSync(f,s)
const tmp=['make.official.mjs','bundle.official.mjs','worker.official.mjs','pages.official.mjs','client.official.js']
try{
 change(tmp[0],read('make.mjs').replace('../field-dist/','../official-dist/').replace('V3_FIELD=true','V3_FIELD=false').replace('assert(source.includes(id))','assert(!source.includes(id))').replace('bundle.mjs',tmp[1]))
 execFileSync(process.execPath,[tmp[0]])
 change(tmp[2],read('worker.mjs').replace('bundle.mjs',tmp[1]))
 change(tmp[3],read('pages-build.mjs').replace('bundle.mjs',tmp[1]).replace('worker.mjs',tmp[2]).replace('pages-client.js',tmp[4]))
 change(tmp[4],read('pages-client.js').replace(/AKfy[\w-]+/,id).replace('padova:field:gh3:','padova:official27:').replace('after signing into your private site','in the Management Terminal'))
 execFileSync(process.execPath,[tmp[3]])
 for(const dir of ['management','staff']){
  const entry=dir+'/index.html',client=dir+'/app.js'
  const clean=s=>s.replace('Use the first day of the field test.','Use the opening date for your records.').replaceAll('FIELD TEST','OFFICIAL').replaceAll('PRE-LAUNCH','OFFICIAL')
   .replaceAll(' · TEST sandbox','').replaceAll(' This is the separate sandbox.','').replaceAll('di sandbox','di sistem').replace('Buka halaman ini melalui Apps Script test deployment.','Muat ulang halaman ini.')
   .replace(/<b>Testing limitation:<\/b>.*?<\/div>/,'Review the invoice before sending. This PDF is not a tax invoice.<\/div>')
   .replace('. TEST ONLY — do not send to real customers.','. Review before sending.').replace('<b>TEST ONLY.</b> ','').replaceAll('TEST ONLY — NOT LIVE','OFFICIAL').replaceAll('TEST ONLY','OFFICIAL')
   .replaceAll('padova-gh3-','padova-official27-').replaceAll('fieldViews','officialViews')
  const out=clean(read(client))
  if(!out.includes(id)||/field test|test only|ft27|sandbox|pre-launch|chatgpt\.site/i.test(out))throw Error('Environment check failed')
  change(client,out)
  const landing=dir==='management'?read(entry).replace(/<main>.*?<\/main>/,'<main><small>OFFICIAL SYSTEMS</small><h1>Management Terminal</h1>Opening dashboard…</main>'):read(entry)
  change(entry,clean(landing).replace('TERMINAL · OFFICIAL','OFFICIAL SYSTEMS').replace('./app.js',dir==='management'?'./app.js?release=official27-12':'./app.js?release=official27-5'))
 }
}finally{for(const p of tmp)fs.rmSync(p,{force:true})}
