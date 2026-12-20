# Migración de pruebas — 0.10.3

Archivos históricos presentes: 87/107. Suite actual: 90 archivos, 920/920 PASS en Node 22.16.0 (regresión y producto). Se añade `inspector-document.test.js` con seis casos adaptados a documentos y un chequeo DOM en el laboratorio. La auditoría física de 0.10.1 aprobó 914/914 en Windows. GPU simulada cuando corresponde. No es la regresión histórica completa.

Adaptaciones de fixtures/interfaz: asset-input, glb-compatibility, worker-pacing, project-build, glb-instances, memory-lifecycle, resource-policy. La auditoría Worker de pruebas usa openScene en lugar de openWorkerScene. Se preservan las pruebas de bajo nivel de origen flotante; el caso automático antiguo queda en floating-origin.pending.js, no forma parte del PASS y exige migración del protocolo. La prueba se conserva además en .259. No se reintroduce el Clock de Main para satisfacer fixtures antiguos.

Se intentó restaurar textures, lightmaps y visibility-metrics; requieren migrar dependencias de auditoría antiguas. No se incluyen ni se contabilizan como aprobadas.

## Archivos históricos todavía no incorporados

- api-contract.test.js
- audit-suite.test.js
- color-lut.test.js
- editor-inspector.test.js
- editor-library.test.js
- editor-preview.test.js
- editor-resources.test.js
- editor.test.js
- engine-lifecycle.test.js
- frame-queue-audit.test.js
- frame-timing.test.js
- lightmap-baker.test.js
- lightmaps.test.js
- mountain-worker.test.js
- physics-ab.test.js
- scene-settings.test.js
- server.test.js
- textures.test.js
- unified-update.test.js
- visibility-metrics.test.js

## Auditoría de mantenimiento 0.10.66

`floating-origin.pending.js` permanece fuera de `npm test`: utiliza la antigua API de origen flotante del hilo principal y requiere migración al protocolo del Worker autoritativo. No renombrar ni adaptar el motor para aprobarlo. La suite vigente y su cobertura física deben validarse por separado.
