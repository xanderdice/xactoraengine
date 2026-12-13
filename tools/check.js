import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
let count = 0;
function visit(p) {
    for (const e of readdirSync(p, { withFileTypes: true })) {
        const f = join(p, e.name);
        if (e.isDirectory())
            visit(f);
        else if (f.endsWith('.js')) {
            const r = spawnSync(process.execPath, ['--check', f], { stdio: 'inherit' });
            if (r.status !== 0)
                process.exit(1);
            count++;
        }
    }
}
for (const d of ['src', 'editor', 'tools', 'tests', 'lab', 'examples', 'game'])
    visit(d);
console.log(`${count} JavaScript files syntax checked`);
