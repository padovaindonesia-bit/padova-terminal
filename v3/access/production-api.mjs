import {receiving} from "./receive-api.mjs"
import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const src=fs.readFileSync('../official-Code.gs','utf8')
assert(src.startsWith('const V3_FIELD=false;'))
const fields=JSON.parse(fs.readFileSync('../field.json'))
for(const id of Object.values(fields))assert(!src.includes(id))
const code=src.split('function v3Template_(')[0]
 .replace('TEST ONLY — NOT A COMMERCIAL TAX INVOICE','BUKAN FAKTUR PAJAK').replace('Dokumen ini adalah prototipe pengujian, bukan faktur pajak.','Dokumen ini bukan faktur pajak.').replaceAll('V2 pilot','PADOVA').replaceAll('V2 STAGING','PADOVA')
 .replace(/function v2ShadowTemplate_[\s\S]*?(?=function v2StaffApi\()/,'')
 .replaceAll('Session.getActiveUser().getEmail()', 'webPrincipal_()')
 .replace('v2AuthorizeStaff_(body.deviceToken);',"if(websiteRole_!=='staff')v2AuthorizeStaff_(body.deviceToken);")
 .replace('function v2AuthorizeOwner_(){', "function v2AuthorizeOwner_(){\n  if(websiteRole_==='public-management')return;")
 .replaceAll("'OWNER'", "(websiteRole_==='public-management'?'PUBLIC MANAGEMENT':'OWNER')")
 .replaceAll('actor:V2_OWNER_EMAIL','actor:webPrincipal_()')
 .replaceAll(',V2_OWNER_EMAIL,',',webPrincipal_(),').replaceAll(',V2_OWNER_EMAIL]',',webPrincipal_()]')
 + '\n'+fs.readFileSync('OfficialPages.gs','utf8')
for(const name of ['doPost','doGet','v2StaffApi','v2OwnerApi'])assert.equal(code.split('function '+name+'(').length,2)
assert(!code.includes('HtmlService.createTemplate'))
new vm.Script(receiving(code))
fs.writeFileSync('production-Code.gs',receiving(code))
