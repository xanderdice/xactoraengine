# Performance and memory

## Design

One authoritative Clock per instance drives fixed simulation; the main presentation scheduler admits frames independently, respecting GPU queue limits. Delta snapshots and transferable buffers avoid unnecessary state transfers. The GLB loader can use pinned byte ranges; full loading is a supported fallback. Resource budgets, explicit import reservations, native compression and delayed GPU destruction aim to minimize working-set memory. Culling, instancing, LOD and impostors reduce unnecessary GPU work. A texture source retains its resolution; thumbnail size is a display choice, not a reduction of the source asset.

## Physical evidence

Operator report `xactora-native-0.10.2.json`: Windows Node 24.16.0, 920/920 product tests, two native runtime cycles, seven browser DOM inspector checks, two configuration-parity sessions with max sampled difference zero. Runtime fixture 320×180, 12 triangles, tracked GPU 717,312 B (~0.684 MiB), peak 1,178,112 B (~1.124 MiB), zero after disposing the engine. Heap snapshots 11,116,222 and 13,909,003 B. No dropped simulation time in the short recorded presentation samples. These values are from a small fixture and are not large-scene throughput or total process memory.

## Methodology for comparative claims

Use identical scene assets, resolution, enabled effects, adapter, browser and test window. Record CPU phase timing, GPU timestamp pass timing when supported, submission cadence vs actual display cadence, simulation debt, input/decoded reservations, delta transfer bytes, heap final and peak, GPU accounted current/peak/retiring and release after disposal. OS process memory and physical VRAM require separate instrumentation; do not add overlapping categories. Keep prior reference versions and A/B tests. The 4 GB policy profile is not hardware emulation. To establish superiority against another engine, run the same workloads on the same device with comparable output quality and document configuration and uncertainty; no such cross-engine benchmark is provided here.

Target: low-end N5030/UHD 605/4 GB and mobile, where actual WebGPU support permits. The current lab validates the native path but not yet all historical 16 gates, sustained 300 s, Krampus high-resolution workload or low-end hardware. See [roadmap](ROADMAP.md).
