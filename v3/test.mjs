// Run the bundled field image and inherited failure scenarios only in a local VM.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const d='v3/field-checks/',root='v2-prototype/apps-script/';
const read=n=>fs.readFileSync(n,'utf8');
for(const n of ['phase1.test.mjs','four-workbook-pilot.test.mjs']){
 fs.writeFileSync(d+n,read(root+n).replaceAll('-V2-','-V3-'));
 execFileSync(process.execPath,[d+n],{stdio:'inherit'});
}
let harness=read(d+'phase2b.test.mjs').replace('vm.createContext({})','vm.createContext({console})').split('run(()=>{')[0];
const extra=read('v3/src/acceptance.js');
fs.writeFileSync(d+'terminal.test.mjs',harness+extra);
execFileSync(process.execPath,[d+'terminal.test.mjs'],{stdio:'inherit'});
const packed=read('v3/field-Code.gs'),ctx=vm.createContext({HtmlService:{createTemplate:s=>s}});
vm.runInContext(packed,ctx);
for(const name of fs.readdirSync('v3/field-dist').filter(n=>n.endsWith('.html'))){
 const html=ctx.v3Template_(name.slice(0,-5));assert.equal(html,read('v3/field-dist/'+name));
 assert(!/Demo day|Fictional example|offline preview|padova-v3-|padova-v2-|PRE-LAUNCH/.test(html),name);
 assert(html.includes('FIELD TEST'),name);
}
assert(!packed.includes('setupPadovaV2Staging('));
assert(!packed.includes('DEMO-CASH'));
console.log('Compiled templates and separation OK');
