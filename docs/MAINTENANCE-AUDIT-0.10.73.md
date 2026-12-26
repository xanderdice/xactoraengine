> **Historical audit:** This document records the state at its original version; it is not the current 0.10.127 runtime contract. See README.md and src/manual.md for current behavior.

# Maintenance audit — 0.10.73

## Scope and conservative policy

Audited the 0.10.73 source archive after the `editor/server.js` / `editor/public/` relocation and the independent Play tab. Followed `docs/MAINTENANCE-AUDIT-0.10.69.md`: preserve intentional WGSL `var`, JavaScript `== null`, dynamic script loading, and cohesive large files. No architectural changes, new dependencies, or changes to `src/` or `AGENTS.md`.

## Paths and consumers

- Checked `editor/`, `tools/`, `lab/`, `tests/`, `docs/`, `START.bat`, and `BUILD.bat` for the obsolete backend paths `tools/server.js`, `tools/editor-projects.js`, `tools/game-export/` and old frontend entry paths. No active obsolete path was found. Legitimate references to `tools/build.js`, `tools/product-audit.js`, and the `editor/` backend were retained.
- The source editor is under `editor/public/`; backend modules in `editor/` are not static HTTP resources. The separate Play origin is served from `localhost`, with the editor project-write route restricted to `127.0.0.1`.
- `editor/public/play.js` uses `../../src/index.js` only. Its runtime creates a fresh engine/Worker and reads a validated, read-only session from `/__play/`, without invoking export.

## Dead code and duplication classification

- `editor/game-preview.js` is **not confirmed dead**: `editor/editor-projects.js` still exposes `gamePreview`/`gamePreviewClose`, and `tests/game-export.test.js` and `tests/native-compression.test.js` exercise this legacy, packaged preview. Removing it would break existing consumers. It is **not** used by the new Play button. Retained to preserve compatibility; future removal requires an explicit compatibility decision and test migration.
- `editor/game-export/` remains necessary for the final distributable game export (`gameExport`) and its runtime HTML, CSS and JS. Do not collapse it into the direct-source Play tab: the two paths serve different contracts.
- `editor/public/main.js` uses `playSession` and `playSessionClose`, not `gamePreview`. No proven orphaned Play functions were identified in `scenes.js` or `game-interface.js`. Those modules also support authoring and export-related state.
- The backend builds a runtime-compatible manifest and resolves the authored `xactora` module specifier when serving JavaScript, without changing on-disk project scripts. This is required for browser Worker ES module resolution, not a second game export.

## Lifecycle and asynchronous error handling

- **Fixed:** if a Play session is successfully created but the launch fails before the tab navigates, the editor now revokes that pending session in its error path. Previously the session could remain until the one-hour expiration or the eight-session cap. Existing running tabs are preserved when saving fails.
- Existing safeguards: pending script/scene writes are awaited before creating the session; Play sessions have a one-hour expiry and a maximum of eight; Play assets are limited to registered paths; the tab disposes its engine on `pagehide`; and its global `error` / `unhandledrejection` listeners report failures.
- **Remaining:** browser COOP/origin isolation can sever a cross-origin `WindowProxy`, so tab reuse, focus and Stop cannot be guaranteed for every browser. This is an existing browser boundary, not a reason to weaken COOP or grant Play access to editor write endpoints.
- **Remaining:** the old `gamePreview` route remains available for legacy consumers and tests; deprecation should be decided separately. The direct Play route is a validated snapshot of manifest/scene metadata and reads registered asset files from disk. It is not a live editor-state mirror.
- **Remaining:** an interactive Play test on the operator's actual WebGPU browser is required for script callbacks, input, resize and repeated open/close; the Node tests do not prove all of those browser behaviors.

## Validation

- `node tools/check.js`: **357 JavaScript files PASS**.
- `node --test tests/*.test.js`: **1092/1092 PASS, 0 failures** on the unchanged 0.10.73 source before the one-line lifecycle patch (Linux, ~49.8 s). After the patch, a repeat full-suite attempt stalled near `game-export` (~313 tests), and a sequential repeat also stalled there (~319 tests); therefore **a fresh full-suite PASS of the patched archive is not certified in this environment**. The targeted tests below were rerun successfully after the patch.
- Focused `node --test tests/play-tab.test.js tests/game-export.test.js tests/native-compression.test.js`: **32/32 PASS**.
- These tests are source/regression checks; no physical low-end CPU/GPU/VRAM measurements were made for this maintenance patch. The separately supplied 0.10.73 native development report covers the unmodified 0.10.73 baseline, not an additional physical run of this maintenance package.

## Integrity and scope

`AGENTS.md` must remain byte-identical (SHA-256 `cc795f17717fc2df3aac82b6df3f6933ae4b3500a3dfa6d82b38dc5828ccab97`). No file in `src/` was modified. Only the confirmed Play launch cleanup and this documentation/changelog were changed. No speculative removal or file splitting was performed.
