const fs = require('node:fs');
const assert = require('node:assert/strict');
function read(path) {
  const report = JSON.parse(fs.readFileSync(path,'utf8'));
  assert.ok(!report.error && report.metadata && report.vulnerabilities, 'Incomplete audit');
  const counts=report.metadata.vulnerabilities;
  for(const key of ['info','low','moderate','high','critical','total']) assert.ok(Number.isSafeInteger(counts[key]) && counts[key]>=0);
  assert.equal(counts.total,counts.info+counts.low+counts.moderate+counts.high+counts.critical);
  return report;
}
const before=read('/tmp/backup-audit-before.json');
const after=read('/tmp/backup-audit-after.json');
assert.equal(after.metadata.vulnerabilities.high+after.metadata.vulnerabilities.critical,0,'High or critical findings');
assert.ok(after.metadata.vulnerabilities.total<=before.metadata.vulnerabilities.total,'New dependency findings');
const levels=['info','low','moderate','high','critical'];
for(const [name,entry] of Object.entries(after.vulnerabilities)){
  assert.ok(before.vulnerabilities[name] && levels.indexOf(entry.severity)>=0 &&
    levels.indexOf(entry.severity)<=levels.indexOf(before.vulnerabilities[name].severity),'New or worsened finding');
}
console.log('Candidate dependency inventory accepted:',after.metadata.vulnerabilities);
