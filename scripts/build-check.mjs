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

execSync('VITE_BRAIN_PROXY=1 SINGLE_FILE=1 npx vite build', { stdio: 'inherit' });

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
