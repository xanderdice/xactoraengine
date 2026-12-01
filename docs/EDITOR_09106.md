# 0.9.106 — Scene Open Consolidation (candidata)

Base 0.9.105 SHA-256 `f36fe5a40bbaa0c992cb24823977cf5c18d2362ca6e76c334c38dbe77577b9ac`. Dos auditorías físicas 0.9.105 del operador: ambas passed true y validationError null, 799858 triángulos, 23 draws, 1061×464, CPU .515/.415 ms, GPU 2.097152/.983040 ms, frame 16.680/16.625 ms, heap final 38931185/36452552 B, GPU contabilizada final 35782756 B ambas, reservas pendientes cero. Diferencia de timestamps 558.781 s; no demuestra carga continua, estabilidad móvil ni ausencia de fugas.

## Cambio

`EditorProjects.activate()` conserva lectura, validación, resolución de referencias y guardado atómico existentes. `sceneDocument()` devuelve `{...document,assets}`: su único cambio authored/derivado es sustituir `assets`, sin mutar otras propiedades. La comparación de JSON se restringe a las recetas derivadas, en vez de serializar dos veces la escena completa. Ausencia, null, array vacío incorrecto, receta obsoleta y cambios de orden continúan desencadenando la reparación correspondiente. Si no cambian recetas no se reescribe el archivo, incluso con formato externo diferente. La comprobación se refiere a documentos JSON leídos del disco; no se introduce caché ni se omite validación de assets. `sceneCreate`, `sceneSave`, `.mat`, ECS, GPU y formato se conservan. La lectura adicional de escenas del listado permanece: no se pretende resolver todos los costes de apertura en esta entrega.

## Benchmark reproducible

`node tests/editor-scene-open-benchmark.mjs /ruta/0.9.105`. Dos servicios reales en el mismo proceso, orden alternado, 8 calentamientos + 20 muestras por versión y escenario, archivos físicos, una escena v2 por proyecto y un material compartido por todos los actantes (render box). Igualdad del documento, conteo y bytes del archivo comprobados fuera de ventana medida. Dos series independientes en el entorno local; no HTTP, GPU ni instanciación runtime. No se midió heap del servidor.

| Actantes | Bytes escena | Serie | P50/P95/P99 antes (ms) | P50/P95/P99 después (ms) |
|---:|---:|---:|---|---|
|100|62577|1|1.989/2.701/2.754|1.788/2.457/4.253|
|1000|623277|1|10.375/12.526/19.193|7.787/11.175/16.502|
|10000|3799096|1|88.204/119.699/120.351|69.634/91.928/96.893|
|100|62577|2|1.816/3.092/12.419|1.653/2.376/4.687|
|1000|623277|2|9.201/11.189/15.870|7.176/8.488/8.516|
|10000|3799096|2|89.851/120.040/120.596|65.808/86.047/97.665|

Serie 2 P50: -9.0%, -22.0%, -26.8% respectivamente. A 10000 P95 -28.3%; P99 mejora en ambas series. A 100 P99 empeora en serie 1. No prometer una mejora universal ni FPS; la comparación evita serializar dos documentos completos, no las otras lecturas ni validaciones.

## Evidencia

916/916 Node, 45/45 servicio focalizado, 266/266 sintaxis JS y nuevo benchmark `.mjs` comprobado. Nuevo caso v1/v2 con material, metadata de viewport, formato externo conservado, cuatro variantes de recetas ausentes/obsoletas; permanecen las pruebas de sincronización de material de escenas cerradas y 10000 actantes sobre HTTP. Assets Layout y Virtual Layout aprobaron, incluidas selecciones de 10000. Chromium DOM: regresión completa código 0. GPU simulada; pendiente auditoría física 0.9.106, estrés prolongado de historial y gates de estabilidad móvil/escritorio.

JS productivo src 835955 B idéntico (gzip9 por archivo 283612 B), editor sin auditorías 294022 B idéntico, tools 116752→116879 B (+127 B incluyendo comentario). Total 1246729→1246856 B (+127 B, +0.0102%). Sin módulos productivos, dependencias, gestores, shaders, cachés ni procesamiento por frame nuevos. AGENTS.md preservado byte por byte. Vistas ortográficas, timeline/keyframes/curvas y Path Tracing Baker pospuestos. Mantener integración gameplay/juego completo y estabilización como prioridades; no declarar estable.
