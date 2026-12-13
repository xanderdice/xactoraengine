# Remaining work — 0.10.4

The editor and games must use the same engine. The operator requires editor-only adaptation for authoring functionality; engine API extensions are not part of this release.

1. Native verification of new panels, HUD, temporary previews, device recovery, and examples; compare memory peaks with 0.9.259, particularly on physical low-end/mobile devices.
2. Remaining editor-only polish: complete localization and preferences, richer preview controls where the current API permits, usability verification of hierarchy and prefab workflows. See [EDITOR.md](EDITOR.md).
3. API limitations to report, not bypass: incremental topology/component/native-model commands, live animation control, hot resource replacement, automatic floating origin. Future engine changes require operator direction.
4. Migrate remaining historical tests and the single-action 16-gate Unified Update Lab, including .184 A/B, long soak, environment, import and resource checks without weakening oracles. Repeat physical comparative measurements.
5. Add actual repository screenshots when supplied. The consolidated available changelog remains; redundant historical documents are omitted by operator request.
