# 0.5.7 — Shared offline GI for dynamic receivers (B)

- Native 0.5.6 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Imported lightmap context changes/restoration exact, 32 B chart uploads and 0 B matrix or idle chart uploads; regional context restored exactly. GPU post P50/P95 0.524288/1.703936 ms; CPU render P95 0.335 ms. Compared to 0.5.5, -11.11%/-13.33%/+6.35% respectively (independent sessions, not controlled). Native 0.5.7 pending.
- `bakeLocalProbes` reuses the existing static transport BVH, face radiosity and environment SH/reflection baker. Up to four authored volumes, one transport preparation per group; bounded 1–4 bounces. Optional sky bounce uses face-averaged sky contribution; first-hit solar visibility remains point-sampled. SH-only by default, no new GPU resources or runtime paths. Legacy single-probe API retains reflection default. `prepareTexturedStaticGLBTransport` geometry can be used directly.
- Two probes: 1536 shared radiosity rays vs 3072 independent (-50%); 288 B SH payload. Tests compare exact independent coefficients/cubemaps, black absorption, sky bounce, budget limits and colored GLB regional contrast. 626/626 tests, 217 syntax checks. Core src byte-for-byte unchanged (85 JS, 691185 B, 238634 B gzip by previous audit method). Native diffuse probe audit extended with skinned receiver, animation seek, region exit, exact restore, resource release and no additional steady draw/dispatch/cube bytes assertions.
- Scope: probes are authored regional environment descriptors, not per-object lightmaps. Install before importing WGLM so lightmap guard captures the correct probe configuration. Probe persistence, automatic validity/lifetime under changed lighting, and large-world probe selection remain pending; no automatic WGLM initial lighting provenance, full UV2 LOD/impostor support, mobile or sustained certification. Path Tracing Baker deferred.

## API offline (browser / tooling)

```js
const transport = await prepareTexturedStaticGLBTransport(glbBytes);
const {probes} = bakeLocalProbes({
    geometry: transport.geometry,
    volumes: [{center: [0, 1, 0], halfExtent: [4, 3, 4], blendDistance: 1}],
    sun: {direction: [0, -1, 0], color: [1, 1, 1], intensity: 2},
    bounces: 4, radiositySamples: 64, skyBounce: true
});
// Transfer the prepared descriptors to runtime. Do not execute the bake there.
engine.setEnvironmentProbes(probes);
```

Enable the existing environment and install before importing any compatible WGLM. Authored probe centers are global coordinates. The caller must replace or remove stale probes when baked lighting changes. SH coefficients represent cosine-convolved radiance divided by pi as required by the current shader. Existing four-volume blending and fallback are unchanged. SH bytes are logical coefficient payload, not additional VRAM; the existing uniform already reserves all four slots. Reflection optional, requires matching existing environment cube resolution. No per-frame solve. The native audit is “Auditar Light Probes SH”; tests are local Node tests (not native GPU certification).
