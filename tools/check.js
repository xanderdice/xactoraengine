import { existsSync, readdirSync } from 'node:fs';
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
// Optional runtime/example directories are checked when present in the checkout.
for (const d of ['src', 'editor', 'tools', 'tests', 'lab', 'game', 'examples', 'projects']) {
    if (existsSync(d)) visit(d);
}
console.log(`${count} JavaScript files syntax checked`);
