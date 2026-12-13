# Xactora Engine 0.9.239 — On-Demand IBL Residency (candidata)

## Base aprobada y autorización

ZIP base .238 SHA-256 `e6754b2bc9fa76d0f18956fc65451600b5a812db0a761826bb020bddec288b18`. Informe físico .238 SHA-256 `993c39bb565417510917f90ac442c73ed65d47fbbd652ed03f89850ad6e22a27`: complete, passed, checkpoint 16/16, continuidad estricta PASS, producto 356/356 sin omitidas/canceladas, A/B y A/B concurrente PASS. HDR nativo BC6H PASS: error relativo 0.0009765625, seis caras y seis mips, 11520 B CPU de perfiles únicos, panorama 32 B retirado/restaurado sin cambiar IBL, liberación final PASS. Islas y física adaptativa no admitidas por hardware-hint; no son puertas omitidas de checkpoint. Perfil presupuestario reference-4gb sin emulación, no certificación física N5030/móvil (host 68047794176 B; sin medición de memoria física atribuible ni FPS de pantalla). Operador autoriza la residencia IBL recuperable bajo demanda y la transición de calidad asíncrona planteadas en .238.

AGENTS.md leído íntegramente antes de modificar, hash original y final `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Edición exclusiva del operador; sin cambios. No reincorporar CODING_RULES.md. No cambiar Clock, Worker, física, presupuestos, identidad, formatos de escena, exportación o BC7 persistente existente.

## Implementación

- Un único cargador incremental `prepareEnvironmentHDRStream` permite solicitar exactamente un perfil IBL. Conserva el mismo bake de resolución máxima y remapeo de rugosidad para obtener bytes idénticos al perfil .238, tanto FP16 como BC6H. No se reduce la resolución del panorama. El modo genérico sin `profileSize` conserva la preparación de todos los perfiles, útil cuando no hay origen reabrible. Sin otra implementación de GGX, SH o compresión.
- `loadHDR` URL y ProjectResources por identidad reabrible preparan sólo el perfil requerido (escena: calidad autorada; URL: tamaño solicitado). Tras transferir todas las caras y mips a GPU, se liberan referencias CPU a FP16/BC6H, incluida la variante activa. Se conservan identidad, dimensión, SH y dominante necesarios; los bytes de SH, metadatos, probes, URL y buffers prestados no forman parte del diagnóstico de derivados. No hay nueva caché ni escritura obligatoria.
- Cambiar de calidad, reactivar IBL o reconstruir su array por cambios de probes requiere recuperar el perfil por origen. Un intento por transición observada; se mantiene el cubemap activo mientras se prepara el siguiente, se publica al preparar el frame y se retira el anterior tras fence. Se cancelan solicitudes obsoletas; no se publica un resultado de otro origen/perfil. Regresar a la calidad todavía residente cancela la reconstrucción innecesaria. Error de lectura, discrepancia de dimensiones/SH, denegación de presupuesto o excepción síncrona de upload se reportan sin repetir IO en cada frame. El diagnóstico `environmentIBLResidency` expone tamaño pedido, residente, estado y error cuando corresponda. Los probes opcionales respetan el presupuesto incluyendo reservas LOD pendientes en el camino recuperable. No se mantiene una referencia adicional al origen anterior por el mero retiro de su cube.
- Si el fondo nativo visible está recargándose y la iluminación está desactivada, no se inicia un segundo bake IBL sólo por ese fallback temporal. El cube disponible se conserva hasta terminar la recarga. Si no se necesita cube, se libera el conjunto recuperable y se mantiene el fallback mínimo. Si tanto panorama como iluminación son requeridos tras haber sido retirados, sus reaperturas siguen siendo independientes; el presupuesto de importación es compartido. La fusión de ambas lecturas en ese caso puede estudiarse más adelante sin cambiar la semántica de cancelación y fallback. No se ha implementado un hash integral del origen por streaming: comparación de dimensiones y SH detecta cambios observables, no cualquier modificación de contenido; al editar el origen debe recargarse el asset.
- Historial de escenas mantiene identidad y metadatos HDR, no perfiles de CPU ni panorama GPU de assets que sólo están en undo/redo. Restauración por ID usando el cargador existente. El editor transmite las preferencias de iluminación validadas al motor; no gestiona ni duplica el sistema de residencia.
- `setHDR(width,height,pixels)` conserva el contrato síncrono y los píxeles Float32 prestados y no recuperables. Comparte la transición de ownership y algoritmos IBL del núcleo; no puede liberar el único origen de floats sin romper mutabilidad/rebake. No se fuerza conversión RGBE, Promise, lectura inventada de disco, transferencia destructiva ni cambio de precisión. Este camino sigue separado de la decodificación incremental porque ya recibe datos decodificados. Eliminar sus floats requeriría un nuevo contrato explícito de origen/ownership, no una optimización transparente.
- Unified Update Lab: se conserva la acción única, informe único y los 16 gates existentes. Se extiende el audit HDR físico existente (mismas verificaciones previas de muestreo, mips, perfiles one-shot, retiro de panorama) con conmutación 32→16→32, radiancia de caras/mips en GPU, liberación CPU, número de lecturas, retiro diferido y desactivación/reactivación IBL. Nuevo campo `nativeTextures.hdrCompression.iblOnDemand` dentro del mismo informe, sin nueva puerta independiente. Identidad A/B candidata actualizada, referencia .184 intacta. Ninguna dependencia nueva.

## Medición de desarrollo reproducible

Linux, Node 22.16.0, HDR sintético no uniforme 1024×512, resolución máxima IBL 128, perfil inicial 64 y luego 32, BC6H, stream en bandas de 64 KiB, GPU simulada sin copias de upload. Una corrida por versión; mediciones de reserva explícita y buffers de perfiles, no heap total ni RAM/VRAM físicas. El script existente admite la comparación:

- `node tests/hdr-residency-benchmark.mjs <ruta-a-0.9.238> profile`
- `node tests/hdr-residency-benchmark.mjs . on-demand`

| Métrica | 0.9.238 | 0.9.239 | Diferencia |
|---|---:|---:|---:|
| CPU derivados preparados (antes de upload) | 175488 B | 32928 B | -81.236% |
| CPU derivados retenidos con IBL activo | 175488 B | 0 B | -100% |
| CPU derivados retenidos tras conmutar 64→32 | 175488 B | 0 B | -100% |
| Pico reserva decoded inicial | 6693100 B | 6693100 B | 0% |
| Pico reserva input inicial | 327684 B | 327684 B | 0% |
| Reservas iniciales finales input/decoded | 0/0 B | 0/0 B | 0 |
| GPU contabilizada perfil 64 | 558172 B | 558172 B | 0% |
| GPU contabilizada perfil 32 | 533596 B | 533596 B | 0% |
| Pico GPU contabilizado | 566524 B | 566524 B | 0% |
| Tiempo preparación inicial | 721.194 ms | 693.867 ms | -3.789%, no concluyente |
| Tiempo cambio de calidad | 0.050 ms | 588.373 ms | coste de reapertura y reconstrucción |
| Pico reserva decoded durante reconstrucción | 0 B | 6295552 B | nueva operación temporal |
| Lecturas del origen inicial + cambio | 1 | 2 | +1 por transición, ninguna en régimen estable |

SHA-256 del perfil BC6H y SH (idéntico en .238/.239): 64 `014d4e053f4dfd3eebf907fb449647ad2f7d095c8625b327a8d4dec32cf2eb90`; 32 `8744ca3e8971ba557ebeccac4094ce741cdf248bca64362690177cbceffccc83`. Las pruebas focalizadas comparan todos los bytes de perfiles 32/16/8/2/1 en BC6H/FP16 y los datos realmente entregados al mock GPU. Se preserva calidad final en los fixtures; no se certifica paridad visual general sin GPU real. La latencia asíncrona varía según disco/red, CPU, carga y hardware; no es una pausa de render medida. El bake máximo se conserva por paridad exacta, por eso el pico temporal no baja. No se afirma una mejora en FPS ni reducción global de RAM/VRAM.

## Auditorías de desarrollo

- Focalizadas `environment`, `hdr-compression`, `scene-settings`, `physics-ab`: 59/59, incluye siete nuevas pruebas de producto: paridad BC6H/FP16, cancelación y fallo sin polling, presupuesto, historial, retorno al perfil residente, URL, fondo-only. Las pruebas .238 de cola compartida y compatibilidad síncrona se conservan.
- Suite oficial `auditProduct`: 363/363, 0 fallos/omitidas/canceladas/todo, Linux Node 22.16.0. Sintaxis 386 JS y benchmark MJS: PASS.
- Regresión integral de la candidata final: primera 1224/1225, fallo temporal de `tests/engine-lifecycle.test.js:193`, `Worker session input, backpressure or clock ownership` en `editor/audits/worker-scene-audit.js:418:329`, igual que la intermitencia registrada .238. Aislada 1/1 PASS en .238 y .239. Repetición integral con comando idéntico 1225/1225, sin omitidas/canceladas. Una corrida previa antes de la comprobación extra de fondo-only obtuvo 1224/1224. La causa exacta de la intermitencia permanece abierta; no se tocaron física, criterios, umbrales ni pruebas del Worker. La ejecución oficial de producto iniciada tras la primera regresión fue interrumpida por límite del entorno; sólo se usa el resultado completo posterior 363/363.
- Se verificó identidad candidata A/B y referencia .184 sin modificaciones, hash AGENTS, integridad ZIP y ausencia de validation/. No se ejecutó Unified Update Lab completo en Windows/WebGPU real .239; errores GPU asíncronos y latencia/pacing físicos necesitan esa validación. La comprobación de preservación ante upload-failed local cubre denegación de presupuesto y excepciones síncronas, no certifica todos los errores asíncronos de driver.

## Próximo paso y pendientes

1. Ejecutar Unified Update Lab .239 completo con una acción/JSON. Confirmar 16/16, continuidad estricta, 363/363 producto, HDR nativo `iblOnDemand`, A/B y estabilidad. Verificar visualmente cambio de calidad y latencia en HDR grandes, sin confundir presupuesto 4 GB con hardware de gama baja. .238 permanece como checkpoint aprobado hasta recibir evidencia .239.
2. Investigar la intermitencia del Worker si reaparece, con evidencia y sin rebajar gates. Evaluar coste y necesidad de optimizar el bake angular bajo demanda y coordinar lectura conjunta cuando se reactivan ambos consumidores. No añadir caché persistente nueva ni sacrificar calidad.
3. Continuar backlog aprobado: ASTC móvil, cubemap seis caras, pixelRatio, Horizon AO, GI/volumétricas, probes; auditoría integral del editor, exportación, API/documentación, certificación física por gama. Mantener N5030/UHD605/4GB y móviles modestos como referencia de optimización. No declarar 1.0 ni certificación universal; mantener los pendientes y decisiones anteriores no sustituidos.
