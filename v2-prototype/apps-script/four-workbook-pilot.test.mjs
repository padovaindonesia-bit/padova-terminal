/**
 * Run locally from the repository:
 *
 *   node v2-prototype/apps-script/four-workbook-pilot.test.mjs
 *
 * This uses NO Google account, no browser, no network and no real Sheets.
 * It loads the same five Apps Script modules that will be deployed to a
 * separate owner-only Apps Script test project. The fixture simulates four
 * independent workbooks with irreversible write failures injected at the
 * cross-workbook boundaries, then tests safe same-request retries.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const moduleNames = [
  'PADOVA_V2_Inventory_Staging.gs',
  'PADOVA_V2_Payments_Staging.gs',
  'PADOVA_V2_Invoices_Staging.gs',
  'PADOVA_V2_Finance_Staging.gs',
  'PADOVA_V2_Supplier_AP_Staging.gs',
  'PADOVA_V2_Pilot_Audit_Staging.gs'
];
const source = moduleNames
  .map(name => fs.readFileSync(new URL('./' + name, import.meta.url), 'utf8'))
  .join('\n;\n');
const fixture = fs.readFileSync(
  new URL('./four-workbook-pilot.fixture.js', import.meta.url), 'utf8');
const context = vm.createContext({});
vm.runInContext(fixture, context, { filename: 'four-workbook-pilot.fixture.js' });
const results = context.runPadovaFourWorkbookPilot(source);

assert.equal(results.ok, true);
assert.equal(results.registeredTabs, 30);
assert.equal(results.invoiceCount, 6); // Six distinct completed fictional orders in the expanded fixture.
assert.equal(results.cashEntries, 36); // Includes linked exceptions, bank transfer, expense split, settlement and reversal.
assert.equal(results.finishedStock, 2); // After the additional multi-item partial and batch deliveries.
assert.equal(results.originalReceivable, 120000);
assert.equal(results.supplierOutstanding, 400000);
assert.ok(results.testCases.includes('one SJ with multiple items, interrupted stock write recovery and tamper protection'));
assert.ok(results.testCases.includes('two multi-item partial SJs trigger invoice only after final delivery'));
assert.ok(results.testCases.includes('same-SKU custom-size SO lines, partial shipment, final invoice and combined-stock guard'));
assert.ok(results.testCases.includes('adding a second size to an existing SO retains the original line'));
assert.ok(results.testCases.includes('owner dashboard routing and access restriction'));

console.log('PASS — PADOVA V2 four-workbook split pilot');
for (const scenario of results.testCases) console.log(' - ' + scenario);
console.log('No Google Sheet was accessed or modified.');
