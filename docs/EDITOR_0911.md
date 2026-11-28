# 0.9.11 — Texturas externas y materiales PBR de proyecto

## Contrato y alcance

- Se conserva `.material.json` versión 1: los documentos anteriores siguen siendo válidos y conservan defaults. Campos opcionales: `maps` (slot → ID persistente registrado en project.json), `emissiveColor` RGB lineal HDR 0–65504, `alphaMode` opaque/mask/blend, `alphaCutoff` 0–1, `normalScale` 0–65504, `aoStrength` 0–1. Los antiguos editores 0.9.10 no reconocen los campos nuevos; no se promete compatibilidad hacia atrás del archivo ampliado con un lector antiguo. Escena v1/v2 no cambia. Ejemplo:

```json
{
  "version": 1,
  "baseColor": [1, 1, 1, 1],
  "roughness": 0.65,
  "metallic": 0.1,
  "maps": {"texture": "asset-00000000-0000-4000-8000-000000000001"},
  "alphaMode": "opaque",
  "emissiveColor": [0, 0, 0]
}
```

- Slots: `texture` y `emissiveMap` sRGB (RGB), `normalMap` lineal con mips renormalizados para imágenes raster, `ormMap` lineal (R AO/G roughness/B metallic), `aoMap` lineal (R, reemplaza AO de ORM). Emisión HDR necesita factor emisivo distinto de cero. El color por instancia sigue tintando la base. Los modos alpha y limitaciones de transparencia/LOD/sombras son los ya existentes en renderer. No se agrega pipeline ni ABI. JPEG/PNG/WebP pasan por `decodeGLBImage` y `TextureManager.rgbaAsync`, KTX2 por `renderer.loadKTX2` con verificación del espacio de color; sus mips vienen authored, no se regeneran. GIF, otros formatos y KTX2 incompatibles se rechazan en la asignación. Basis requiere que el motor ya tenga el transcoder local configurado; el editor no lo instala. Canvas fallback puede introducir las mismas limitaciones de precisión de canales/alpha que el decoder existente. No hay edición de samplers, UV transform, shaders personalizados, material GLB incrustado, transmisión, preview de esfera o thumbnails reales en este bloque.
- Flujo: importar imágenes desde selector; crear material; seleccionar y Editar material; elegir mapas por nombre/ruta registrada (incluye carpetas registradas); Guardar material; Aplicar a entidad seleccionada. Actualizar texturas refresca las opciones registradas sin polling. Los archivos aún no registrados se incorporan al listar su carpeta o importar; no se escanea todo el disco. El ID permanece al mover/renombrar; guardar valida extensión, existencia y confinamiento. El servidor no decodifica imágenes ni ejecuta scripts. Si un archivo registrado desaparece, falla al cargar/guardar; no se inventa fallback silencioso. El contenido externo modificado no se reimporta automáticamente. Las referencias a imágenes dependen del material, no se duplican en escena.
- Cada material posee token para el TextureManager. Un cambio de mapas prepara nuevo material y propietario antes de guardar, comparte handles por contenido/receta nativa, publica tras persistencia y reasigna instancias vivas; el propietario previo se libera después. Si falla carga o persistencia, se limpia el nuevo propietario y conserva el anterior. Para edición sin cambios de IDs/slots se reutiliza propietario y handles sin leer imágenes. El mapa local de slots solo guarda referencias; el TextureManager conserva identidad, mips, recursos y owners. Al cambiar de proyecto se dispone después de destruir la escena antigua. Cache de materiales/modelos permanece hasta cambio de proyecto/cierre; sin eviction de proyecto. Para cambios de mapa se admite solapamiento transitorio. `CooperativeWork` y `ResourcePolicy` contabilizan entrada y RGBA decodificada en operaciones de autoría; el presupuesto de residencia del TextureManager sigue vigente. El transporte base64, RAM temporal del decoder, mipmaps/backing y transcodificación KTX2 no equivalen a un límite total de RAM física. El límite de archivo existente de 16 MiB no cambia.
- Sin modificaciones de ECS, escena, renderer, shaders, GLB loader, clock, audio, físicas, lightmaps o demos. Sin nuevas dependencias ni APIs externas. No se modifica Path Tracing Baker. No se crea otro cache/decoder de texturas. El servidor sigue local y validado, sin exponer archivos arbitrarios.

## Evidencia y reproducción

- Base 0.9.10 reproducida: 727/727. 0.9.11: 731/731 y 249 checks. Cuatro regresiones adicionales: schema y rechazo de valores, integración de TextureManager/Renderer/ECS reales con GPU simulada, rollback parcial/espacio de color, persistencia y confinamiento de IDs. Se conservaron pruebas antiguas. El fixture KTX2 de dos materiales comparte dos handles por 512 B lógicos; dos copias independientes de esos mismos datos ocuparían 1024 B (comparación teórica −50%, no VRAM física). Al eliminar ambos propietarios, 0 bytes; rollback conserva propietario válido. El fixture de parámetros sin cambio de mapas comprueba 0 nuevas lecturas.
- `python validation/editor-dom-0.9.11.py`: Chromium, decoder PNG real, ECS/importador GLB y TextureManager reales, HTTP real a proyecto temporal, dispositivo GPU/material de test simulados; importación, asignación sRGB/normal, rename, cierre/reapertura, borrado de mapas, 40→0 bytes lógicos, cero errores de página. No rasterización real. El navegador bloquea navegación a localhost (`ERR_BLOCKED_BY_ADMINISTRATOR`), incluso en prueba directa. Sin FPS, HDR, GPU timestamps, prueba móvil o Windows.
- `node validation/benchmark-material-0.9.11.mjs`: 100 muestras por modo tras 5 calentamientos por bloque, orden AB/BA, KTX2 256x256 RGBA8 in-memory, GPU simulada. A reconstruye material y relee mapa aunque no cambió (camino inicial 0.9.11 con reuse desactivado); B reutiliza propietario y mapa. No compara FPS ni versiones 0.9.10/0.9.11 funcionalmente distintas; no incluye latencia HTTP/disco real. P50 17.822→0.008 ms (-99.96%), P95 23.720→0.187 (-99.21%), P99 26.076→0.314 (-98.80%), 100→0 lecturas. Resultados exactos en JSON. Ambos modos conservan 262144 B de textura residente y liberan a cero.
- `validation/release-0.9.11.json` incluye tamaños, benchmark, resultados, arquitectura estática aproximada (no prueba ausencia de duplicación semántica). Núcleo byte idéntico a 0.9.10; no trabajo adicional por frame para el runtime. Auditoría manual limitada a material, proyecto, ownership y contratos pertinentes, no auditoría exhaustiva de todos los subsistemas.

## Validación nativa solicitada

1. Extraer en carpeta nueva, ejecutar START.bat; confirmar versión 0.9.11 y puerto real (normalmente 8911). Abrir `/editor/`. Node >=20.
2. Abrir proyecto nuevo o de prueba; importar PNG de albedo y normal (preferentemente archivos diferentes) y GLB rígido. Crear material, elegir mapas y guardar; aplicar al cubo o malla seleccionada. Comprobar tintado, roughness/metallic, normal, emisión HDR y alpha. Renombrar imagen, guardar escena y reabrir. Cambiar solo roughness; verificar visualmente que los mapas se mantienen. Eliminar mapas y guardar; cambiar de proyecto.
3. Pulsar Auditar editor y enviar `Editor native audit JSON`; ejecutar City/Mountain/Lighting Run All y enviar JSON. Conservar firma UV2 experimental estricta; no ocultar fallos nuevos. También audio/input nativos y giro 600 s según continuidad.

## Pendientes inmediatos

Audio externo persistente con ownership y presupuesto de AudioBuffer antes de añadir authoring completo de audio; GLB animado con serialización sin pérdida, reimportación estable, thumbnails/preview real, arrastre exacto; luego Play/Pause/Stop, scripts explícitos y retomar bloque F. El resto de los gates no cambia. No afirmar estabilidad 1.0.
