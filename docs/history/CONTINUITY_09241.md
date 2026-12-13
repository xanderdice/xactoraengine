# Xactora Engine 0.9.241 — Shared HDR Reopen (candidata)

## Base aprobada

ZIP .240 SHA-256 `bfb9b66ff561c4c3d74066adb4447d68f52e6ea7e9bdbf0b22ff10776f617a78`; informe físico .240 SHA-256 `d74cd1d65bd9e509fcc9c9e815060c8d6ca2e360087532059ced4ede76d4a866`. Complete, passed, checkpoint 16/16, strictSimulationContinuity pass, producto Windows Node 24.16.0 364/364, 0 fallos/omitidas/canceladas/todo. BC6H nativo, error relativo 0.0009765625, retiro/restauración panorama, 0 B derivados IBL recuperables tras upload. Bake selectivo físico fixture constante 8x4: perfil 32 378 filas/15.795 ms, 16 186 filas/7.945 ms, 32 378 filas/16.605 ms y restauración 32 378 filas/16.310 ms. Islas y física adaptativa no admitidas; perfil reference-4gb sobre host de ~63.37 GiB, no certificación N5030/UHD605 ni móvil. .240 checkpoint de desarrollo vigente.

AGENTS.md leído íntegramente antes de modificar y conservado byte por byte: `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Edición exclusiva operador. No se agrega CODING_RULES.md. Mantener continuidad anterior (CONTINUITY_09240.md y previas), Clock único, Worker autoritativo, GPU en Main, cero nueva caché persistente, sin dependencias ni escritura obligatoria. Preservar setHDR síncrono y fuente Float32 no recuperable.

## Implementación

`src/renderer/environment.js`: cuando en la misma preparación se requiere restaurar panorama y falta el perfil IBL de un origen reabrible, se utiliza el trabajo IBL existente con una sola reapertura combinada. `reopenCombined` es capacidad opcional del descriptor preparado, suministrada por loadHDR y ProjectResources; los descriptores anteriores conservan su comportamiento. Las rutas sky-only e IBL-only siguen siendo las mismas. No nuevo decodificador, scheduler, caché ni I/O por frame. Ambas referencias de tarea comparten promesa y señal de cancelación. Si cambia la visibilidad, perfil o fuente, el trabajo combinado se cancela y el consumidor todavía necesario vuelve a solicitar su ruta cuando corresponda; los resultados tardíos no publicados se retiran por fence. Error explícito sin reintentos en cada frame; conservar cubemap anterior durante la reconstrucción. El trabajo combinado retrasa la publicación del panorama hasta finalizar la preparación IBL; una falla del trabajo conjunto deja ambos intentos fallidos (sin reintentos automáticos). Solicitudes escalonadas ya en vuelo no se fusionan; preserva simplicidad y cancelación. El manejo de errores GPU asíncronos de cubemap sigue pendiente.

`src/assets/project-resources.js`: las tres rutas comparten lectura de identidad y prepareHDR existente. `editor/audits/texture-audit.js`: nueva comprobación `nativeTextures.hdrCompression.iblOnDemand.combinedReopen`, con una apertura, cero aperturas individuales, perfil 16, paridad de radiancia en GPU, retiro, 0 B de derivados y sin lectura en frames estables; dentro de misma acción/JSON, gates intactos. Pendiente ejecución física.

## Comparación de desarrollo

`node tests/hdr-residency-benchmark.mjs <ruta-versión> combined`: HDR 1024x512 no uniforme, máximo IBL 128, perfil activo 64→32 al mismo tiempo que se restaura panorama oculto, BC6H, 64 KiB stream, GPU simulada sin copias de upload. Linux Node 22.16.0, tres corridas por versión alternadas A/B B/A A/B. Medianas:

| Métrica | .240 | .241 | Variación |
|---|---:|---:|---:|
| Aperturas durante transición | 2 | 1 | -50% |
| Filas decodificadas durante transición | 1024 | 512 | -50% |
| Pico agregado reserva input B | 589832 | 327684 | -44.44% |
| Pico agregado reserva decoded B | 5714156 | 5710060 | -0.07% |
| Latencia conjunta ms | 210.86259 | 208.815244 | -0.97% |
| GPU contabilizada final B | 533596 | 533596 | igual |
| GPU pico B | 566524 | 566524 | igual |
| Derivados CPU residentes B | 0 | 0 | igual |

Tiempos crudos .240: 213.873170, 206.463499, 210.862590 ms; .241: 218.267409, 208.815244, 198.961951 ms. Hash perfil 64+SH `014d4e053f4dfd3eebf907fb449647ad2f7d095c8625b327a8d4dec32cf2eb90`, perfil 32+SH `8744ca3e8971ba557ebeccac4094ce741cdf248bca64362690177cbceffccc83` iguales en seis corridas. Reservas finales input/decoded 0/0. No mejora de latencia estadísticamente certificada; las categorías son reservas explícitas, no memoria física ni FPS. Pruebas adicionales comparan byte por byte los uploads del perfil IBL BC6H/FP16, cancelación tardía y error de identidad.

## Auditorías

Focalizadas environment, hdr-compression, physics-ab, scene-settings 63/63; producto oficial 367/367 sin fallos/omitidas/canceladas/todo, Linux Node 22.16.0. Sintaxis 386 JS. Regresión por defecto: alcanzó los 1229 tests con fallo de `opt-in Engine worker scene automatically pumps controls, independent of GPU admission, and closes without a local Clock` (Worker session input, backpressure or clock ownership), sin resumen por límite del entorno. Segunda corrida completa con `--test-concurrency=4`: 1228/1229, mismo test, condición `comparison.results.every(r=>r.frames>1&&r.fixedSteps>0&&r.droppedSimulationTime===0&&r.frameIntervalsMs.samples===r.frames-1)` no satisfecha. Aislada con filtro exacto: PASS en .240 y .241. Tercera corrida serial interrumpida por límite del entorno sin resumen (hasta test 411 sin fallo registrado). No se alteró Clock, Worker, física, prueba ni umbral. No afirmar regresión integral PASS; causa de intermitencia pendiente. Candidata requiere validación física, no sustituye checkpoint .240.

## Pendientes

- Unified Update Lab .241 completo (16 gates, producto 367/367, `combinedReopen`, continuidad estricta, referencias A/B), investigar intermitencia Worker y evitar acumular regresiones. Validar errores GPU asíncronos, HDR representativos y pacing físico en N5030/UHD605/4GB y móvil; medir lectura escalonada si se justifica.
- Backlog anterior sin cambios: ASTC móvil, cubemap seis caras, pixelRatio, Horizon AO, GI, volumétricas, probes, editor, exportación, API/documentación, certificación por gama. No introducir nueva caché ni cambiar AGENTS.md.
