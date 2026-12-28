import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const src=fs.readFileSync('../field-Code.gs','utf8')
assert(src.startsWith('const V3_FIELD=true;'))
const fields=JSON.parse(fs.readFileSync('../field.json'))
for(const id of Object.values(fields))assert(src.includes(id))
const code=src.split('function v3Template_(')[0]
 .replace(/function v2ShadowTemplate_[\s\S]*?(?=function v2StaffApi\()/,'')
 .replaceAll('Session.getActiveUser().getEmail()', 'webPrincipal_()')
 .replace('v2AuthorizeStaff_(body.deviceToken);',"if(websiteRole_!=='staff')v2AuthorizeStaff_(body.deviceToken);")
 + '\n'+fs.readFileSync('Bridge.gs','utf8')
for(const name of ['doPost','doGet','v2StaffApi','v2OwnerApi'])assert.equal(code.split('function '+name+'(').length,2)
assert(!code.includes('HtmlService.createTemplate'))
new vm.Script(code)
// Only SHA-256 fingerprints, never the underlying service credentials.
const pins=process.argv.slice(2)
if(pins.length)assert(pins.length===2&&pins.every(k=>/^[a-f0-9]{64}$/.test(k))&&pins[0]!==pins[1])
fs.writeFileSync('website-Code.gs',pins.length?code.replace('MANAGER_DIGEST',pins[0]).replace('STAFF_DIGEST',pins[1]):code)
