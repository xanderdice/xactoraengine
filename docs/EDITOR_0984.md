# 0.9.84 — Transform Allocation Efficiency (candidata)

Base: 0.9.83 ZIP SHA-256 `e849269a8e66ccf686eb3a2deda9ea5ed114c294216df818376735a88f860e3f`. Auditoría física del operador: passed true, validationError null, 799870 triángulos, 23 draw calls, CPU submit 0,720 ms, GPU instrumentada 0,458752 ms, frame 16,665 ms, 1061×470; heap inicial 22344945 B/final 36082600 B, GPU contabilizada final 35891916 B; reservas de importación 0. Los dos archivos de consola son idénticos (no dos ensayos). No inferir fuga ni rendimiento comparativo de una muestra.

## Núcleo

`src/core/world.js`: Transform escribe tres escalares directamente en el typed array existente al cambiar TRS. No cambia dirty propagation, revisión, redondeo Float32, posición Float64 tras rebase ni cancelación de override de matriz. `src/core/math.js`: compose escribe los 16 elementos directamente; toma los escalares fuente antes de escribir para mantener alias de buffers. Conserva fórmula Euler XYZ LH, orden column-major, rechazo de salida corta (RangeError), precisión y cola del buffer sin modificar. Sin nuevas estructuras persistentes, cambios GPU, dependencias ni módulos productivos. Elimina hasta cuatro arrays explícitos temporales en la ruta de un TRS completamente cambiado y recomposición; no estimar heap físico ni asignaciones tras optimización JIT. La API prevista usa salida typed array; no se garantiza comportamiento de objetos personalizados con un método set no estándar.

## Benchmark A/B

`node tests/transform-benchmark.mjs /ruta/0.9.83 /ruta/0.9.84` mide setters y actualización de matrices del World real con jerarquías de 4 actantes; 20 calentamientos + 80 muestras, orden alternado, sin GPU/física/disco. Verifica matrices y versiones exactas. Node v22.16.0. P50 índice floor(n*.5), P95/P99 nearest rank. No atribuir mejora al frame completo.

| Actantes | P50 ms base → candidata | P95 ms | P99 ms |
|---|---|---|---|
| 100 | 0,029514 → 0,016614 | 0,383565 → 0,177536 | 0,754613 → 0,369502 |
| 1000 | 0,312557 → 0,158289 | 0,565396 → 0,315781 | 0,687626 → 0,428141 |
| 10000 | 3,317054 → 1,873037 | 4,285211 → 2,495770 | 5,647369 → 3,371395 |

Preliminar A/B: 100 P50 0,057134 → 0,088592 (regresión); 1000 0,291929 → 0,159674; 10000 2,969384 → 1,708099. Medición previa base/base 10000 3,105185 / 3,126714. No ocultar variabilidad del lote pequeño. Test core comprueba fórmula anterior, alias, Float32/64, salida corta, caché dirty y precisión tras origen flotante.

## Regresión DOM

En 0.9.83 la aserción de material inspeccionaba la última captura global, que no identifica necesariamente el canvas publicado. En el mock de GPU, cada readback contiene un ID RGB de la captura; el test lee el canvas del Inspector y comprueba que su captura específica contiene exclusivamente el sujeto Asset preview. Conserva y refuerza la comprobación de aislamiento de sujeto, sin modificar producción, sin asumir orden de thumbnails ni desactivar otras aserciones. No demuestra que esa carrera fuera la única causa histórica. El identificador es exclusivamente de pruebas, no valida píxeles reales de WebGPU.

## Tamaño

JS productivo: src 825554→825935 B (+381 B); suma gzip9 por archivo 280772→280920 B. Editor sin audits 259169 B (gzip9 79950 B) y tools 111776 B (gzip9 35713 B) sin cambios. Total 1196499→1196880 B (+0,0318%). No minificar ni fragmentar código para reducir la cifra. AGENTS.md intacto. Pendiente GPU física y gates de sesión larga, móvil, residencia y gameplay/API/integración; no cerrar backlog general.

## Resultados ejecutados

887/887 Node, 265 JavaScript sintaxis, benchmark MJS sintaxis y 20/20 focalizados core. Chromium DOM completo, Assets Layout y Virtual Layout códigos 0. DOM con 12 ciclos de 4 ediciones + 4 Undo + 4 Redo (144 operaciones): 22 entidades/GUID, 3 mallas/materiales y 0 skin assets constantes; heap tras GC explícito inicial 4986880 B, final 5537188 B, máximo 5892924 B. No demostrar fuga/ausencia de fuga ni comparar heap entre fixtures no controlados. Pruebas con GPU simulada, validación física 0.9.84 pendiente.
