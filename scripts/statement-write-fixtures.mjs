// Writes sample statement PDFs for manual testing: node scripts/statement-write-fixtures.mjs <dir>
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildStatementPdf} from './statement-fixture.mjs';
const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/statement-write-fixtures.mjs <output dir>');
const variants = {'clean': {}, 'missing-row': {dropRow: 20}, 'swapped-column': {swapRow: 10}, 'locked': {password: '123456'}};
for (const [name, opts] of Object.entries(variants)) writeFileSync(join(dir, `hdfc-sample-${name}.pdf`), buildStatementPdf(opts).bytes);
console.log('wrote', Object.keys(variants).length, 'files to', dir);
