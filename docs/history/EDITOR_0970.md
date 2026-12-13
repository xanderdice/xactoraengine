# 0.9.70 — Optimización incremental de editor

## Contrato y alcance

`AGENTS.md` es de edición exclusiva del usuario: no se modifica. Núcleo `src/` intacto, sin nuevas dependencias, formatos persistentes o módulos JavaScript. El editor sigue siendo consumidor del mismo World, renderer, codec y ProjectSession. No se cambia la autoridad `.mat`, sincronización diferida de escenas ni GUID. Build, networking y demás tareas previamente pospuestas continúan pospuestas.

- `assets.js` actualiza únicamente atributos de selección que cambian en filas montadas; no reconstruye la lista, encabezado ni observador. Nuevas filas leen la selección vigente. `hierarchy.js` actualiza selección del mismo objeto de opciones usado por VirtualRows y conserva reveal, scroll, expansión y drag. Sin filtro, un solo recorrido cuenta y aplana el árbol visible, sin Set de coincidencias. Con filtro se preserva la semántica anterior, incluidos términos que coinciden en diferentes campos.
- `main.js` actualiza selección de escenas y jerarquía sin reconstrucción por selección simple. Edición TRS actualiza campos e historial sin remonte; lee vectores actuales, no valores capturados al crear controles. Guardado FIFO, captura/rollback, undo/redo y edición estructural conservan sus contratos.
- `material.js` reutiliza el selector virtualizado de assets (tipo texture); cada slot tiene botón de asignación y retirada. El servicio `textureAssets` admite lista acotada de IDs válidos según los slots existentes y resuelve rutas sin listar todos los assets. Catálogo completo al abrir diálogo; mismo formato de respuesta para llamadas anteriores. Se conserva nombre/ruta, identidad y cambio de mapas, preview y autoguardado. No se mantienen miles de option por material.
- `scheduleFolderPreviews` admite hasta 16 trabajos especulativos pendientes; rellena mediante iteradores por lote/progreso; los trabajos visibles/seleccionados pueden exceder dicho límite porque mantienen prioridad y no se descartan. Se conserva PreviewQueue, caché 64 y cancelación; no se crea otra cola. No es un límite global de todos los tipos de trabajo.
- Auditoría nativa e input se importan bajo demanda; audio permanece estático para preservar el gesto de activación. Sigue un solo comando Ayuda → Auditar editor.

## A/B reproducible

Mismo entorno Chromium headless, módulos reales mediante import map, sin GPU, HTTP ni medición de latencia de red en el microbenchmark. Selección: catálogo de 10.000 actantes y 10.000 assets, 40 operaciones cada panel, primeras 5 descartadas para percentiles; comparación dentro de la misma ventana virtual. Medir `performance.now()` sólo alrededor de la operación JS/DOM, no paint ni Inspector completo. Material: 12 construcciones por tamaño de catálogo, primeras 2 descartadas; P50/P95 de 10 muestras, sin consultas de disco. Un tiempo de 0 indica resolución del reloj, no coste nulo. En las pruebas nuevas se comprueba remonte al desplazar y conservación de selección.

| Operación | 0.9.69 P50/P95 ms | 0.9.70 P50/P95 ms | Remontes de fila (40) |
|---|---:|---:|---:|
| Jerarquía | 8.0 / 8.8 | 0.1 / 0.4 | 40 → 0 |
| Assets | 12.6 / 22.4 | 0 medido / 0.2 | 40 → 0 |

| Texturas | Nodos DOM 0.9.69 → 0.9.70 | Options | P50 anterior → nuevo (ms) | P95 anterior → nuevo (ms) |
|---:|---:|---:|---:|---:|
| 10 | 178 → 115 | 80 → 3 | 0.6 → 0.4 | 1.1 → 0.7 |
| 1.000 | 7.108 → 115 | 7.010 → 3 | 54.3 → 0.4 | 76.8 → 0.6 |
| 5.000 | 35.108 → 115 | 35.010 → 3 | 315.8 → 0.5 | 344.5 → 0.7 |

El Inspector con 5.000 texturas monta 99,67% menos nodos; no equivale a una reducción medida de heap físico. Los selectores mantienen la opción de elegir cualquier textura válida; el diálogo virtualizado monta sólo su ventana. El test A/B utiliza el catálogo completo como argumento en ambas versiones, aunque en producción el candidato resuelve sólo las rutas asignadas. Reproducción: `XE_BASELINE_ROOT=/ruta/xactora-engine-0.9.69 python tests/editor-virtual-layout.py` y `python tests/editor-virtual-layout.py`; en Windows establecer la variable de entorno equivalente. Test de nombre explícito aislado de GUID: el modo inteligente permite coincidencias cruzadas; los GUID aleatorios pueden contener los dígitos buscados, por lo que no se debe afirmar cardinalidad exacta de una consulta multicanal. Se mantiene cobertura separada de búsqueda por GUID, filtros combinados y nombres.

## Tamaño y auditoría

| Subsistema JS | 0.9.69 bytes | 0.9.70 bytes | gzip9 por archivo anterior/nuevo |
|---|---:|---:|---:|
| src | 824.052 | 824.052 | 280.364 / 280.364 |
| editor principal (16 módulos) | 244.884 | 248.454 | 75.817 / 76.726 |
| tools | 108.932 | 109.294 | 34.991 / 35.083 |

El código fuente no disminuyó; incorpora controles, admisión acotada y actualización incremental que eliminan trabajo repetido. No minificar manualmente ni perseguir una reducción arbitraria de líneas. Análisis de 259 módulos y 1.053 aristas únicas de imports relativos literales (incluidos dynamic imports): sin destinos ausentes ni ciclos detectados. Alcance no demuestra ausencia absoluta de código muerto o duplicaciones semánticas. Hash AGENTS.md SHA-256: `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

## Límites y pendientes

No se cambia serialización transaccional de Undo/Redo: requiere medir coste y preservar rollback; no se evita aún la invalidación global de miniaturas cuando cambian materiales compartidos, porque faltaría resolver dependencias de previews no residentes de manera segura. Consolidación adicional de campos/formularios y reparto de main.js sólo si se identifica una duplicación real; no añadir una biblioteca de UI. No se midió heap global del navegador, ni GPU física en este entorno. Auditoría nativa del operador 0.9.69 aprobada; para 0.9.70 ejecutar Ayuda → Auditar editor y remitir consola. Certificación prolongada/móvil pendiente.

## Resultados de pruebas de entrega

- `npm test`: 868/868, código 0. `npm run check`: 259 archivos JS, código 0 (repetida tras la integración final de selección).
- `python tests/editor-dom.py`: código 0 en regresión completa final, incluyendo TRS incremental, autoguardado FIFO, asignación y retirada de mapas, proyecto y escenas, audio real, input sintético, reimportación, previews y prefabs. WebGPU/LocalStorage simulados.
- `python tests/editor-assets-layout.py`: código 0, caché acotada, concurrencia y layout. `python tests/editor-virtual-layout.py`: código 0, benchmark A/B código 0 en ambas versiones, 10.000 actantes y assets, 53 y 84 filas/elementos máximos en ventana inicial, drag entre clusters y selección preservada.
- La primera ejecución del stress de búsqueda falló por una expectativa de cardinalidad con campos múltiples; se aisló el filtro de nombre en el test, sin modificar semántica del motor. Los primeros tests DOM usaban controles select y se adaptaron a los botones y diálogo compartido; se preservaron las comprobaciones de persistencia, textura GPU simulada, reemplazo y liberación. El primer benchmark de selección incluyó una fila reparentada fuera de la ventana; la comparación final utiliza filas del mismo cluster.
- No se ejecutó WebGPU física 0.9.70; no promover a versión estable. Los resultados del A/B son operaciones aisladas, no una medición de heap total ni FPS.

## Imágenes de entorno y cubemaps (.250)

En el inspector de escena activa, environment → background → Imagen de entorno admite panorámicas HDR, PNG, JPG/JPEG y WebP; LDR opaco 2:1. Importá primero las seis caras cuadradas de igual tamaño si usás cubemap. Pulsá Crear cubemap…, elegí el nombre y los assets `right`, `left`, `up`, `down`, `front`, `back`; luego Crear y aplicar cubemap. Se guarda un descriptor `.env.json` por GUID en la carpeta de assets actual. El tipo serializado `hdr` se mantiene por compatibilidad. El IBL se activa independientemente en lighting y usa la fuente seleccionada. No se generan nuevas cachés ni se duplican imágenes. Se crean descriptores nuevos, no edición in-place; si la validación de imágenes falla no cambia el entorno activo. Las imágenes de un entorno residente no pueden reemplazarse hasta descargar entorno e historial. Exportación lleva fuentes y descriptor; el motor no depende del editor. [Contrato de orientación, API y límites](CONTINUITY_09250.md).
