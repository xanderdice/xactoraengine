# Xactora Engine 0.9.236 — A/B Audit Identity Recovery (candidata)

Base preservada: 0.9.235, SHA-256 `2d3e8d43fc0aa2e964bc46ee32cc22050dac0931c09b0c931049d9b9427166c8`. Checkpoint físico más reciente: 0.9.233. AGENTS.md intacto SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`.

## Informe físico del operador 0.9.235

Complete, checkpoint 15/16 (functional fail), strict simulation continuity pass, producto 347/347. `nativeTextures.hdrCompression` PASS: BC6H nativo, HDR constante 8×4, 36 caras/mips, error relativo 0.0009765625, liberación correcta. No es certificación visual de un panorama real 8K ni de hardware bajo. Fallos `workerScene.concurrentPhysicsAB` y `physicsAB`: `Physics comparison module differs: src/renderer/environment.js`. Las comparaciones no llegaron a ejecutarse. Diagnósticos physicsIslands/adaptivePhysics no admitidos por hardware hints.

## Causa y corrección

- El manifiesto candidato de 0.9.235 conservaba versión y hashes de 0.9.234; `environment.js` había cambiado. Regenerada identidad candidata 0.9.236, árbol SHA-256 de los 120 archivos de src/ y cierre de 60 módulos de las entradas A/B. Incluidos `src/gpu/bc6h.js` y `src/core/cooperative-work.js` que faltaban. Referencia 0.9.184 (39 módulos) y sus archivos intactos.
- `tests/physics-ab.test.js` se incorpora al conjunto fijo de producto y comprueba también la identidad del árbol completo candidato. Se mantiene verificación de cada módulo, rechazo de referencia manipulada y criterios de paridad. No se cambia el código productivo de `src/`, la lógica de auditoría A/B, los presupuestos ni los umbrales.
- Versionado de paquete, editor y laboratorio actualizado; no se cambian formatos de proyecto/escena ni cachés.

## Evidencia de desarrollo (Linux, Node 22.16)

- Producto 350/350 PASS; focalizadas HDR + A/B 8/8 PASS. Worker real Node ejecutó el módulo de comparación A/B del laboratorio con adaptador fetch de archivos de prueba, en ambos órdenes (0.9.184 / 0.9.236 y viceversa): 3 integraciones, 2 integraciones de runtime y 8 escenarios de contactos/rays por orden, paridad exacta requerida por la prueba. No equivale al A/B concurrente con WebGPU ni al navegador real.
- Comprobación estática del cierre de importaciones/URLs relativas de las siete entradas A/B: 60 módulos, sin faltantes ni extras. El núcleo `src/` y la referencia histórica permanecen intactos respecto a 0.9.235.
- Pendiente: repetir Unified Update Lab completo en hardware del operador. No se declara checkpoint nuevo ni se avanzan mejoras gráficas hasta confirmar el criterio funcional. Continúan pendientes residencia selectiva HDR, unificación de setHDR, ASTC móvil, evaluación gráfica específica y demás backlog de 0.9.235. No regresión integral adicional ni certificación física de 0.9.236.
