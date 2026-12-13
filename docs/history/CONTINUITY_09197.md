# Xactora Engine 0.9.197 — Mass Physics Recovery (candidata)

## Base física y restricciones

Informe .196: PASS funcional, 318/318 producto Windows Node 26, checkpoint 15/16. ImportTiming aprobado (rAF máximo 17,735 ms, slice 5,11 ms; importación 12.184 ms), recargas aprobadas. 5.000 cuerpos dinámicos 14,998 Hz wall, 0,937708 s descartados; empaquetado medio 3,242 ms, reconciliación 7,405 ms, roundtrip medio 45,337 ms. No confundir estas mediciones físicas con los microbenchmarks locales. Mantener Clock, dimensiones, calidad, precisión, presupuestos, orden determinista y puertas. AGENTS.md solo lectura.

## Implementación y alcance

- `glb-data.js` permite préstamo explícito de índices SCALAR unsigned compactos Uint8/16/32, sin normalización ni sparse, alineados y little-endian, con validaciones de rango y stride. `glb.js` construye índice final Uint16/Uint32 con validación de rango y winding en un recorrido. No modifica ni retiene fuente. Fallback general intacto; no cambia formato GPU ni reservas conservadoras. Ahorro de asignaciones en índices compactos de menor ancho; en índices de 32 bits evita conversión/recorridos pero no reduce bytes explícitos del fixture medido. Beneficia importación y recargas elegibles, no es evidencia de heap físico.
- `world.js`: setter packed de matriz local valida 16 números antes de mutar y copia a almacenamiento propio, reutilizando el array de matriz existente cuando corresponde. Setter ordinario conserva propiedad de copia. `scene.js` proyecta desde el buffer por offset, sin crear subarray ni retener fuente. `updateSimulation` evita invocar actualización redundante del padre limpio. Sin cambios de composición, dirty flags o precisión.
- `physics-presentation.js`: reutiliza slot de captura exclusivamente cuando coincide identidad del transform; fallback WeakMap, truncado y limpieza en error, reordenamiento y destrucción. `simulation-worker-runtime.js`: empaquetado síncrono reutiliza comprobación de ancestros activos de padres consecutivos; mantiene filtros de cada Actante y ABI. No guarda caché entre frames.
- Se evaluaron variantes de consultas espaciales (incluidas fusión de rangos de scratch y ruta single-cell), pero no se obtuvo mejora consistente. Se conserva grid/solver/physics.js originales. Integración masiva no recuperada de forma demostrada; no reducir pasos ni carga.

## A/B local Node 22.16.0 (sin GPU física)

| Fixture | .196 P50 | .197 P50 | Orden inverso .196 → .197 |
|---|---:|---:|---:|
| GLB 60.000 vértices, 2,4 M índices Uint16 | 38,667 ms | 5,564 ms | 37,925 → 5,717 ms |
| GLB 530.808 vértices, 2,4 M índices Uint32 | 87,179 ms | 28,397 ms | 88,061 → 28,332 ms |
| Empaquetado Worker real 5.000 cuerpos | 0,854 ms | 0,615 ms | 0,767 → 0,670 ms |
| Ciclo moving 2.500 cuerpos | 4,670 ms | 4,112 ms | 3,649 → 3,910 ms |
| Ciclo moving 5.000 cuerpos | 11,522 ms | 9,835 ms | 9,675 → 9,580 ms |

Geometría sintética, salida exacta. Uint16 asignaciones 16,32 → 6,72 MB (9,6 MB evitados); Uint32 26.585.856 B en ambas versiones, no representa importación real de Krampus ni heap físico. Empaquetado 110 pasos con snapshots (60 medidos) mediante Node worker_threads, paridad Uint32 de cada snapshot; P95 1,951→1,236 ms e inverso 1,325→0,971 ms. Ciclo moving 5.000 P95 13,952→14,324 ms e inverso 12,319→12,264 ms: mixto, no extrapolar a continuidad física. Variantes espaciales descartadas: fusión de rangos P50 1,184→1,195 ms e inverso 0,984→1,012 ms. Nuevos benchmarks internos glb-index, snapshot-pack, physics-islands; no comandos adicionales al operador.

## Evaluación del paralelismo físico

Experimento de 5.000 cuerpos en grupos separados por distancia, 1 vs 2 Workers reales Node, suelo estático replicado; 90 pasos, 50 muestras tras calentamiento, barrera por paso y 240.000 B de estados Float64 de posición/velocidad transferidos por paso. Estados exactos en 90 pasos. P50 8,063→4,582 ms, orden inverso 6,971→6,279 ms; P95 14,921→9,082 ms e inverso 8,689→10,812 ms. No incluye contactos entre grupos, joints, triggers, scripts, snapshots de runtime o GPU. No demuestra mejora en N5030. No se integra segundo Worker de simulación. Para una arquitectura general se requiere diseño y autorización previa: contactos y articulaciones cruzadas, migración/ownership, orden determinista de eventos, barreras, reservas CPU/GPU, memoria duplicada y contención de hilos. Prototipo solo de evaluación, sin dependencias.

## Validación y continuidad

Linux Node 22.16.0: 1128/1128 pruebas (35,555 s), 318/318 producto (15,380 s), 122/122 focalizadas, 369 JS. Regresiones de índices, propiedad de matrices, invalidación y captura. No prueba física Windows/WebGPU. Mantener referencia .184 byte por byte. AGENTS.md SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. No carpeta validation/.

START.bat → Unified Update Lab → Krampus → ejecutar todas las pruebas → descargar solo `xactora-unified-update-0.9.197.json`. Comparar continuidad, deuda, wall Hz, A/B por roles, empaquetado/reconciliación, importación y recargas, heap y liberación; sin modificar puertas. No declarar checkpoint estable hasta evidencia física.
