// Build, then prove the output against the last deployed artifact.
// Why: on Dec 28 the source was never saved and the shipped build could not be
// reproduced from it. Nobody noticed because nothing forced anyone to look.
// This runs on every build and refuses to call it a success when the bytes differ.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

const ARTIFACT = 'dist-single/index.html';
const RECORD = 'ARTIFACT-LAST-DEPLOYED.txt';

const record = Object.fromEntries(
  readFileSync(RECORD, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  }),
);

// Strings that only exist in src/. If they are not in the output, the build did
// not compile the source: it re-inlined an older bundle. That is what happened
// on Dec 28, when the root index.html had been overwritten with the built app
// and every build reported "5 modules transformed" while shipping the old app.
const SENTINELS = ['Rigid-body physics', 'Hexapod H6', 'Say where to go'];

execSync('VITE_BRAIN_PROXY=1 SINGLE_FILE=1 npx vite build', { stdio: 'inherit' });

const built = readFileSync(ARTIFACT, 'utf8');
const missing = SENTINELS.filter((s) => !built.includes(s));
if (missing.length) {
  console.log('');
  console.log('FAKE BUILD: the output does not contain ' + JSON.stringify(missing) + '.');
  console.log('  Those strings are in src/, so this build did not compile the source.');
  console.log('  Check that the repo-root index.html is the Vite entry page and not');
  console.log('  a copy of the built app.');
  process.exit(1);
}
console.log('sentinel check: the output contains source-only strings, so it was built from src/.');

const bytes = readFileSync(ARTIFACT);
const sha = createHash('sha256').update(bytes).digest('hex');
const size = statSync(ARTIFACT).size;

console.log('');
console.log(`built   ${ARTIFACT}`);
console.log(`  bytes ${size}`);
console.log(`  sha   ${sha}`);
console.log(`recorded (${record.deployed_commit}): ${record.bytes} bytes, ${record.sha256}`);

if (String(size) === record.bytes && sha === record.sha256) {
  console.log('MATCH: this build is byte-for-byte the deployed artifact.');
  process.exit(0);
}

console.log('');
console.log('MISMATCH: this build is NOT the deployed artifact.');
console.log(`  size difference ${size - Number(record.bytes)} bytes`);
console.log('  The live site is untouched. Either the source changed on purpose');
console.log('  (then say so, deploy, and update ' + RECORD + ') or the source has');
console.log('  drifted from what is live (then stop and find out why).');
process.exit(1);
