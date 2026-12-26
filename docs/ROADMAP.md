> Historical planning record, not the active 0.10.127 backlog.

# Historical roadmap — 0.10.64 (archived reference)

The supplied 0.10.63 physical Development report passed 19 of 20 checks. Its performance group failed because shared1000 discarded 14.275 ms under the forced best-effort runtime policy. The viewport occlusion checks passed, including the GLB scene with 1,038,348 registered triangles reduced to 12 main-pass triangles. This report is historical evidence and does not validate 0.10.64.

## Completed in this candidate

- Configurable project timing policy, defaulting to continuity.
- Nearby working-set selection beyond the old batch scan cutoff.
- Spatial candidate queries and bounded ranking.
- Graduated cell subdivision with span-aware cache records.
- Dependency-based retention of unaffected transform-only proofs.
- Compact and larger static primitive partitioning through the existing streaming manager.

## Remaining validation and architecture

1. Run the unified physical lab on 0.10.64, including sustained low-end and mobile coverage. Measure world-sector transition peaks, streaming memory, partial large-mesh visibility and the continuity scenario. Automated success does not certify physical timing or memory.
2. Millions of logical Actants require a paged gameplay format and Worker residency protocol. The current authored-scene limit remains 10,000. Define sector activation, persistent GUID ownership, cross-sector references, scripts, physics, save recovery and editor selection together. The current visual streaming path does not implement that contract.
3. Large geometry sources that exceed the existing CPU budget still need recoverable range-backed pages. The current partitioner retains bounded page data and falls back when it cannot admit the source.
4. The GLB importer and BC7 texture pipeline still contain long lifecycle functions. Further extraction must preserve their cancellation, ownership, memory and release guarantees.
5. Complete translation of remaining dynamic editor errors and operating-system dialogs. Runtime policy guidance is translated in this release.

Earlier release notes belong in CHANGELOG.md. This document describes the current remaining work.
