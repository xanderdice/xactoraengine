# Performance and memory

## Design

One authoritative Clock per instance drives fixed simulation; the main presentation scheduler admits frames independently, respecting GPU queue limits. Delta snapshots and transferable buffers avoid unnecessary state transfers. The GLB loader can use pinned byte ranges; full loading is a supported fallback. Resource budgets, explicit import reservations, native compression and delayed GPU destruction aim to minimize working-set memory. Culling, instancing, LOD and impostors reduce unnecessary GPU work. A texture source retains its resolution; thumbnail size is a display choice, not a reduction of the source asset.

## Physical evidence

Operator report `xactora-native-0.10.2.json`: Windows Node 24.16.0, 920/920 product tests, two native runtime cycles, seven browser DOM inspector checks, two configuration-parity sessions with max sampled difference zero. Runtime fixture 320×180, 12 triangles, tracked GPU 717,312 B (~0.684 MiB), peak 1,178,112 B (~1.124 MiB), zero after disposing the engine. Heap snapshots 11,116,222 and 13,909,003 B. No dropped simulation time in the short recorded presentation samples. These values are from a small fixture and are not large-scene throughput or total process memory.

Operator report `xactora-native-0.10.4.json`: 8/8 checks, 929/929 Windows, same sampled parity difference 0, GPU tracked 717,312 B and peak 1,178,112 B in the small runtime fixture, released to 0. Native material still capture and procedural example passed, inspector 7/7 and panels 8/8. No evidence yet of preview peak impact on low-end hardware. The 0.10.5 editor adds an explicit profiler, 600 ms GPU samples only when stats are enabled and supported, and bounded CPU capture. All executable engine modules are unchanged; no physical performance gain is claimed.

## Methodology for comparative claims

Use identical scene assets, resolution, enabled effects, adapter, browser and test window. Record CPU phase timing, GPU timestamp pass timing when supported, submission cadence vs actual display cadence, simulation debt, input/decoded reservations, delta transfer bytes, heap final and peak, GPU accounted current/peak/retiring and release after disposal. OS process memory and physical VRAM require separate instrumentation; do not add overlapping categories. Keep prior reference versions and A/B tests. The 4 GB policy profile is not hardware emulation. To establish superiority against another engine, run the same workloads on the same device with comparable output quality and document configuration and uncertainty; no such cross-engine benchmark is provided here.

Target: low-end N5030/UHD 605/4 GB and mobile, where actual WebGPU support permits. The current lab validates the native path but not yet all historical 16 gates, sustained 300 s, Krampus high-resolution workload or low-end hardware. See [roadmap](ROADMAP.md).

Operator 0.10.5: all eight native checks passed, 935/935 Windows. The 320×180 runtime fixture tracked 717,312 GPU bytes, peak 1,178,112 bytes and zero after disposal. No hardware low-end comparison. In 0.10.6 a compatible renderer-only setting requires zero scene reloads instead of one per change in the previous inspector path (structural count, not measured FPS/RAM gain); the additional cursor helper has no render geometry. New native audit checks fresh pixels and session identity; physical execution pending.

Operator 0.10.6: all nine lab checks passed, 940/940 Windows. The native graphics edit changed the sampled corner red to blue while preserving the session, and cursor editing passed. The fixture is 320×180; this is not a low-end or full editor certification. 0.10.7 removes redundant UI remounts on ordinary pose/settings changes and adds a metadata-only camera save after navigation, not per frame. No performance percentage claimed without physical UI measurements.

Operator 0.10.7: all nine lab checks passed; 943/943 Windows, native edit preserved session, viewport pose restored, background selection tests passed. The small fixture had 12 submitted triangles and 24 submitted mesh vertices. In 0.10.8, the editor exposes the existing sampled GPU visibility counters; it does not add an engine statistic or read back every frame. Samples may add diagnostic overhead (small staging buffers and visibility sampling); disable the statistics panel for clean performance measurements. The added native lab fixture expects 312 → 12 submitted triangles and 624 → 24 vertices when Hi-Z is enabled on a wall hiding 25 cubes. This is a test expectation, not a measured result until run on native WebGPU.

## 0.10.8 physical result and display-resolution guidance

Operator report 0.10.8: 10/10 gates, 946/946 Windows product tests. The native wall fixture went from 312 to 12 submitted primary-pass triangles, 26 to 1 visible instances, 25 occlusion rejects (96.15% fewer submitted triangles). This is not a total-GPU-work or frame-rate saving. Aspect-layout checks passed, including portrait.

Keep CSS display size, drawing-buffer resolution and scene render scale independent. The existing renderer uses `min(devicePixelRatio, 2)` in automatic mode, fixed `setCanvasResolution(width,height)` bypasses DPR, and `setResolutionScale` multiplies both internal scene dimensions (0.25–1). With 360×800 CSS pixels, DPR 1, 2 and 3 imply 288,000, 1,152,000 and 2,592,000 pixels respectively before render scaling. Scale 0.75 uses 56.25% of the original scene pixels; this is not a measured FPS or total-memory gain.

Recommended starting point to measure on low-end devices: responsive aspect-correct display, automatic resolution with DPR capped at 1, internal scale 1 initially; if GPU fill is the bottleneck, test a lower internal scale or explicit fixed resolution appropriate to orientation. Fixed resolution with keep-aspect provides a predictable pixel budget and avoids unnecessary target resizing, at the cost of possible letterboxing and upscaling. Do not reduce source texture resolution. A high-DPI device is not necessarily a fast GPU. Measure on target hardware before selecting defaults; 0.10.9 does not alter the current resolution policy or src.

Reference: [PlayCanvas rendering settings](https://developer.playcanvas.com/user-manual/editor/interface/settings/rendering/), [canvas API](https://api.playcanvas.com/engine/classes/Application.html), [device pixel ratio](https://developer.playcanvas.com/en/user-manual/optimization/runtime-devicepixelratio/).
