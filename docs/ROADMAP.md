# Remaining work — 0.10.55

The editor and games use the same engine. Authoring UI belongs in the editor; shared runtime behavior belongs in the engine. 0.10.36 is the previous operator-approved physical development checkpoint (17/17 native gates, 1005/1005 product tests); the supplied 0.10.37 report also passes physical Development (17/17, 1006/1006 and temporal quality targets); 0.10.30 and 0.10.27 remain rollback references. 0.10.32 updates documentation and editor diagnostics without changing the engine. 0.10.33 removes independent viewport quality preferences and applies the project presentation contract in the editor and Play. 0.10.34 adds selectable sustained validation durations and clarifies sky/direct light controls without modifying the engine.

1. Native verification of in-place scene settings and cursor, new camera controls, text saves, imports/replacements, profiler, device recovery, and preview peaks; HUD, material preview and web example passed in 0.10.4. compare memory peaks with 0.9.259, particularly on physical low-end/mobile devices.
2. Remaining editor-only polish: complete localization and preferences, richer preview controls where the current API permits, usability verification of hierarchy and prefab workflows. See [EDITOR.md](EDITOR.md).
3. API limitations to report, not bypass: incremental topology/component/native-model commands, live animation control, hot resource replacement, automatic floating origin. Future engine changes require operator direction.
4. Migrate remaining historical tests and the single-action 16-gate Unified Update Lab, including .184 A/B, long soak, environment, import and resource checks without weakening oracles. Repeat physical comparative measurements.
5. Add actual repository screenshots when supplied. The consolidated available changelog remains; redundant historical documents are omitted by operator request.

6. End-to-end million-item authoring requires a separately approved architecture: bounded/paginated asset catalogue, partitioned scene documents and authoritative Worker residency. Current scene cap: 10,000 Actants; scene JSON 8 MiB; ordinary project manifest JSON 2 MiB. Virtualized presentation does not lift those limits.
7. Verify the new native decoder loop and editor scale gates in the same single-action lab on operator hardware; measure actual decoder residency and frame pacing for representative panorama videos.

## Functional checkpoint and scope (0.10.27)

The operator report `xactora-native-0.10.26.json` establishes the 0.10.26 functional checkpoint: 15/15 native checks, 978/978 Windows product tests, source and built runtime, parity difference zero and tracked resource release in the tested scenarios. Temporal reconstruction is optional; spatial remains the default. The same-scale temporal visual targets improved, but `qualityTargetsMet` is false: half-pixel TAA is 20.90% above native spatial reference MAE on the simple fixture and 0.35% above on the dense fixture. GPU timestamps are unresolved. These quality goals remain unchanged, not reclassified as PASS. See [Performance](PERFORMANCE.md).

0.10.27 passed its complete native laboratory (15/15, 980/980 product), preserving the visual targets and geometry sampling continuity. Preserve 0.10.27 for rollback. Freeze broad core refactors; modify stable code only for a reproducible defect, confirmed redundant responsibility, or measured bottleneck. Preserve public contracts, authoring compatibility, one clock and memory budgets. No claim of exhaustive redundancy removal.

Deferred, separately scoped work: measured general per-object velocity/reactive handling, native-quality equivalence across varied content, sustained high/low-end/mobile workloads (including historical 16-gate continuity), and independently reproducible cross-engine comparisons at equal quality. None is inferred from the functional checkpoint. No competing engine is bundled. Keep the existing single-action native report and do not weaken the quality targets.

## Integrated performance candidate (0.10.28)

Existing GPU-driven visibility, mip/geometry streaming, LOD, probes, IBL and shadow caching are reused, not duplicated. New work: optional opaque bundles, adaptive effect caps, frame-pressure fallback, Hi-Z upload suppression, eight performance fixtures and recovered native asset checks. This does not complete the historical 16-gate lab or certify actual low-end/mobile throughput. General object velocities, lower-memory temporal history, new hybrid SSR/contact-shadow/atmosphere techniques, virtual geometry, GPU bandwidth profiling and equivalent-quality competing-engine runs remain open. Do not claim they are implemented or certified. No new dependencies.

## 0.10.29 recovery

0.10.28 physical report: nativeAssets failed only at videoEnvironment (media format error); 986/986 product tests and the eight performance fixtures passed. Restore the missing original MP4 fixture; retain all native criteria. Physical repeat pending. Keep the 0.10.27 checkpoint and defer broad cleanup until the full native report passes. Outstanding graphics and competitive work listed above is unchanged.

## 0.10.30 candidate

Implemented: lower-memory internal-grid TAA fallback, compact AO targets, reservation-aware GI/volume, post allocation recovery, stride-aware bundle invalidation, optional static daylight and expanded native tests. None of the new native gates has been run on operator hardware yet. The output-grid temporal quality target remains unchanged. Full dynamic velocity/reactive masks, SSR with material-aware reflection weighting, directional contact shadows, deeper hybrid GI/photorealistic integration, geometry cluster streaming, real competitor A/B and target hardware certification remain open. Retain 0.10.27 as the physical rollback checkpoint; do not represent source audits as zero technical debt.

## 0.10.30 physical checkpoint / 0.10.31 maintenance

The supplied 0.10.30 report passes every native block and all 993 product tests. It verifies compact AO, budget-aware history, daylight and both sustained fixtures; the full historical 16-gate continuity lab is still not restored. `qualityTargetsMet` remains false and `competitorComparison.status` is `not-measured`. No low-end/mobile certification follows from this report.

0.10.31 consolidates shared GPU budget admission, optional pipeline initialization, redundant numeric helpers and adaptive restoration, and clarifies the native runner. Preserve the same tests, settings, shaders, editor and API. The supplied 0.10.31 native repeat passes all 17 blocks and 995 product tests. Retain the earlier open graphics and target-hardware work as feature/validation backlog, not as claims of existing defects. Do not claim zero technical debt: large modules, unmeasured cache admission costs need ongoing targeted review. Avoid speculative refactors.

## 0.10.32 — International documentation and editor diagnostics

The README and English programming manual use the current 0.10.31 engine source and physical evidence. The manual replaces stale historical line references with schema-derived tables and an application export inventory. No runtime behavior or feature claims change. The editor adds on-demand visibility of existing graphics metrics, not additional rendering settings. Public npm packaging and licensing are separate owner decisions; no package publication or license grant is implied. Physical validation of the new editor display remains pending.

0.10.35 links daylight to the selected directional light, coordinates optional haze and volumetric parameters, and separates artistic and processing presets. The 0.10.35 Development report verifies linked sky/haze and the two presets, but fails two stale inspector help checks. Measured low-end cost remains unverified. Time of day, moon, general dynamic atmospheric transport and other competitive rendering backlog are deliberately out of scope.

0.10.37 passed physical Development (17/17, 1006/1006, qualityTargetsMet true). 0.10.38 passed physical Development (18/18, 1009/1009). Its authored vfx component is a particle emitter, not a volumetric impostor. 0.10.39 is an editor-only axis-label candidate; preserve the existing component contract until a migration is approved. Preserve 0.10.36 and 0.10.37 for rollback.

VFX: initial Actant component and 15 procedural presets; validate native raster and low-end overdraw first. Isolated workspace, texture flipbooks, six-way lighting, depth intersections, burst/ribbon/beam renderers and expanded catalog remain pending.

## Effects separation (0.10.40 candidate)

Operator-authorized migration separates particle emitters from AVI shader fields and adds the Effects workspace. The supplied 0.10.38 report remains the latest fully passing physical checkpoint. 0.10.40 passes 18/19 and 1013/1013: the explosion preset fails the raster-delta check, while the coordinate controls and other effect checks pass. Run the full 19-block Development lab with one report. Validate visual quality, camera motion, near/inside views, depth intersections and actual low-end GPU costs. Broader presets, one-shot events, flipbooks and six-way lighting require measured quality/cost comparisons and further scoped work. No superiority or photorealism claim.

## Instanced volume effects (0.10.41 candidate)

Fix explosion sampling and batch admitted AVI records. Confirm the original 13 preset raster gates and the new 1,024-native-effect batch in the existing Development report. Current per-emitter particle draws, alpha compositing across geometry, close/inside volume depth, synchronous resident traversal/sort, and explicit low-end timing remain separate measured work. For millions of authored placements, partition scene storage and stream only bounded active cells with stable identity; the current authored scene and authoritative Worker caps are 10,000 Actants and the Worker lifetime identity budget is 100,000. Do not inflate limits or present DOM virtualization as ECS scale. This architecture expansion requires separate scope and approval.

## Close-camera AVI (0.10.42 candidate)

0.10.41 native Development passes 19/19 blocks, 1016/1016 product tests and the original TAA targets. All 13 AVI presets pass; 1,024 visible authored effects use one draw and 98,304 tracked GPU bytes. The operator reports a close-camera disappearance not covered by that lab. 0.10.42 replaces the premature bounding-sphere rejection with a bounded viewport proxy and adds near/interior pixel checks to the same volume block. Physical confirmation pending. Accurate opaque-depth intersections, multi-effect budget prioritization and low-end certification remain separate work.

## Multi-volume continuity (0.10.43 candidate)

0.10.42 passed 19/19 native blocks and 1017/1017 product tests. Its eight single-effect close views passed, but one effect could consume the full Performance budget. 0.10.43 reserves minimum samples before upgrades and allows a bounded continuity margin for three admitted effects. The existing native volume audit now checks each of three effects independently at close and far distances. Physical confirmation pending. Large crowds, accurate opaque-depth intersections, spatial streaming and low-end throughput remain open.

## Effects consolidation (0.10.44 candidate)

0.10.43 is the latest passing physical Development checkpoint (19/19, 1018/1018, all TAA targets) and the operator confirmed the multi-effect fix. 0.10.44 removes the fixed three-effect admission exception, preserving the existing maximum sample work and instanced layout. Test the existing 19-block laboratory including the new pressure fixture before promotion. Freeze unrelated stable core changes. Remaining scoped work is precise opaque-depth intersections, emitter-to-emitter particle batching, spatial streaming for million-placement worlds, and physical low-end/mobile quality and throughput. These are not covered by this checkpoint; no global zero-debt or unlimited-instance claim.

## Editor-only 0.10.45

The supplied 0.10.44 Development report passed all 19 native gates and 1019 product tests. Keep the engine frozen. 0.10.45 adds the hierarchy FX marker only; no Gaussian splat runtime is included. Gaussian splatting needs separate architectural approval and physical baseline measurements.

## Editor-only 0.10.46

Replace the 0.10.45 secondary FX marker with the existing primary hierarchy icon. Runtime remains frozen at the validated 0.10.44 implementation. Native DOM repeat pending.

## Gaussian splatting experimental delivery

See [Gaussian splatting](GAUSSIAN_SPLAT.md). In 0.10.54 the operator passed all 20 Development checks including capture orientation and 1,046 product tests. Verify the shared 0.10.55 API and release path on hardware. Remaining work includes streamed SOG, higher SH, trained LOD, continuous transitions, precise transparency, material relighting and low-end/mobile measurements. The 0.10.44 core rollback remains available.
