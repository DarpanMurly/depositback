import fs from 'node:fs';
import path from 'node:path';
const rulesDir = path.resolve(process.cwd(), 'server/rules');
const files = fs.readdirSync(rulesDir).filter((f) => f.endsWith('.json'));
for (const f of files) {
  const data = JSON.parse(fs.readFileSync(path.join(rulesDir, f), 'utf8'));
  console.log(`[WATCHDOG OK] ${f} | version=${data.rulesVersion} | reviewed=${data.lastReviewedAt}`);
}
