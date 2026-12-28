// Two worker origins, same private D1 database. No credentials in generated config.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const [, , subdomain,db]=process.argv;
assert(/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(subdomain||''),'Provide workers.dev subdomain');
assert(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(db||''),'Provide D1 database UUID');
for(const role of ['manager','staff']){
 const config=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replaceAll('REPLACE.workers.dev',subdomain+'.workers.dev'));
 config.vars.ROLE=role;
 config.name=new URL(role==='staff'?config.vars.STAFF:config.vars.MANAGER).hostname.split('.')[0];
 config.d1_databases[0].database_id=db;
 fs.writeFileSync(role+'.local.json',JSON.stringify(config,null,2))
}
