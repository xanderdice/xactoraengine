# Remaining work — 0.10.27

The editor and games use the same engine. Authoring UI belongs in the editor; shared runtime behavior belongs in the engine. No new API or graphics feature is planned for this consolidation candidate.

1. Native verification of in-place scene settings and cursor, new camera controls, text saves, imports/replacements, profiler, device recovery, and preview peaks; HUD, material preview and web example passed in 0.10.4. compare memory peaks with 0.9.259, particularly on physical low-end/mobile devices.
2. Remaining editor-only polish: complete localization and preferences, richer preview controls where the current API permits, usability verification of hierarchy and prefab workflows. See [EDITOR.md](EDITOR.md).
3. API limitations to report, not bypass: incremental topology/component/native-model commands, live animation control, hot resource replacement, automatic floating origin. Future engine changes require operator direction.
4. Migrate remaining historical tests and the single-action 16-gate Unified Update Lab, including .184 A/B, long soak, environment, import and resource checks without weakening oracles. Repeat physical comparative measurements.
5. Add actual repository screenshots when supplied. The consolidated available changelog remains; redundant historical documents are omitted by operator request.

6. End-to-end million-item authoring requires a separately approved architecture: bounded/paginated asset catalogue, partitioned scene documents and authoritative Worker residency. Current scene cap: 10,000 Actants; scene JSON 8 MiB; ordinary project manifest JSON 2 MiB. Virtualized presentation does not lift those limits.
7. Verify the new native decoder loop and editor scale gates in the same single-action lab on operator hardware; measure actual decoder residency and frame pacing for representative panorama videos.

## Functional checkpoint and scope (0.10.27)

The operator report `xactora-native-0.10.26.json` establishes the 0.10.26 functional checkpoint: 15/15 native checks, 978/978 Windows product tests, source and built runtime, parity difference zero and tracked resource release in the tested scenarios. Temporal reconstruction is optional; spatial remains the default. The same-scale temporal visual targets improved, but `qualityTargetsMet` is false: half-pixel TAA is 20.90% above native spatial reference MAE on the simple fixture and 0.35% above on the dense fixture. GPU timestamps are unresolved. These quality goals remain unchanged, not reclassified as PASS. See [Performance](PERFORMANCE.md).

0.10.27 is a small consolidation candidate, not a new graphics feature release. Repeat the complete native laboratory to confirm it. Preserve 0.10.26 for rollback. Freeze broad core refactors; modify stable code only for a reproducible defect, confirmed redundant responsibility, or measured bottleneck. Preserve public contracts, authoring compatibility, one clock and memory budgets. No claim of exhaustive redundancy removal.

Deferred, separately scoped work: measured general per-object velocity/reactive handling, native-quality equivalence across varied content, sustained high/low-end/mobile workloads (including historical 16-gate continuity), and independently reproducible cross-engine comparisons at equal quality. None is inferred from the functional checkpoint. No competing engine is bundled. Keep the existing single-action native report and do not weaken the quality targets.
