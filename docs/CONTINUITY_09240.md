# Xactora Engine 0.9.240 — Exact Selective IBL Bake (candidata)

## Base aprobada

ZIP original .239 SHA-256 `c143c59ea714ee38b754c8aed829ca5076a199f74c9aebdc1c89f27702478f04`. Informe físico .239 SHA-256 `a387785b480aac8ebe1cf088bf545754aad41710056fbd75d7db5cd6b6539e61`: complete, passed, checkpoint 16/16, strictSimulationContinuity pass, producto 363/363 Windows Node 24.16.0 sin omitidas/canceladas/todo. Physics A/B PASS. Los nueve escenarios de 1000/2500/5000 Actantes reportan 59.945–59.995 Hz de simulación y envío, cero pérdida temporal, presupuestos respetados. No son FPS de pantalla. Islas y física adaptativa not-admitted. Host 68047794176 B, perfil presupuestario reference-4gb sin emulación; no certificación física N5030/UHD605/móvil ni de producto/exportación.

HDR físico: BC6H nativo, panorama 32 B, cubemap 8352 B, 36 caras/mips, error relativo 0.0009765625; retiro/restauración panorama sin alterar IBL, `iblOnDemand` PASS (8352 B iniciales, 0 B retenidos, 32→16→32, tres reaperturas incluyendo reactivación, retiro verificado). Liberación final PASS. La evidencia valida este fixture constante, no todos los HDR ni latencia de HDR grandes.

AGENTS.md leído íntegramente antes de cualquier modificación, hash original `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Edición exclusiva del operador; conservar byte por byte. No se reincorpora CODING_RULES.md. Se mantiene autorización previa sobre residencia IBL bajo demanda; esta entrega no cambia arquitectura/API, dependencias ni caché.

## Implementación

`src/renderer/environment.js`: .239 cocinaba la cadena máxima FP16 antes de seleccionar un perfil menor. Ahora `cubeRows` recibe el perfil solicitado, calcula por cada mip los índices de rugosidad y coordenadas fuente usados por `selectIBLCube`, evalúa esos texels con la misma función GGX y cuantiza cada muestra a FP16 antes de mezclar. Conserva la cadena máxima cuando no se solicita perfil. Comparte `remapMip`, `remapTexel`, `blendHalf` y el recorrido síncrono/asíncrono; no hay segundo algoritmo GGX, caché ni dependencias. Para el perfil de 32 de un máximo 128 se generan 6*(2*32-1)=378 filas de salida frente a 1530 filas del bake máximo anterior, reducción 75.29% de filas; esto no equivale al número de evaluaciones GGX, ya que una fila remapeada puede consultar dos mips fuente. Reserva decoded por tamaño del perfil real; deja de materializar el máximo y el remapeo descartables. Mantiene banda incremental, SH y dominante, BC6H, panorama sin downscale, fallback FP16, cuantización previa a mezcla, cancelación, presupuesto y retiro por fence. Mantiene tamaño máximo declarado en metadatos para reabrir otros perfiles. `setHDR` síncrono y one-shot conservan contratos. No altera ownership, I/O por frame, Clock, física, Worker, escena, editor funcional ni caché BC7.

Unified Update Lab: `nativeTextures.hdrCompression.iblOnDemand.selectiveBake` registra perfil, filas de salida (sin contar llamada final de iterador), pico decoded reservado y tiempo CPU de la etapa de prefiltrado para las cuatro preparaciones recuperables. Comprueba número de filas y reservas finales cero dentro de la misma auditoría HDR existente. Gates 16/16 y una acción/JSON permanecen; ninguna prueba física nueva separada.

## Medición de desarrollo

Linux Node 22.16.0, `tests/hdr-residency-benchmark.mjs <ruta-versión> on-demand`. HDR 1024×512 no uniforme, máximo IBL 128, perfil 64 y luego 32, BC6H, stream 64 KiB, GPU simulada sin copias de upload. Tres corridas por versión, orden A/B, B/A, A/B, sin otras suites activas. Medianas:

| Métrica | .239 | .240 | Variación |
|---|---:|---:|---:|
| Preparación inicial ms | 699.514520 | 413.584089 | -40.876% |
| Cambio de perfil ms | 569.726356 | 161.129569 | -71.718% |
| Pico decoded inicial B | 6693100 | 5906668 | -11.750% |
| Pico decoded reconstrucción B | 6295552 | 5312512 | -15.615% |
| Derivados CPU preparados B | 32928 | 32928 | 0% |
| Derivados CPU residentes B | 0 | 0 | igual |
| GPU contabilizada perfil 64 B | 558172 | 558172 | 0% |
| GPU contabilizada perfil 32 B | 533596 | 533596 | 0% |
| GPU pico contabilizado B | 566524 | 566524 | 0% |
| Pico input inicial B | 327684 | 327684 | 0% |
| Reservas finales input/decoded B | 0/0 | 0/0 | igual |
| Lecturas origen | 2 | 2 | igual |

Tiempos crudos .239: inicial 721.857860 / 625.475731 / 699.514520 ms, cambio 569.726356 / 573.382848 / 544.263095 ms. .240: inicial 428.684857 / 413.584089 / 409.623565 ms, cambio 153.874748 / 170.128397 / 161.129569 ms. Todos los hashes coinciden: perfil 64+SH `014d4e053f4dfd3eebf907fb449647ad2f7d095c8625b327a8d4dec32cf2eb90`, perfil 32+SH `8744ca3e8971ba557ebeccac4094ce741cdf248bca64362690177cbceffccc83`. Otra comparación directa contra el ZIP original .239, HDR no uniforme 32×16, verificó igualdad de cadena completa y de los ocho perfiles 128/64/32/16/8/4/2/1 en BC6H y FP16, SH y dominante. El test incorporado reproduce la paridad de la ruta selectiva contra la cadena completa y valida filas y reservas. No afirmar equivalencia universal de imagen, RAM/VRAM físicas ni mejora FPS; mediciones de reservas explícitas y latencia sintética de desarrollo.

## Auditorías de desarrollo

- Focalizadas environment, hdr-compression, physics-ab, scene-settings: 60/60 PASS. Nueva prueba selectiva de 128 para todos los perfiles, dos formatos, SH/dominante, número de filas y liberación de reservas.
- Producto oficial Linux Node 22.16.0: 364/364, 0 fallos, omitidas, canceladas o todo.
- Regresión integral `node --test tests/*.test.js`: 1226/1226 PASS en primera ejecución, sin omitidas, canceladas ni todo. La intermitencia Worker de .238/.239 no se reprodujo en esta corrida; causa sigue abierta, no se alteraron sus pruebas ni umbrales.
- Sintaxis `node tools/check.js`: 386 JS PASS. Manifiesto candidato regenerado y referencia .184 sin modificar. Validación física .240 no ejecutada en este entorno.

## Pendientes

1. Ejecutar Unified Update Lab .240 completo; comprobar 16/16, continuidad estricta, 364/364 producto, A/B, HDR `iblOnDemand.selectiveBake` y liberación. .239 sigue siendo el checkpoint de desarrollo aprobado hasta recibir evidencia de .240.
2. Medir HDR representativos y pacing reales en hardware objetivo; evaluar coordinación de reaperturas panorama/IBL simultáneas (todavía independientes), preservación ante errores GPU asíncronos e intermitencia Worker si reaparece. No introducir caché persistente nueva ni cambios destructivos de API/ownership. La única fuente Float32 de `setHDR` no recuperable debe seguir disponible.
3. Backlog anterior sin cambios: ASTC móvil, cubemap seis caras, pixelRatio, Horizon AO, GI/volumétricas, probes, auditoría editor, exportación, API/documentación y certificación física por gama. N5030/UHD605/4GB y móviles modestos como objetivo. Mantener todos los contratos/decisiones de CONTINUITY_09239.md y anteriores no sustituidos.
