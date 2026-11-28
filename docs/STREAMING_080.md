# 0.8.0 — Entrada GLB acotada y cancelable (E)

D se cierra para el alcance básico validado en escritorio, no para el alcance ambiental avanzado ni la certificación móvil. Las tres corridas nativas 0.7.7 (Lighting Lab; la tercera tiene una malla adicional) suman 231 aprobadas, 0 bloqueantes, 3 fallos experimentales UV2 conocidos y 24 omitidas. Las tres pruebas de agua tienen HDR repetido/restaurado exacto, sin recursos/draws/dispatches adicionales respecto al material PBR equivalente; P50 y P95 idénticos entre modos dentro de cada prueba. Las nubes sí tienen coste detectable en las tres nuevas pruebas (P50 +62.5%, +25%, +100%); conservar opción OFF y medir en móvil. No inferir causalidad de comparaciones de sesiones distintas.

## Cambios del núcleo

- `engine.loadGLB(input,{maxInputBytes,signal})`: límite por archivo de origen, por defecto `resourcePolicy.streamingSourceBudget()` al inicio de la importación. Perfil auto con memoria pequeña (<=2 GiB de hint): 24 MiB; medio/desconocido: 64 MiB; grande (>=8 GiB): 128 MiB. Los perfiles de calidad ya existentes modifican los límites. `maxInputBytes` permite override positivo entero en bytes, incluso superior al valor automático; responsabilidad del llamador. `loadGLBAnimationClips` usa 64 MiB por defecto, acepta los mismos dos parámetros. Esto cambia la admisión de GLB grandes antes ilimitados; se pueden particionar offline o aumentar explícitamente el límite cuando el hardware lo permita.
- `src/assets/asset-input.js` comparte el lector acotado para GLB y WGLM. Rechazo por Content-Length sin Content-Encoding cuando está disponible, y por bytes reales recibidos aunque no haya cabecera. Blob se comprueba antes de leer. Buffer/typed view se admite sin copiar contenido. WGLM mantiene su límite fijo de 48 MiB, checksum y fallback semántico existentes. No se modifica el formato de archivos. Los planes WGLM en objetos JS conservan validación previa.
- `CooperativeWork` posee señal AbortController, también enlazada a la señal opcional del llamador. Engine cancela sus importaciones activas al disponer o perder dispositivo; fetch recibe señal y el lector cancela/libera lock al salir. Los checkpoints existentes comprueban cancelación. `lastGLBImport.input` y `model.importPerformance.input` reportan bytes y límite después de una lectura aceptada. Rechazos previos a parsing no asignan entidades ni GPU. No se añade ningún trabajo por frame ni pipeline.
- Límites: el lector conserva chunks y puede necesitar una copia contigua final (hasta aproximadamente dos veces los bytes fuente admitidos, además de buffers del navegador). No es un límite de RAM total, geometría/texturas descomprimidas, ni reserva agregada entre importaciones simultáneas. Blob.arrayBuffer, procesamiento CPU síncrono, decodificación y trabajos de workers ya en curso no se interrumpen instantáneamente; check cooperativo posterior. No hay timeout automático, HTTP Range, caché persistente ni streaming parcial de GLB todavía. La cancelación posterior a la resolución del modelo no destruye ese modelo ni cancela automáticamente trabajos LOD opcionales que sobreviven al import.

```js
const controller = new AbortController();
const pending = engine.loadGLB('/assets/world.glb', {
  maxInputBytes: 64 * 1024 * 1024,
  signal: controller.signal
});
// Para cancelar una importación todavía pendiente: controller.abort();
const model = await pending;
```

## Validación

661/661 Node tests; 219 JS syntax checks. Pruebas nuevas: buffers/views/Blob, cabecera declarada, sin cabecera, codificación, límite real, cancelación del stream, 404, cap por perfil, preaborto y abortar fetch pendiente mediante señal externa y ciclo de vida real Engine con dispositivo simulado, Fetch real con data URL. `Animated GLB GPU audit JSON` incluye `input` con límite, bytes, capped, aborted, noRejectedAllocations; comprueba rechazo real del GLB por URL sin asignaciones y reintento con import normal y skinning previo. No se ha ejecutado WebGPU nativo 0.8.0 en este entorno. No se promete reducción de FPS ni RAM física. Núcleo 85→86 JS, 707349→709280 B (+0.273%), gzip9 por archivo 243902→244728 B (+0.339%), 4 archivos modificados y 1 módulo compartido nuevo. Sin managers/dependencias nuevos.

## Siguiente

E: priorizar presupuesto agregado de entradas/decodificación, carga y cancelación regional, caché y compresión multiplataforma donde haya beneficio medido. Verificar recorridos largos City/Mountain y móvil real. Después F–J (runtime juego, escenas/API, editor, integración/publicación). Path Tracing Baker pospuesto.
