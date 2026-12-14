# Remaining work — 0.10.18

The editor and games must use the same engine. The operator requires editor-only adaptation for authoring functionality; engine API extensions are not part of this release.

1. Native verification of in-place scene settings and cursor, new camera controls, text saves, imports/replacements, profiler, device recovery, and preview peaks; HUD, material preview and web example passed in 0.10.4. compare memory peaks with 0.9.259, particularly on physical low-end/mobile devices.
2. Remaining editor-only polish: complete localization and preferences, richer preview controls where the current API permits, usability verification of hierarchy and prefab workflows. See [EDITOR.md](EDITOR.md).
3. API limitations to report, not bypass: incremental topology/component/native-model commands, live animation control, hot resource replacement, automatic floating origin. Future engine changes require operator direction.
4. Migrate remaining historical tests and the single-action 16-gate Unified Update Lab, including .184 A/B, long soak, environment, import and resource checks without weakening oracles. Repeat physical comparative measurements.
5. Add actual repository screenshots when supplied. The consolidated available changelog remains; redundant historical documents are omitted by operator request.

6. End-to-end million-item authoring requires a separately approved architecture: bounded/paginated asset catalogue, partitioned scene documents and authoritative Worker residency. Current scene cap: 10,000 Actants; scene JSON 8 MiB; ordinary project manifest JSON 2 MiB. Virtualized presentation does not lift those limits.
7. Verify the new native decoder loop and editor scale gates in the same single-action lab on operator hardware; measure actual decoder residency and frame pacing for representative panorama videos.
