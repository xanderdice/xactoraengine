import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

test('static server canonicalizes directory URLs and serves relative editor assets', { timeout: 15000 }, async t => {
    const probe = createServer();
    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const port = probe.address().port;
    await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
    const child = spawn(process.execPath, [fileURLToPath(new URL('../tools/server.js', import.meta.url))], {
        env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe']
    });
    const exited = once(child, 'exit');
    t.after(async () => {
        if (child.exitCode === null && child.signalCode === null) child.kill();
        await exited;
    });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    await new Promise((resolve, reject) => {
        let output = '';
        child.on('error', reject);
        child.on('exit', code => reject(new Error(`Server exited (${code}): ${stderr}`)));
        child.stdout.on('data', chunk => {
            output += chunk;
            if (output.includes(`http://127.0.0.1:${port}/`)) resolve();
        });
    });
    const base = `http://127.0.0.1:${port}`;
    for (const [path, location] of [['/editor', '/editor/'], ['/editor?test=1&mode=dev', '/editor/?test=1&mode=dev'], ['/examples', '/editor/audits/'], ['/editor/audits','/editor/audits/']]) {
        const response = await fetch(base + path, { redirect: 'manual' });
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('location'), location);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        await response.text();
    }
    for (const path of ['/editor', '/editor/', '/editor/index.html']) {
        const page = await fetch(base + path);
        assert.equal(page.status, 200);
        const html = await page.text();
        assert.match(html, /Xactora Engine/);
        for (const [pattern, mime] of [[/href="(style\.css)"/, /^text\/css/], [/src="(main\.js)"/, /^text\/javascript/]]) {
            const asset = await fetch(new URL(html.match(pattern)[1], page.url));
            assert.equal(asset.status, 200);
            assert.match(asset.headers.get('content-type'), mime);
            assert.ok((await asset.text()).length > 0);
        }
        const module = await fetch(new URL('../src/engine.js', page.url));
        assert.equal(module.status, 200);
        await module.text();
    }
    const classic = await fetch(base+'/src/xactoraengine.global.js');
    assert.equal(classic.status,200);assert.match(classic.headers.get('content-type'),/^text\/javascript/);
    const classicSource=await classic.text();assert.match(classicSource,/import\('\.\/engine\.js'\)/);
    const target=await fetch(new URL('./engine.js',classic.url));assert.equal(target.status,200);assert.match(target.headers.get('content-type'),/^text\/javascript/);await target.text();
    const readme=await (await fetch(base+'/README.md')).text();assert.match(readme,/<img src="editor\/xactoraengine\.webp"/);
    const logo=await fetch(base+'/editor/xactoraengine.webp');assert.equal(logo.headers.get('content-type'),'image/webp');const bytes=Buffer.from(await logo.arrayBuffer());assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
    const icon=await fetch(base+'/favicon.ico');assert.equal(icon.status,200);assert.equal(icon.headers.get('content-type'),'image/webp');assert.deepEqual(Buffer.from(await icon.arrayBuffer()),bytes);
    const root = await fetch(base + '/?scene=lighting', { redirect: 'manual' });
    assert.equal(root.status, 302);
    assert.equal(root.headers.get('location'), '/editor/audits/index.html?scene=lighting');
    await root.text();
    const home=await fetch(base+'/',{redirect:'manual'});assert.equal(home.headers.get('location'),'/editor/');await home.text();
    const oldAudit=await fetch(base+'/examples/audio-smoke.html');assert.equal(oldAudit.status,200);assert.ok(oldAudit.url.endsWith('/editor/audits/audio-smoke.html'));await oldAudit.text();
    assert.equal((await fetch(base+'/editor/no-such-settings.json')).status,404);
    const denied=await fetch(base+'/__editor/project',{method:'POST',headers:{Origin:'http://127.0.0.1:1','X-WebGPU-Editor':'1','Content-Type':'application/json'},body:JSON.stringify({op:'defaultBase',data:{}})});assert.equal(denied.status,403);assert.equal(denied.headers.get('access-control-allow-origin'),null);
    const missing = await fetch(base + '/not-found');
    assert.equal(missing.status, 404);
    await missing.text();
});
