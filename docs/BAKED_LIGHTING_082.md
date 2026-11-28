# 0.3.82 — Direct irradiance and local environment probes

## Scope and compatibility

The existing indirect lightmaps remain indirect-only. No automatic conversion of a PBR material to matte, no scene-specific optimization, no Path Tracing Baker, no new manager or rendering pass. Full scene-wide direct bake suppression is intentionally limited to one static/mixed directional light with explicit total diffuse irradiance on Lambert receivers. This first implementation does not claim exact PBR equivalence, spot/point bake replacement, normal-mapped direct lightmaps, arbitrary UV2 chart rasterization, automatic probe placement, probe streaming, or automatic capture of actual rendered materials. The normal PBR path is the default.

## Direct bake

`tools/lightmap-baker.js`: `bakePlanar({..., includeDirect:true})` adds actual per-texel directional irradiance with static triangle ray visibility to the existing diffuse sky/bounce estimate. Its `direct` array and `directVisible` counter expose the direct term. The old default is unchanged. This is a planar, single-directional, hard-visibility bake, not an exact match to filtered realtime shadow edges. Asset producers may also supply their own total-irradiance atlas, but the engine cannot prove its pixels correspond to the declared light.

Use the existing atlas creation and chart assignment paths:

```js
const texture = renderer.createLightmap(width, height, totalIrradiance, {format:'auto'});
const material = await renderer.createLightmappedMaterial({
    lightingModel:'lambert', color:[.5,.5,.5,1],
    lightmap:{texture, instanced:true, direct:true}
});
receiver.updateComponent('render',{material, lod:false});
renderer.setLightmapChart(receiver,[1,1,0,0]);
const light = sunEntity.getComponent('light');
const snapshot = engine.captureBakeDependencies(); // after atlas/material/chart installation
engine.setDirectBake({snapshot,light,receivers:[{
    receiver:receiver.getComponent('render'), atlas:texture, rect:[1,1,0,0]
}]});
```

- All direct receivers must be rigid, static, opaque, Lambert, with no normal/ORM maps, full blend/intensity, valid UV2 and per-instance chart. LOD is explicitly off for these receivers; ordinary lightmaps retain their existing LOD policy. The material's `lightingModel:'lambert'` selects a genuine matte BRDF both in realtime and with a bake. It does not simulate PBR specular. `setDirectBake(null)` uninstalls. `bakingLights:'off'` temporarily restores full realtime.
- `directBakeState` reuses the dependency and coverage checks. It verifies the active directional light and exact receiver/atlas/rect declarations. All direct materials in the active world must be accounted for. Other PBR or moving receivers retain realtime direct light; a shadow-receiving uncovered receiver retains the directional shadow views. Only when every lit receiver is covered can the directional light be entirely omitted. If any uncovered receiver needs shadows, the shadow map stays. A moving/deforming/wind caster, stale light/material/geometry, weather, local probes or an origin change conservatively restores the full realtime path. The total irradiance map is disabled in that fallback, so local baked indirect may also change back to global ambient/IBL. Dynamic caster-only shadow maps composited with baked static shadows are not implemented.
- The validation scans existing active components and snapshot values on each render only when an explicit direct bake is installed. It adds CPU work in that case; see `stats.directBake.validationMs` and the paired timing audit. This approach is conservative, not a claim that it scales to a huge world with many baked receivers. No per-frame scan if no direct bake is installed. There is no extra material buffer, atlas buffer or texture beyond the existing lightmap path. No shadow views are omitted merely because indirect lightmaps exist.
- Directional depth views are also preserved across structural changes affecting only noncaster batches (separate cache optimization), regardless of bake settings. Changed/removed/added casters and explicit refreshes still invalidate.

## Local environment probes

`engine.setEnvironmentProbes(probes)` accepts up to four bounded world-space boxes. Each has `center` (global coordinates), `halfExtent`, positive `blendDistance` (<= smallest half extent), optional `sh` (Float32Array(36), nine cosine-convolved SH coefficients packed as vec4), optional `reflection` (prefiltered cube levels returned by `bakeCube`). At least one channel is required. Overlapping probes blend continuously; global IBL fills uncovered weight. Reflections use local box projection. SH and reflection weights are independent; Lambert has no reflection. Static lightmaps still replace diffuse IBL by their blend weight. Dynamic geometry samples local lighting at world position without per-object buffers. Probes are enabled only when existing IBL is enabled and follow its intensity/weather scaling.

```js
import {diffuseSH,bakeCube} from './src/engine.js';
const sample = dir => [2,1,.5]; // authored linear HDR radiance source
engine.setEnvironmentProbes([{
    center:[0,2,0], halfExtent:[8,4,8], blendDistance:2,
    sh:diffuseSH(sample), reflection:bakeCube(sample,32)
}]);
// Clear when no longer needed:
engine.setEnvironmentProbes([]);
```

Reflection resolution must match the current global environment cube size (default 32), with all mip levels. A mismatched cube or budget denial falls back to global specular; report via `engine.inspectEnvironmentProbes()` after a render. SH-only configuration does not rebake the global cube. When reflection configuration changes, the existing environment allocation is rebuilt, with global sky as layer 0 and admitted local cubes as further layers; the old allocation is released. Probe payloads are copied at configuration time; upload occurs on next environment preparation, not progressively. Floating origin updates packed probe centers, not source cubes. The default uniform grows by 784 bytes, from 160 to 944, and steady-state uploads remain 160 bytes. Cubemap arrays and local shader branches must be validated on target devices. At resolution 32 an extra complete RGBA16F cube costs 65,520 logical bytes, no extra pass/draw. Probe loops and cube samples add GPU work when enabled; they improve visual quality and provide a cheaper approximation than dynamic GI/reflections, not a guaranteed FPS increase relative to global IBL.

Offline `bakeLocalProbe({geometry,center,halfExtent,blendDistance,sun,...})` reuses the planar baker's static BVH traversal and existing SH/cubemap prefilter. First-hit Lambert proxy receives direct sun with visibility, missed rays use sky. Supports SH-only and reflection-only output. No recursive path tracing, texture/material capture, emissive surfaces, multiple light transport or runtime camera capture. For big geometry use offline preparation, not gameplay.

## Independent GPU audits

All five buttons are discovered by the existing AuditSuite and included in Run all:

1. `directBakeAudit`: static directional irradiance, blocked texel CPU test, HDR vs realtime, stale light fallback and restoration.
2. `bakedShadowAudit`: shadow views/draws/dispatches/map bytes, HDR comparison, 12 samples per mode on a forced realtime shadow redraw (not cached stationary frames).
3. `dynamicBakeAudit`: uncovered moving receiver, moving shadow caster fallback, visible shadow and exact realtime restoration.
4. `lightProbeAudit`: moving Lambert receiver inside/outside a local SH box, analytic-equivalent global reference, cleanup and paired timing.
5. `reflectionProbeAudit`: moving metal receiver, constant HDR cube, global fallback, cleanup, logical bytes and paired timing. Constant radiance verifies cube layer and blending path, not parallax accuracy on nonuniform maps.

The cascade audit also checks noncaster-only structural shadow retention versus forced redraw, and caster toggles. Native GPU execution is pending. The local browser was blocked by administrator policy when navigating localhost; Node CPU/mock-GPU and JS syntax checks do not compile WGSL. Do not infer performance gains before native audits.
