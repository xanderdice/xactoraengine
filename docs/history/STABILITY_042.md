# 0.4.2 — Cierre de visibilidad y estrés de ownership

Candidata runtime, no certificación estable. Los tres informes 0.4.1 nativos se preservan en validation. 233 aprobadas, 0 bloqueantes, 3 fallos experimentales UV2, 22 omitidas. Weather exacto y lifecycle sin recursos remanentes en las tres escenas. No se relaja el gate UV2 ni se habilita autoLOD UV2.

## Rendimiento nativo 0.4.1

| Escena | Post GPU P50/P95 ms | A/B rápido → ordenado GPU P50 ms | Delta A/B |
|---|---:|---:|---:|
| city | 2.228224 / 2.555904 | 2.129920 → 2.588672 | +21.54% |
| mountain | 1.769472 / 1.835008 | 1.703936 → 1.736704 | +1.92% |
| lighting | 0.557056 / 1.441792 | 0.589824 → 0.557056 | -5.56% |

A/B de 12 muestras calientes con cámara pausada; coste City sigue importante. No eliminar orden por presión de rendimiento sin preservar corrección. Comparaciones post entre sesiones no son causalidad. Solo 456 callbacks, 23 frames con movimiento; máximo gap 19.01 ms, ninguno >25 ms. No demuestra una sesión larga.

## Cambios 0.4.2

Reutiliza `auditVisualStreaming` existente en Run All: 8 viajes redondos entre regiones disjuntas, 16 cambios, verificación inmediata de mallas, buffers (incluye UV2 si existe) y entidades descargadas, residencia idéntica en retorno, cero solicitudes redundantes al quedar asentado, física independiente, P50/P95/P99 de actualización y verificación de liberación final. Tres capturas de geometría; no es un benchmark sostenido ni mide RAM/VRAM del driver. Prueba Node con recursos simulados: 425 mallas verificadas, 25 regiones máximo, 21000 B pico, 0 B finales. 606/606 Node y 215/215 sintaxis. Núcleo idéntico byte a byte (83 JS, 667969 B, gzip por archivo 230809 B), sin cambios de shaders o rendimiento en runtime. Ejecución GPU nativa .42 y móvil pendientes.

## Gates restantes

START.bat 8402. En Mountain ejecutar todas las auditorías y comprobar `Visual streaming GPU audit` (roundTrips 8, checkedMeshes 425 para viewport de referencia, released true, afterReleaseBytes 0). Ejecutar giro de 20 s hasta final antes de Run All. Para estabilidad desktop: además recorrido real de 10–15 minutos (WASD/cámara, zonas distintas, vuelta), observar memoria y cadencia, revisar congelación de API y un juego mínimo. El test aislado no reemplaza esa sesión; móvil WebGPU real antes de certificar móvil. Mantener fallos experimentales visibles. No prolongar microoptimizaciones del bloque A si los gates pasan; avanzar a B iluminación. Managers y shaders nuevos están permitidos si son necesarios, con responsabilidad clara y evidencia, no por especulación. Path Tracing Baker pospuesto.
