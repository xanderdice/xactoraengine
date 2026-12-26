> **Historical audit:** This document records the state at its original version; it is not the current 0.10.127 runtime contract. See README.md and src/manual.md for current behavior.

# Maintenance audit — 0.10.69

## Evidence and limits

- `npm run check`: PASS, 355 JavaScript files.
- Focused sequential Node tests (`worker-scene`, `texture-transfer`, `glb-compatibility`, `native-textures`, `cooperative-work`): 83/83 PASS.
- Full Node suite: not certified in this environment. Both default-concurrency and sequential attempts stopped making useful progress near the game-export tests, at approximately test 321 and test 315 respectively. The supplied 0.10.68 native development report independently recorded 1090/1090 PASS on the operator's machine. Do not extrapolate that report to 0.10.69.
- Physical GPU, CPU, RAM, VRAM and low-end phone measurements were not run on 0.10.69. No performance gain is claimed.

## Asynchronous ownership

- `src/assets/glb.js`: `renderer.assetTask` serializes preparation; the initiating caller receives rejection, later callers wait for the slot and re-check cancellation. `finally` releases job ownership if still current. The code was reformatted without changing the policy.
- `src/gpu/textures.js`: `encodedJob` serializes encoded uploads; previous caller retains rejection ownership. Waiting caller checks cancellation and manager closure; `finally` clears only its own slot. Reformatted without changing the policy.
- `src/core/worker-scene-session.js`: Worker owns simulation; `abort` closes physics admission, cancels in-flight prefab load, releases presentation resources, and resets session state. `fault` preserves error forwarding through `finally`.
- Remaining risk: error delivery and release ordering under device loss should be exercised on actual WebGPU hardware, including overlapping import/cancellation.

## Syntax and architecture classification

- WGSL shader strings legitimately contain `var` and `==`; bulk-replacing them with JavaScript `let`/`===` would corrupt shaders. A raw grep over JS files cannot distinguish shader source, encoded fixtures, comments or JavaScript syntax.
- JavaScript `== null` intentionally matches both `null` and `undefined`; do not mechanically replace it with `=== null`.
- Dynamic imports in `src/core/scripts.js` and the Worker runtime are required for user-authored scripts and late-bound Worker modules; imports in `tools/build.js` serve generated runtime packaging. Audit URL validation and trust boundaries rather than banning dynamic imports.
- Large modules (`worker-scene-session.js`, texture pipeline, GLB pipeline) each own cohesive lifecycle responsibilities. No module was split solely for size, and no unused exports were removed without consumer proof.
- Very long fixture strings are binary test data and should not be reformatted as source statements.

## Follow-up certification

Run full `npm test` and the native development lab against this exact package on the operator's hardware. Compare the resulting version, GPU tracked bytes and peaks, heap, simulation debt, frame CPU and GPU measurements against 0.10.68. If the Node suite hangs, isolate `tests/game-export.test.js` and capture open handles/child processes before altering production logic.
