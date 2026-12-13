# 0.9.83 — GLB Geometry Packing & Streaming Regression (candidata)

Base: 0.9.82 ZIP SHA-256 `0da20d787d17104bec7027ed65652e8983e8f6df953e0f206eb74a1a39382524`. Auditoría física del operador 0.9.82: passed true, validationError null, 799870 triángulos, 23 draw calls, CPU submit 0,540 ms, GPU instrumentada 0,458752 ms, frame 16,720 ms, 1061×243; heap inicial 26699076 B/final 38536806 B, GPU contabilizada final 33001752 B; importSourcePendingBytes e importDecodedPendingBytes 0. 321 capturas interactivas, mediana 5,640 ms, máximo 27,385 ms. No es una comparación controlada ni certificación móvil.

## Cambio de producción

`src/assets/glb.js`: `primitiveGeometry` escribe posición, normal y UV directamente en el buffer interleaved final, conserva validación de posiciones finitas, mirror X, winding, tipos de índices, UV2, presupuestos y datos originales. Elimina dos arrays temporales por vértice (validación y posición), y hasta dos vistas subarray (normal y UV). En ausencia de normales, calcular el producto cruz una vez por cara y acumular en los mismos tres índices, en el mismo orden; se elimina el array temporal de índices por cara. No se cambia el parser, la representación, los shaders, LOD, formato persistente ni ownership de los recursos. No se afirma un ahorro exacto de heap: depende del optimizador y GC.

## Benchmark A/B

`node tests/glb-geometry-benchmark.mjs /ruta/0.9.82 /ruta/0.9.83`. Llamadas al `primitiveGeometry` real; cuatro calentamientos y veinte muestras por implementación, orden alternado. Verifica igualdad de geometría, índices y radio. P50 es el elemento de índice floor(n*0.5) de los tiempos ordenados; P95 nearest rank. Fixture existente lod-sample.glb y atributos interleaved sintéticos; sin disco medido, GPU o LOD.

| Escenario | P50 ms base → candidata | P95 ms base → candidata |
|---|---|---|
| 825 vértices | 0,936 → 0,764 | 1,735 → 1,313 |
| 3000 vértices | 1,718 → 1,106 | 2,967 → 2,225 |
| 60000 vértices | 34,802 → 23,062 | 48,417 → 43,804 |
| 300000 vértices | 170,044 → 120,604 | 206,852 → 154,036 |
| 300000 sin normales authored | 133,411 → 104,789 | 173,246 → 138,964 |

Una ejecución base/base previa cuantificó variabilidad; por ejemplo 300000 vértices P50 177,470 / 183,145 ms. No afirmar aceleración total de importación, FPS, ni ahorro de RAM física. Nuevos casos de regresión: atributos interleaved, mirror X y signed zero, entrada no modificada, posición no finita rechazada, acumulación de normales en vértices compartidos y triángulo degenerado.

## Streaming

`tests/static-streaming.test.js`: se reutiliza el fixture real de StaticAssetStreaming con GLB de 18432 triángulos. 48 visitas a dos regiones disjuntas (24 round trips), 600 updates por visita, 28800 llamadas. Se verifica presupuesto en cada tick, fuente CPU constante 554112 B, mismas páginas/entidades/triángulos/asignaciones al volver a cada región, retiro de páginas anteriores. Pico geometría GPU contabilizada 12320 B; una página de 512 triángulos en cada región; 48 cargas y 47 descargas antes de cierre. Tras destroy: fuentes, geometría, asignaciones GPU, entidades y GUID vuelven a baseline (bytes fuente y GPU 0). GPU simulada, no tiempo real de frame ni memoria física. No sustituye el gate de mundo grande y móvil.

## Código y validación

JS productivo src 825381→825554 B (+173 B); editor sin audits 259169→259169 B; tools 111776→111776 B. Total 1196326→1196499 B (+0,0145%). No se añaden módulos productivos ni dependencias; AGENTS.md intacto. El incremento se justifica por código más explícito y menos trabajo temporal, no por una reducción de tamaño.

885/885 Node, 265 JS sintaxis, benchmark MJS comprobado, Chromium Assets Layout y Virtual Layout código 0. Primera ejecución DOM falló en la aserción de último sujeto capturado (Blue.mat, línea 549); la captura de fondo podría sobrescribir ese registro, causa no confirmada. Repetición sin modificar la prueba: código 0 en la segunda ejecución completa, sin modificar la prueba. Las pruebas DOM usan GPU simulada. GPU física 0.9.83 pendiente.

Backlog abierto: residencia CPU recuperable (no descartar fuentes con consumidores), consolidación UI/duplicaciones semánticas, integración gameplay/API y escenas grandes, pruebas físicas prolongadas y móvil. No se declara 1.0 ni cierre general. Mantener autorizaciones AGENTS.md y alcance de funciones pospuestas.
