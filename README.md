# Xactora Engine

<img src="editor/xactoraengine.webp" alt="Logo de Xactora Engine" width="180">

Motor 3D y editor visual para crear juegos y experiencias interactivas en la web. Diseñado para mundos abiertos, escenas densas y personajes animados, con calidad visual escalable desde dispositivos móviles modestos hasta PC de alto rendimiento.

**JavaScript ES Modules · WebGPU · WGSL · Web Audio API**

Estado: alfa avanzada en desarrollo. No es todavía una versión estable 1.0 ni una certificación de calidad AAA o rendimiento móvil. La versión de distribución está en [`package.json`](package.json). Las capacidades de runtime descritas aquí no implican que todas estén expuestas como controles de autoría en el editor.

Actualización normativa del 11/12/2026 por decisión expresa del operador: [AGENTS.md](AGENTS.md) es la única fuente normativa de reglas de desarrollo; `docs/CODING_RULES.md` fue retirado por obsoleto. Los contratos técnicos vigentes siguen aplicándose. Las referencias y hashes anteriores en documentos históricos describen sus versiones originales y no constituyen instrucciones vigentes.

## 0.9.259 — Shared Presentation Boundary (consolidación parcial)

Unifica la validación temporal, observación de importaciones, callbacks de presentación, contabilidad de envíos GPU y criterio de retiro diferido entre autoría y Worker. El juego real .258 ya muestra imagen según el operador; el informe físico .258 fue 15/16 por una inconsistencia en el muestreo óptico. El laboratorio captura ahora el canvas en la tarea del envío, sin alterar los oráculos. **No se ha migrado todavía el World de autoría a Worker ni eliminado `startPreview()`**; tampoco se ha unificado la admisión de streaming nativo. Es una etapa parcial, no la arquitectura definitiva. [Continuidad](docs/CONTINUITY_09259.md).

## 0.9.258 — Worker Presentation Timing (candidata)

Corrige el contrato temporal entre la simulación autoritativa y el renderer: los informes del Worker contienen tiempos acumulados, de los que se obtienen `deltaTime` y `unscaledDeltaTime` entre presentaciones efectivas. No se reinicia el Clock ni se añade otro. La exposición automática rechaza deltas inválidos antes de escribir el uniforme de exposición, evitando NaN en WGSL. El registro del operador muestra HDR válido y recuperación visual tras un render diagnóstico sin timing; la causa detectada concuerda con ese comportamiento. La prueba nativa de runtime incluye juego activo, pausa, avance, píxeles y exposición GPU finita. Validación física del proyecto pendiente. [Continuidad](docs/CONTINUITY_09258.md).

## 0.9.257 — Browser Tab & Optical Isolation (candidata)

Play solicita una pestaña normal del navegador (sin `popup`), conserva el origen aislado y el runtime independiente. El diagnóstico gráfico manual compara cinco muestras del canvas y del HDR, con la escena pausada, antes y después de omitir efectos y usar exposición unitaria; restaura los ajustes en memoria. No se ejecuta por frame ni modifica la escena guardada. La auditoría nativa conserva los dos oráculos originales y añade una combinación de postprocesamiento similar al registro del operador. Pantalla negra del proyecto real aún sin causa confirmada. [Continuidad](docs/CONTINUITY_09257.md).

## 0.9.256 — Runtime Evidence Repair (checkpoint del laboratorio PASS 16/16; Play real pendiente)

Corrige el fixture empaquetado que falló físicamente .255 antes de probar píxeles; conserva el validador y los 16 gates. Añade diagnóstico puntual de cámara, geometría, fondo, HDR y presentación. Pruebas focalizadas 5/5; regresión general no concluida localmente. Informe físico posterior 16/16, producto Windows 425/425, dos ciclos de runtime empaquetado con píxeles correctos y GPU contabilizada 0 tras cierre. Pantalla negra del proyecto real pendiente de reproducción; no se declara resuelta. [Continuidad](docs/CONTINUITY_09256.md).

## 0.9.255 — Runtime Consolidation & Code Cleanup (15/16 físico, fallo functional)

En .255 Play abría exclusivamente una ventana independiente con el mismo paquete de exportación; el editor permanece activo, sin iframe, toolbar duplicada ni mensajes de control embebidos. El runtime espera un envío de su escena y fence WebGPU antes de informar En juego; el resultado no garantiza píxeles visibles en proyectos arbitrarios. GLB del editor y del runtime llega al mismo importador como URL/Blob; la selección automática de rangos o lectura completa sigue en el núcleo. Servidores de archivo comparten streaming y validadores; no hay cache nueva. El snapshot temporal de preview se conserva por aislamiento y usa clonación copy-on-write si el filesystem la admite. La prueba nativa de paquete, script, colores del canvas y cierre se agrega al mismo Unified Update Lab, dentro de su gate funcional. [Continuidad](docs/CONTINUITY_09255.md). Vista rápida integrada pospuesta.

## 0.9.254 — Cooperative Viewport Startup & Play Diagnostics (checkpoint físico aprobado; Play pendiente)

Arranque por etapas con cesión de tareas y un indicador dentro del viewport. Play informa preparación, carga y errores del juego aislado; Stop restaura edición. Mantiene el núcleo independiente del editor y el mismo paquete exportado. Regresión 1265/1265 y producto 422/422; informe físico posterior 16/16 y producto Windows 422/422; Play real del operador sigue negro en viewport y ventana. [Continuidad y alcance de auditoría](docs/CONTINUITY_09254.md).

## 0.9.253 — Scene Inspector Layout

Orden visual en el inspector de escena: Environment → background, lighting, shadows, seguidos de las restantes secciones ambientales. Mismos campos y rutas de guardado, núcleo idéntico a .252. [Continuidad](docs/CONTINUITY_09253.md).

## 0.9.252 — Independent Environment Sources (checkpoint físico aprobado)

Fondo e IBL con fuentes y ciclos de vida independientes definidos en el núcleo: video panorámico + imagen/cubemap IBL estático (BC6H si disponible), o IBL dinámico compartido. El fondo tiene `videoFrameRate` (0 = original, 1–60 = límite de muestreo), y el IBL dinámico `lighting.videoUpdateHz`. Se retiene un único VideoFrame y se reutiliza su textura externa y bind group hasta el siguiente muestreo. El decoder nativo puede seguir decodificando la cadencia original. Editor y exportación consumen el esquema del motor; escenas antiguas conservan el modo compartido. [API](docs/API_09172.md) · [Continuidad](docs/CONTINUITY_09252.md). Validación física .252: 16/16, producto Windows 422/422, híbrido PASS.

## 0.9.251 — Dynamic Environment & IBL (candidata)

Video panorámico equirectangular SDR 2:1 MP4/WebM con decodificador nativo, textura externa WebGPU y fondo a resolución original. SH difuso y GGX especular en GPU sobre el cubemap existente, con cadencia independiente (2/10/30 Hz según calidad de IBL, ajuste explícito 1–60 Hz). Editor: importar video, seleccionar entorno, modo IBL y frecuencia; exportación con el GUID original y lectura seekable sin duplicar el video. Sin nuevas dependencias ni caché persistente. [API](docs/API_09172.md) · [Continuidad y validación](docs/CONTINUITY_09251.md). Validación WebGPU física pendiente.

## 0.9.250 — Unified Environment & IBL (checkpoint físico aprobado)

Panorámicas HDR/PNG/JPEG/WebP y cubemap de seis caras HDR o LDR (`right`, `left`, `up`, `down`, `front`, `back`). Una sola generación SH/GGX, BC6H y publicación/evicción recuperable, con fondo independiente de iluminación. Motor sin editor, API `renderer.environment.loadEnvironment(...)`, descriptor authored `.env.json` por GUID y editor con selector de seis caras, exportación de las fuentes originales. Sin cache IBL nueva ni día/noche dinámico. [API](docs/API_09172.md) · [Continuidad y orientación](docs/CONTINUITY_09250.md).

## 0.9.249 — Regional BC7 & Memory Consolidation (checkpoint físico aprobado)

Compresión BC7 con staging RGBA por bandas de base alineadas a bloques y mipmaps sucesivos; conserva shader, dimensiones, formato y orden físico de KTX2 mediante escritor posicional con cobertura completa. Ruta de compatibilidad para escritores secuenciales, y ruta sin escritura con respaldo comprimido requerido por `setMip()` síncrono. Oráculo GPU simulado 512×516: staging 1408852→919552 B, pico contabilizado 2286292→1796992 B, bloques y KTX2 exactos. Para 4096², plan RGBA 89478484→20971520 B (no medición GPU real). [Continuidad y límites](docs/CONTINUITY_09249.md).

## 0.9.248 — GPU Transactional Safety (checkpoint físico aprobado)

BC7 valida cada ráfaga GPU sin mantener scopes abiertos durante disco, raster, mapeos o fences. El candidato de textura permanece privado hasta validación y fence; rollback conserva ownership, libera reservas y aborta el escritor en fallo de compresión. IBL recuperable conserva el cubemap residente mientras valida el reemplazo, descarta solicitudes obsoletas y mantiene las APIs síncronas de origen no recuperable. `LODJobs.active` refleja trabajos pendientes reales. Sin cambios de shaders, filtro mip, codec, persistencia, Clock ni solver. [Continuidad, validación y límites](docs/CONTINUITY_09248.md).

Validación automatizada: producto 412/412, focalizadas 141/141, sintaxis 387/387; regresión integral 1253/1254 por una ventana temporal Worker sin avance, aislada PASS en ambas versiones. Sin cambios de umbrales; no regresión íntegramente aprobada ni causa demostrada. Validación física .248: 16/16, producto 412/412, continuidad estricta y paridad BC7 PASS; auxiliares físicos no admitidos. No certificación universal.

## 0.9.247 — HTTP Range & GPU Safety (checkpoint físico aprobado)

GLB HTTP(S) same-origin: prueba de cabecera de 12 B y rangos condicionados a ETag fuerte, identidad y longitud exactas. Reutiliza respuesta 200; si no admite rangos verificables, mantiene descarga completa. Sin cambios de hash de bake ni de CORS. Extracción de clips y runtime comparten el lector. A/B Node con servidor HTTP real: 12308→5084 B y 8400920→5088 B de cuerpos entregados, definición exacta, 17 solicitudes en vez de una; sin atribución a latencia o heap físico. Creación/subida asíncrona de buffers de malla: scopes OOM/validación por ráfaga síncrona, rollback antes de publicar; comparte helper con panorama HDR. Rechaza chunks JSON/BIN duplicados. Laboratorio conserva los gates e incorpora evidencia HTTP en deformación existente. [Continuidad y límites](docs/CONTINUITY_09247.md).

Validación automatizada: producto 409/409, focalizadas 128/128, sintaxis 387/387. Primera regresión 1250/1251 por ventana Worker `no-progress`; prueba aislada PASS en ambas versiones; segunda regresión completa con concurrencia 2: 1251/1251. Criterios intactos. Validación física .247: 16/16, producto 409/409, continuidad estricta y A/B PASS. Auxiliares físicos no admitidos; no certificación universal.

## 0.9.246 — Memory & Stability Consolidation (checkpoint físico aprobado)

Compila los clips TRS por animación y libera inmediatamente sus datos crudos una vez construidos todos los consumidores. Se preservan la preparación CPU pública, morph, orden y definición de rig. Se contabilizan los esqueletos y sus temporales, y los timestamps descartados dejan de ocupar la reserva de importación. El Worker comunica bytes de buffers explícitos mediante respuestas existentes; la auditoría verifica el delta retenido, el camino full y los tres canales de HDR combinado. La prueba de auxiliar física sincroniza inicialización y warmups con el control compartido, sin cambiar el runtime ni relajar oráculos. Benchmark de 64 clips largos: pico decoded 25167186→12782306 B (-49,21%), definición exacta. No se certifica ahorro de RAM física. [Continuidad y límites](docs/CONTINUITY_09246.md).

Validación automatizada Linux Node v22.16.0: regresión 1245/1245, producto 403/403, focalizadas finales 93/93, sintaxis 387/387 JS y benchmark .mjs comprobado. Validación física .246: 16/16, producto 403/403, continuidad estricta y A/B PASS; HDR RGB exacto dentro de tolerancia, heap natural 18,10 MiB a 60 s.

## 0.9.245 — GLB Clip and Instance Lifecycle (checkpoint físico aprobado)

La extracción CPU de clips locales para retargeting reutiliza el origen por rangos y la preparación existente; límite total y cancelación preservados. Al destruir el último propietario GLB se limpian registros privados del blueprint y retargeting, sin modificar metadatos, listas públicas ni recursos de clones vivos. Comparación determinista de lecturas del robot original: 12308→5084 B; variante con 8 MiB de BIN no consumido: 8400920→5088 B; 17 lecturas frente a una, definición exacta. No equivale a heap físico ni mejora temporal. Laboratorio ampliado con extracción Blob frente a URL, sin cambios de gates. Producto 401/401, focalizadas 60/60, sintaxis 387/387. Regresión inicial 1242/1243 (admisión auxiliar física), prueba aislada PASS ambas versiones y segunda integral 1243/1243 con concurrencia de pruebas 2; causa inicial no demostrada. Validación física .245 16/16, producto 401/401, continuidad estricta PASS; clips locales exactos, GPU final 14239620 B y heap natural a 60 s 17,80 MiB. [Continuidad, pruebas y límites](docs/CONTINUITY_09245.md).

## 0.9.244 — Seekable Animated GLB (checkpoint físico aprobado)

Importación por rangos de GLB local sin bake, incluidos esqueletos, animaciones y morph. Misma validación y algoritmos para origen completo y seekable; los accesores de rig se leen cuando se consumen y se liberan antes de avanzar. Recuperación del fallback de partición estática tras transferencia fallida, sin duplicar geometría si permanece intacta. Comparación con los dos robots del repositorio: reservas de entrada -67,67% / -70,15%, copia CPU adicional 5880→0 B, paridad exacta de datos de simulación y geometría; latencia de estos fixtures pequeños mayor, no mejora de velocidad. El laboratorio verifica la ruta Blob animada en la prueba GPU morph ya existente, sin alterar los 16 gates. Regresión 1241/1241, producto 399/399 y pruebas focalizadas 143/143. Validación física 16/16, producto 399/399 y continuidad estricta PASS; rig/morph por rangos con error cero y reservas finales cero. [Continuidad, pruebas y límites](docs/CONTINUITY_09244.md).

## 0.9.243 — Memory Architecture Consolidation (checkpoint físico aprobado)

Lectura por rangos de GLB rígidos locales sin bake; geometría transferida al Worker desde rangos inmutables, sin repaquetado CPU adicional; imágenes independientes. Se preserva lectura completa para URL, bytes, animación, skin, morph y bake. Se liberan tracks TRS originales tras compilar clips, conservando morph y API. Auditoría de importación existente ampliada, sin cambios de gates. Producto 396/396, focalizadas 87/87, regresión final 1238/1238. La prueba temporal estricta ahora selecciona explícitamente continuity, sin alterar runtime ni criterios; se verifica best-effort por separado. Validación física 16/16, producto 396/396, continuidad estricta PASS. Krampus: reserva de entrada 60702300→26585856 B, sin copia JS de geometría; heap natural a 60 s 17,74 MiB. [Continuidad y límites](docs/CONTINUITY_09243.md).

## 0.9.242 — Global Memory Lifecycle (checkpoint físico aprobado)

Ensamblado HTTP directo cuando la longitud es conocida, liberación de reservas y referencias GLB tras el último consumidor, validación skin sin buffer descartable, contabilidad de scratch morph y copia BC7 GPU→GPU cuando el pitch lo permite. Auditoría global ampliada: muestras de heap natural a 0/1/5/10/30/60 s tras liberar GLB, contadores CPU/GPU separados. Regresión 1232/1232, producto ampliado 392/392. Base .241 aprobada físicamente; .242 física 16/16, producto 392/392 y continuidad estricta PASS. Heap natural 142,11→17,72 MiB tras liberar Krampus, entre 5 y 10 s; GPU contabilizada vuelve a 13,58 MiB. [Continuidad y mediciones](docs/CONTINUITY_09242.md).

## 0.9.241 — Shared HDR Reopen (checkpoint físico aprobado)

Cuando el panorama y el perfil IBL se solicitan a la vez, una única reapertura incremental del origen atiende ambos consumidores; las solicitudes individuales mantienen su ruta existente. Fixture sintético 1024×512: 2→1 lecturas y 1024→512 scanlines, pico agregado de entrada 589832→327684 B (-44,44%), decoded prácticamente igual, IBL/SH exactos, cero derivados CPU residentes. Producto 367/367, focalizadas 63/63; regresión integral 1228/1229 con intermitencia Worker sin resolver (aislada PASS en .240 y .241), no certificada. [Continuidad y límites](docs/CONTINUITY_09241.md).

## 0.9.240 — Exact Selective IBL Bake (checkpoint de desarrollo aprobado)

Bake selectivo del perfil solicitado: evalúa únicamente los texels fuente que consume el remapeo de rugosidad existente, con la misma cuantización FP16 y compresión BC6H. Sin reducción de resolución del panorama, cambios de API ni nueva caché. Mediana de tres corridas sintéticas: preparación inicial -40,88%, reconstrucción 64→32 -71,72%, reserva decoded máxima de reconstrucción -15,61%; paridad exacta en los perfiles ensayados. Producto 364/364, regresión 1226/1226 y sintaxis 386/386. Base .239 aprobada físicamente; .240 aprobada 16/16, continuidad estricta PASS, producto 364/364 y HDR selectivo PASS. [Continuidad y límites](docs/CONTINUITY_09240.md).

## 0.9.239 — On-Demand IBL Residency (checkpoint de desarrollo aprobado)

HDR recuperable (URL/identidad de proyecto) prepara un único perfil IBL y libera todos sus derivados CPU tras la subida. Calidad bajo demanda asíncrona, cubemap activo preservado hasta sustitución y retiro por fence; cancelación, presupuesto y error observable sin IO continuo. Historial conserva identidad y metadatos, no derivados recuperables. `setHDR` síncrono y entradas no reabribles mantienen su contrato. No nueva caché persistente ni dependencias. En fixture sintético BC6H: 175488→0 B CPU de derivados residentes, perfil y SH exactos; pico temporal y GPU iguales, cambio de perfil requiere reconstrucción. Producto 363/363, regresión 1225/1225 en repetición (primera 1224/1225, intermitencia Worker registrada), base .238 aprobada 16/16. Corrida física .239 aprobada: 16/16, continuidad estricta PASS, 363/363 y residencia IBL bajo demanda PASS. [Continuidad y límites](docs/CONTINUITY_09239.md).

## 0.9.238 — HDR Working Set Consolidation (checkpoint de desarrollo aprobado)

Deduplicación exacta de la cola BC6H entre perfiles, liberación anticipada de reservas temporales HDR y transición de ownership común para fuentes preparadas y `setHDR` síncrono. Conserva todas las variantes distintas y no añade caché persistente. Producto 356/356; regresión completa 1218/1218 en repetición (primera 1217/1218, intermitencia Worker registrada). Base .237 aprobada 16/16. Corrida física .238 aprobada: 16/16, continuidad estricta PASS y producto 356/356. [Continuidad y límites](docs/CONTINUITY_09238.md).

## 0.9.237 — Selective HDR Residency (candidata)

La carga de escenas con fondo sólido e IBL HDR omite la textura panorámica; ocultar o cambiar un fondo recuperable retira su textura tras la cola GPU. Reactivarlo vuelve a leer el origen incrementalmente y reconstruye exclusivamente el panorama, sin repetir SH/GGX. No hay nueva caché persistente. La auditoría física HDR comprueba retiro/reactivación y conservación del IBL. Base 0.9.236 aprobada 16/16, producto 350/350. [Continuidad](docs/CONTINUITY_09237.md).

## 0.9.236 — A/B Audit Identity Recovery (candidata)

Corrige el manifiesto candidato A/B desactualizado detectado por Unified Update 0.9.235 (15/16). Núcleo y referencia histórica intactos. La auditoría de producto comprueba ahora las identidades A/B y el árbol del núcleo. Producto 350/350 y paridad CPU A/B en Node en ambos órdenes; pendiente corrida física completa. [Continuidad](docs/CONTINUITY_09236.md).

## 0.9.235 — Native HDR Compression (candidata)

Compresión BC6H unsigned por bandas en memoria para el fondo HDR, cubemap IBL y sus mips cuando el dispositivo soporta BC. Se conserva la resolución, el origen se lee incrementalmente y no hay caché persistente nueva. Fallback RGBE/FP16 sin BC. `loadHDR` utiliza el cargador común; `setHDR` síncrono conserva su contrato. Auditoría de radiancia y mipmaps incorporada al Unified Update Lab. [Continuidad](docs/CONTINUITY_09235.md).

## 0.9.234 — Native HDR Background & CSS Compatibility (candidata)

Fondo RGBE original de proyectos separado de SH y GGX, carga incremental y fallback explícito si el dispositivo o presupuesto no permiten la textura completa. Compatibilidad CSS progresiva sin dependencias. EXR, seis caras y pruebas físicas específicas pendientes. [Continuidad](docs/CONTINUITY_09234.md).

## 0.9.233 — Engine Independence & Configuration Cleanup (candidata)

El Clock define capacidades nativas, sin listas de presentación; el manifiesto admite FPS personalizados y resolución numérica, y el editor es dueño de las sugerencias visuales. Los metadatos de escena expresan tipos y condiciones semánticas, no widgets. Se evita revalidar configuraciones ya normalizadas en consultas y aplicación interna. Auditoría de independencia con copia sin editor (102 pruebas de subsistemas y Worker real Node). Regresión y producto completos pendientes. [Continuidad](docs/CONTINUITY_09233.md).

## 0.9.232 — Configuration Architecture Refactor (candidata)

Contratos de autoría propiedad de sus subsistemas, composición en `core/scene-settings.js` y `assets/project-settings.js`. Elimina `core/runtime-settings.js` y la doble implementación de `gameSettings`; conserva su export público, la estructura de `.xac`, escenas, perfiles y preferencias independientes. Controles de FPS/resolución del viewport y exportación derivados del mismo contrato. Corrección del controlador adaptativo cuando faltan módulos gráficos opcionales. [Continuidad](docs/CONTINUITY_09232.md).

## 0.9.231 — Play Focus Delegation (candidata)

El preview integrado espera la delegación de foco desde el editor tras entrar en playing; no solicita foco autónomamente al cargar ni reanudar. El host sólo delega si su documento tiene foco y el iframe es su elemento activo; el hijo valida origen, emisor y foco de documento. Conserva el sandbox y la Permissions Policy. [Continuidad](docs/CONTINUITY_09231.md).

## 0.9.230 — Project Settings, Shadows & Volumetric Lighting (candidata)

El nodo de proyecto expone `runtime` y `quality`, persistidos en `.xac` y utilizados por Play y publicación. Las preferencias Viewport son personales e independientes. La escena agrupa IBL, sombras, GI, volumétricas y lightmapping bajo lighting; conserva postprocesamiento y demás ajustes. Sombras: perfiles comunes, límites de resolución/vistas/cascadas, PCF/PCSS, caché y culling. Volumétricas experimentales: integración reducida de in-scattering, profundidad y atlas de sombras existentes, participación por light, desactivadas por defecto. Diagnóstico de calidad solicitada, escala efectiva y sombras en Play. Sin certificación WGSL/WebGPU física. [Continuidad](docs/CONTINUITY_09230.md).

## 0.9.229 — GI Diagnostics & Post Effects (candidata)

Inspector de escena: todos los efectos post nativos con controles persistentes y perfiles comunes; LUT nativas, todavía sin importación .cube persistente de escena. GI experimental: intensidad hasta 4, valor inicial 1 en configuraciones nuevas, atenuación espacial lineal, filtrado con normalización acotada y vista `debug` del rebote aislado. No agrega muestras ni pases. Sin certificación física. [Continuidad](docs/CONTINUITY_09229.md).

## 0.9.228 — Lighting Profiles & Experimental GI (candidata)

IBL HDR con cubemap GGX de 32/64/128 por cara según perfil y prefiltrado cooperativo; Horizon AO con perfiles de 4/6/8 direcciones, deduplicación de taps y filtrado según calidad. GI difusa experimental en espacio de pantalla, desactivada por defecto, con un target reducido, presupuesto de recursos y diagnóstico. Inspector de escena generado por esquema. No es RSM ni DDGI; el skybox de resolución fuente y la aplicación AO exclusivamente indirecta permanecen pendientes. Sin certificación física. [Continuidad vigente](docs/CONTINUITY_09228.md).

## 0.9.227 — Unified Quality Profiles (candidata)

Perfiles comunes performance, balanced, realistic, auto y manual; global disponible en postprocesamiento y calidad meteorológica, no en el perfil del motor. Preferencias de Juego controla el perfil del editor y Play, y propone el valor de exportación. Los iconos de escena y controles manuales reutilizan el esquema y CSS existente. La extensión a otros sistemas, mejora IBL/Horizon AO y GI dinámica permanecen pendientes. [Continuidad vigente](docs/CONTINUITY_09227.md).

## 0.9.226 — Environment Fixes (candidata)

El Inspector aplica tipo HDR y asset conjuntamente, mantiene validación estricta de escenas y ofrece controles de color nativos sRGB compartidos con componentes para background, lighting y fog. Los valores persistidos siguen siendo lineales. Los HDR de proyecto se leen incrementalmente para preparar la iluminación dentro del presupuesto; el archivo original conserva sus dimensiones. El cubemap de 32 por cara sigue siendo el fondo provisional; un skybox de alta resolución independiente permanece pendiente. [Continuidad histórica](docs/CONTINUITY_09226.md).

## 0.9.225 — FUI Motion (candidata)

Microinteracciones CSS de 100 ms y aperturas de 160 ms, sin animación continua ni cambios geométricos. Conserva Ice, Matrix, Graphite, esquineros, glow y separación visual del editor de scripts. Switch con desplazamiento del indicador por transform; movimiento reducido según preferencia del sistema. El núcleo y Environment .224 permanecen intactos. [Continuidad vigente](docs/CONTINUITY_09225.md).

## 0.9.224 — Scene Environment Architecture (candidata)

La escena posee `settings` con `environment`, `physics`, `rendering` y `lightmapping`. Inspector de escena activa generado desde `sceneSettingsSchema`; guardado, historial y exportación comparten el contrato. `light` admite exclusivamente `directional`, `point`, `spot`: la luz ambiental es global. Fondo sólido/procedural/HDR y modo de iluminación none/ambient/ibl independientes; `.hdr` por GUID de asset, SH y cubemap precalculados, sin retener píxeles fuente en el recurso preparado. El Worker aplica gravedad y publica cambios explícitos de configuración al Main, dueño exclusivo de WebGPU. No se migra el antiguo light ambient por autorización del operador. [Continuidad](docs/CONTINUITY_09224.md).

## 0.9.223 — Independent Selection Contexts (candidata)

Jerarquía y Viewport conservan una selección de Actantes compartida, independiente de `AssetBrowser`. El Inspector cambia de contexto sin borrar las selecciones ni los gizmos. Las referencias de Render navegan al recurso asignado sin perder la selección de escena; los selectores de carpeta permanecen independientes. Los atajos de mutación de Actantes se bloquean mientras se trabaja en Assets o metadatos de proyecto. La navegación de carpetas sigue limitando la selección al catálogo activo; un clic vacío en escena conserva la raíz como destino seguro. Sin cambios en `src/`, dependencias ni formatos. [Continuidad vigente](docs/CONTINUITY_09223.md).

## 0.9.222 — Play Focus & Asset Navigation (candidata)

Play y Resume transfieren el foco al iframe y al canvas del juego al confirmar el estado playing, sin listeners globales ni cambios en Input; la activación de audio conserva la política del navegador. El Inspector muestra defaults heredados sin materializarlos en escena y conserva reset, validación, selección múltiple y Undo/Redo. Clic en miniatura/nombre de mesh/material inspecciona el recurso; carpeta independiente selecciona GLB, mallas residentes o materiales. Los recursos internos siguen de sólo lectura. Sin modificaciones en `src/`, formatos, dependencias ni gates. [Continuidad vigente](docs/CONTINUITY_09222.md).

## 0.9.221 — Schema-Driven Inspector (candidata)

Referencias `mesh` y `material` con carpeta separada alineada arriba; `color` reúne selector sRGB y vector lineal en la misma fila. Cabeceras: `enabled`, copiar, pegar compatible, quitar. Propiedades y enumeraciones canónicas del esquema de escenas; el Inspector de materiales y el codec `.mat` comparten `materialFieldSchema` para tipos, valores, límites y serialización. Sin cambios en el formato persistente, shaders, simulación, dependencias ni puertas físicas. [Continuidad vigente](docs/CONTINUITY_09221.md).

## 0.9.220 — Inspector & Component Consistency (candidata)

Inspector alineado al inicio, referencias de malla/material con carpetas centradas verticalmente, Actante y Añadir componente siempre abiertos y adyacentes, campos compuestos adaptables al ancho. Las cabeceras muestran las claves canónicas sin alias y un interruptor que edita el `enabled` real de los once componentes de autoría mediante el contrato del motor, validación y Undo/Redo. Los componentes internos de GLB y sistemas sin codec de autoría siguen protegidos. No se renombra ninguna clave persistente ni se modifica el protocolo Worker. [Continuidad vigente](docs/CONTINUITY_09220.md).

## 0.9.219 — Compact Render Inspector (candidata)

Papelera accesible en la cabecera de los componentes removibles; Render presenta nombre y miniatura de malla/material, selector de GLB por icono de carpeta y selector de material integrado. Los modelos con varias primitivas muestran un resumen de sus materiales registrados en el grupo, sin alterar la representación ECS. Miniaturas visibles bajo demanda, misma PreviewQueue, caché acotada y captura PBR; se reutilizan las de descriptor de malla cuando corresponde a una sola primitiva. Sin cambios en `src/` ni formatos de escena. [Continuidad vigente](docs/CONTINUITY_09219.md).

## 0.9.218 — Editor Inline Properties (candidata)

Inspector de componentes con edición directa, campos opcionales visibles, estados sin fijar/fijado/bloqueado, reset discreto y borrado al confirmar vacío. La ausencia conserva el contrato del codec; las referencias mantienen sus sentinelas existentes, los vectores son propiedades atómicas y los campos obligatorios no se eliminan. Selección múltiple, Undo/Redo, validación y persistencia existentes. Los controles de creación siguen disponibles. Estilos compartidos y tokens Ice/Matrix/Graphite; sin cambios en `src/`, dependencias, presupuestos ni puertas de auditoría. Base .217 congelada por el operador (High-End 16/16, Low-End 15/16 con excepción importTiming). [Continuidad vigente](docs/CONTINUITY_09218.md).

## 0.9.217 — Code Quality & Clean Refactor (candidata)

.216 física Low-End: 15/16 y después 16/16, una aprobación consecutiva. Refactorización acotada de constantes, detección de hints, gobernador de calidad, preparación BC7 y elegibilidad de sleeping; mantiene los contratos OR/AND, precedencia de FPS, operaciones del solver, presupuestos y gates. Regresión 1178/1178, producto 320/320, sintaxis 377 JS, A/B de estados exactos y reevaluación idéntica de ambos JSON físicos .216. Tiempos A/B mixtos, sin prueba WebGPU física. Persisten funciones transaccionales largas; no se declara conformidad SonarQube. [Continuidad vigente](docs/CONTINUITY_09217.md).

## 0.9.216 — Low-End Import Latency (candidata)

.215 física Low-End 15/16: sólo importTiming (rAF 266.59 ms, slice 36.49 ms, escritura RGBA 33.325 ms). Best-Effort 38.10 envíos/s, paridad nativa BC7 exacta y subida directa sin relecturas de payload. Limitar escritura RGBA a 128 KiB con RAM indicada <=4 GB o <=4 hilos; mantener scratch y cola de 256 KiB. Muestreo frío 250 ms, demás fases 100 ms, correlación de operaciones fuera de rAF. Cesiones normales antes de apertura y primera banda de raster grande en equipo limitado y timing de apertura separado; no prometer decode nativo incremental. Sin cambios en gates, presupuesto, calidad, Clock o física. A/B 36→64 escrituras con máximo 256→128 KiB, 32 fences y bytes exactos. 1177/1177, producto 320/320, sintaxis 377 JS. GPU física pendiente. [Continuidad](docs/CONTINUITY_09216.md).

## 0.9.215 — BC7 Cold Import (candidata)

.214 física Low-End 15/16: sólo importTiming falla (rAF 283.32 ms, slice 5.35 ms); Best-Effort optimizado 39.60 envíos/s, soak PASS, continuidad estricta FAIL. `textureDiskFence` corresponde al GPU tras relectura desde caché, no a escritura OPFS. Reutilizar la banda BC7 mapeada para subir a textura residente y escribir KTX2 en fragmentos <=128 KiB con cesión de tarea. Commit/cabecera/validación antes de publicar; no diferir durabilidad. Solapamiento de una textura con staging sólo si cabe en presupuesto existente; fallback serial conservado. Sin cambios de calidad, mips, shader, límites, gates, Clock ni física. Paridad nativa amplía comparación a los bloques GPU residentes. 1174/1174 pruebas, producto 320/320, sintaxis 377; GPU física pendiente. [Continuidad vigente](docs/CONTINUITY_09215.md).

## 0.9.214 — Low-End Certification Alignment (candidata)

Por autorización del operador, el gate `simulationContinuity` usa la evidencia Best-Effort para el perfil `reference-4gb` en host no emulado con RAM indicada <=4 GB o <=4 procesadores lógicos. El mismo Engine ya predetermina best-effort desde .213; no se cambia el Clock ni el solver. Los nueve ensayos históricos a calidad fija siguen ejecutándose como diagnóstico de continuidad estricta y cobertura/presupuesto, y el JSON conserva `strictSimulationContinuity` separado. La selección se declara en `checkpoint.simulationPolicy`. Para otros hosts continúa el gate estricto de cero descarte. Best-Effort no equivale a preservar 60 Hz físicos ni FPS visibles.

Soak: materializar render targets a escala authored antes de cada inventario inicial, esperar retiro y conservar igualdad estricta final. Importación: recuperar LoAF buffered después de ventanas medidas; no callbacks LoAF activos en el import audit, atribución limitada por buffer nativo. Se conservan rAF, Long Tasks, slices, recargas y límites. El pico frío .213 no tiene causa única demostrada. [Continuidad vigente](docs/CONTINUITY_09214.md).

## 0.9.213 — Ceiling-Only / Best-Effort Runtime (candidata)

Nuevo contrato explícitamente autorizado: `runtimePolicy: 'best-effort'` por defecto en Engine y juegos exportados. `fps` / `targetFPS` / `maxFPS` son aliases de techo de admisión visual (prioridad maxFPS > targetFPS > fps; 0 sin techo adicional). `fixedHz` sigue independiente: para física a 30 Hz configurarlo explícitamente. En saturación se conservan pasos de duración fija, máximo dos por tick (uno si el presupuesto se agota), fracción de fase y descarte registrado; la simulación puede avanzar menos que el tiempo real. No se limita la captura para recuperar deuda. `runtimePolicy: 'continuity'` conserva el contrato de referencia para comparación con las versiones anteriores, no crea un segundo motor ni Clock activo.

Auxiliar físico sólo admisible con 6+ procesadores lógicos y presupuesto existente. Sleeping implícito conservador en best-effort para primitivas elegibles con soporte estático único, sin restricciones de joints/streaming, opt-out `allowSleep:false`; mantiene contactos y despierta ante cambios. Telemetría CPU del Worker, calidad adaptativa 1.0/.75/.55 relativa al ajuste authored, distancia de sombras direccionales, LOD y recuperación lenta (180 frames consecutivos con margen válido). No se aplica dt*2 a cuerpos lejanos, ni se migra Transform a almacenamiento contiguo; ambos quedan pendientes de diseño/paridad y A/B. El dirty tracking y codec lossless existentes se reutilizan.

Unified Update: mismo botón y JSON. Los 16 gates históricos se mantienen para `continuity`. `workerScene.bestEffort` mide dos ventanas separadas de 10 s con 5000 Actantes (4997 cuerpos), activa y sleep-eligible, calidad auto, presupuesto/deuda acotada/sin recovery skips y objetivo >=28 envíos GPU/s en la optimizada. No equivale a FPS visibles ni 60 Hz reales. [Continuidad vigente](docs/CONTINUITY_09213.md).

## 0.9.212 — Physics Debt Recovery (candidata)

.211 física Low-End 15/16 (importación PASS; continuidad 5000 físicos pendiente), alta 16/16. Priorización temporal de simulación mediante polls en lugar de capturas visuales bajo deuda; recuperación del Worker por tarea MessageChannel sin espera activa; retiro de auxiliar rechazado sin consumidor de contactos. Sin cambio de Clock, carga, solver, precisión ni gates. A/B interno con Workers reales y afinidad a una CPU lógica, sin GPU: deuda al salir del calentamiento 513/174 ms → 8.7/8.6 ms; no certifica UHD605. Variante de integración revertida por P95 mixto. Regresión 1166/1166, producto 320/320, 376 JS. [Continuidad histórica](docs/CONTINUITY_09212.md).

## 0.9.211 — Certification Integrity (candidata)

.210 física en gama alta 16/16, producto 320/320, soak 300 s y abandono/reintento de frame HDR exacto. Se corrige la aprobación global: deviceLifecycle es obligatorio, ensayos auxiliares sólo admiten éxito completo o no admisión explícita, error de restauración bloquea publicación de PASS. Seis falsos positivos reproducidos con copias del JSON real; informe original conserva PASS. Núcleo idéntico byte por byte; 1163/1163 regresiones en cinco lotes disjuntos, producto 320/320, 376 JS. Medir esta misma candidata en N5030/UHD605/4 GB y gama media; no seguir acumulando microoptimizaciones sin evidencia física actualizada. [Continuidad vigente](docs/CONTINUITY_09211.md).

## 0.9.210 — Render Cache Submission Safety (candidata)

.209 física en gama alta 16/16, producto 320/320, luces locales HDR exactas y recuperación WebGPU aislada PASS. La .210 corrige validez prematura de cachés de sombras, Hi-Z y clusters: sólo se confirma tras submit del frame. Regresión con GPU simulada .209 30/33 → .210 33/33; nueva prueba nativa de frame abandonado integrada en renderWork, pendiente ejecución física. 1161/1161 pruebas en cuatro lotes disjuntos; producto 320/320; sintaxis 376 JS. Sin cambios de física, calidad, Clock, presupuestos ni gates. Tras aprobar candidata en gama alta, medir misma versión en gama baja y media para cerrar bloqueantes con datos actuales en lugar de acumular microversiones. [Continuidad vigente](docs/CONTINUITY_09210.md).

## 0.9.208 — Low-End Performance & Recovery (candidata)

.207 física gama alta 16/16; última Low-End .205 14/16. Uniformes de sombras bit idénticos no se reenvían, feedback de banda geométrica se conserva dentro de la importación, cancelación terminal de jobs al perder WebGPU. Unified Update añade RAM agregada del host y prueba nativa de dispositivo aislado/recreación de fixture; no emulación ni certificación física. Dos experimentos físicos revertidos por latencia mixta. 1160 casos distintos aprobados en dos lotes solapados, producto 320/320, sintaxis 376 JS. [Continuidad](docs/CONTINUITY_09208.md).

## 0.9.207 — Low-End Consolidation (candidata)

Base .206 física en gama alta 16/16 con presupuesto de 4 GB, no emulación. Última gama baja .205 14/16. Copia contigua de bloques delta con paridad binaria, escrituras geométricas adaptativas con feedback existente, una sola pasada de contabilidad de texturas; diagnóstico `lowEndEvidence` en Unified Update sin alterar los 16 gates. Dos experimentos de física con latencia mixta descartados. Pruebas 1157/1157, producto 320/320, 376 JS. No certificada en UHD605; ver [continuidad](docs/CONTINUITY_09207.md).

## 0.9.206 — Low-End Efficiency (candidata)

Base física .205 PASS funcional, producto 320/320, soak 300 s, checkpoint 14/16. Persisten `simulationContinuity` e `importTiming`. Reutilización de vistas WebGPU idénticas dentro de una transacción de material o sustitución de textura; sin caché persistente. Dos experimentos CPU de recorrido integral con paridad exacta y P95 mixto, descartados. Clock, física, importador, calidad y gates intactos.

**Unified Update:** una acción y un JSON. Desarrollo diario en equipo potente; reservar N5030/UHD605/4GB para una candidata con mejora integral demostrada y dos ejecuciones consecutivas 16/16. No confundir resultados de gama alta con certificación de referencia.

[Continuidad vigente](docs/CONTINUITY_09206.md), [roadmap](docs/ROADMAP_1_0.md), [historial separado](docs/HISTORY.md).

## Principios de diseño

- Máxima calidad. Mínima complejidad. Cero redundancia injustificada.
- Núcleo independiente del editor y de las demos: las optimizaciones benefician a cualquier escena compatible.
- Un World autoritativo de gameplay por sesión, proyección gráfica derivada, una política de recursos, un reloj activo y un codec de escenas. Composición de actantes y componentes, no jerarquías complejas de clases.
- Simulación física, animación lógica y streaming físico independientes de la visibilidad gráfica.
- Capacidades nativas de la plataforma, sin TypeScript ni dependencias npm obligatorias. Detección de soporte WebGPU real, presupuestos y perfiles adaptativos; no asumir disponibilidad de extensiones GPU.
- Coordenadas LH tipo Unity: X+ derecha, Y+ arriba, Z+ delante; metros y radianes en el núcleo. GLB y Web Audio adaptan sus convenciones en sus respectivas fronteras.

## Arquitectura multihilo nativa — simulación, render y streaming independientes

**La arquitectura multihilo es el único estándar de ejecución de Xactora Engine.** Play, exportación y la API de juego usan obligatoriamente el Worker de simulación para escenas compatibles. No es una optimización específica de demos ni una segunda implementación del motor. Unified Update mantiene el gameplay en tiempo real mientras la CPU pueda sostener la simulación; perder una presentación gráfica no obliga a perder un paso fijo.

```mermaid
flowchart TD
    I[Input y audio nativos · main] -->|Controles procesados| S[Worker de simulación · Clock autoritativo]
    S -->|Snapshots transferibles y revisiones| P[Main · reconciliación y cámara proyectada]
    P --> W[Planificador de streaming compartido]
    W -->|Trabajo cancelable| R[Workers de recursos · GLB y procedural]
    R -->|ArrayBuffer transferibles| W
    W --> G[Main · propietario WebGPU y residencia de celdas]
    P --> G
    G --> F[WebGPU · renderer, culling, LOD, instancing]
    F -->|Fence de cola| G
    S -->|Estado y órdenes, sin PCM| I
```

| Responsabilidad | Propietario |
| --- | --- |
| Gameplay autoritativo | Worker de simulación: Actantes, scripts, físicas, animación, cámara y un único Clock activo. |
| Preparación de recursos | Workers existentes: particionado GLB y geometría procedural, con trabajos acotados y cancelables. |
| Presentación y residencia | Main: input de plataforma, proyección por identidad, Web Audio, planificador visual compartido y propiedad exclusiva de objetos WebGPU. |
| Renderizado | WebGPU: Forward+, GPU skinning/morph, culling, LOD, instancing, sombras y postprocesado del mismo renderer. |

- **Pipeline asíncrono acotado.** La simulación no espera fences gráficas. Main admite la presentación antes de solicitar matrices; si una imagen no cabe en la cola, intercambia sólo input, tiempo y eventos necesarios. Una petición en vuelo, sin acumular snapshots obsoletos. La admisión visual conserva la fase de las oportunidades rAF, no depende del instante tardío del envío anterior. Un callback ocupado no solicita otra captura; no se acumulan presentaciones para recuperar las perdidas.
- **Un único protocolo de topología revisionada.** Todas las escenas authored del Worker emplean el mismo roster lógico. Altas, bajas, reparentado, recursos residentes, poses/morph y componentes dinámicos compatibles se reconcilian con sus identidades y offsets vigentes. No hay una variante paralela de layout fijo. Los descendientes GLB conservan matrices locales; no requieren invertir transformaciones singulares.
- **Transferencia de propiedad de buffers.** Snapshots y buffers binarios de preparación usan transfer lists de `ArrayBuffer`; el Worker de simulación nunca recibe geometría ni objetos GPU. Metadatos y definiciones lógicas usan structured clone. Esto no promete zero-copy para HTTP, decodificación, memoria interna del navegador ni subida a GPU.
- **Streaming espacial coordinado.** `Engine.updateStreaming(camera)` es la entrada compartida; mantiene una sola planificación visual con prioridades, residencia y presupuestos. El Worker publica la cámara; main carga y descarga celdas GLB elegibles y procedural con un turno de admisión acotado. No existe otro planificador visual en la simulación. Las anclas de física conservan su responsabilidad independiente.
- **Identidad y memoria seguras.** Un GUID destruido no se reasigna dentro de la sesión Worker. El propietario GPU mantiene las asignaciones retiradas de instancias, celdas y deformación vivas hasta la resolución de `GPUQueue.onSubmittedWorkDone()`. No se duplica geometría por instancia ni se crean renderers o mixers paralelos.

**Evidencia física del checkpoint 0.9.146:** Unified Update completo aprobado en el equipo del operador. Worker sostuvo 599 de 600 pasos durante un bloqueo de 10 segundos del hilo principal y completó los 600 sin descartar tiempo de simulación. El caso espacial descargó un GLB real de 334.608 B, canceló una lectura en vuelo, reintentó, ejecutó 34 pasos y 34 envíos gráficos; los buffers GPU de celdas pasaron de 25.480 B a 0 B y volvieron a 25.480 B. Sin errores WebGPU registrados. Es contabilidad propia del motor, no memoria física. En la comparación de la misma escena, Worker redujo el CPU submit P50 de 0,315 a 0,250 ms (20,63%) con cadencia próxima a 60 envíos/s en ambos modos; no mide el ahorro total de CPU, energía ni FPS de pantalla.

**Evidencia física 0.9.156 (Lenovo Pentium N5030 / UHD 605):** informe completo aprobado, Worker 57,73 envíos/s frente a 58,44 de la referencia de laboratorio (−1,21%, antes −41,80%), P95 18,63 ms, simulación 59,98 Hz, cero tiempo descartado. La .157 optimiza asignaciones evitables de física y el recorrido de instancias modificadas. Validación A/B CPU y regresiones aprobadas. La .157 física posterior obtuvo 59,21 envíos/s, CPU submit P50 1,038 ms, 99,952% de comprobaciones de instancias evitadas y cero tiempo de simulación perdido. La prueba física de 24 cuerpos obtuvo P50 0,605 ms/P95 0,885 ms; sin baseline físico equivalente .156 ni medición de GC. [Método y límites](docs/EDITOR_09157.md). La .158 no cambia el núcleo: añade inventario GPU de streaming y escalabilidad Worker secuencial (1.000/2.500/5.000 Actantes). [Auditoría y límites](docs/EDITOR_09158.md).

No hay selector de modalidad, ejecución local alternativa ni fallback al hilo gráfico. El editor conserva un viewport de autoría en main (`startPreview()`), que no ejecuta scripts de gameplay ni física; los recursos WebGPU permanecen exclusivamente en main. Las pruebas diferenciales utilizan una referencia CPU en `editor/audits/`, que no forma parte del runtime exportado. Un navegador sin Worker compatible o una escena no admitida falla explícitamente. Quedan capacidades complejas, memoria CPU, audio audible, sesiones largas y móviles reales por certificar.

## Capacidades del motor

| Área | Capacidades disponibles |
| --- | --- |
| Multihilo | Worker autoritativo de gameplay, Unified Update, pipeline asíncrono acotado, Workers de preparación, snapshots transferibles, topología revisionada y planificador visual compartido; retirada GPU por fence. |
| ECS y escena | Actantes con GUID persistente, componentes habilitables, Transform jerárquico, tags y consultas OR/AND, ciclo de vida; Scene Manager de runtime con carga, reemplazo, escenas aditivas y descarga; reloj fijo y presentación; serialización JSON v1/v2 con referencias a assets. |
| Render | Forward+ agrupado, PBR HDR lineal, render graph, instancing GPU, draws indirectos, frustum culling, Hi-Z opcional, materiales opacos, mask y blend con ordenamiento compatible. |
| Iluminación | Luces ambientales, direccionales, puntuales y spot; caché de sombras, filtrado PCF y opciones CSM/PCSS; IBL HDR, SH difuso y probes locales; iluminación estática y mixta con lightmaps/atlas y política autobake cuando corresponde. |
| Postprocesado | Tone mapping Linear/None, Reinhard, ACES aproximado, Neutral y AgX aproximado; exposición manual/automática, SSAO, bloom, streak anamórfico, lens flare, viñeta, color grading, LUT 3D y AA espacial/sharpening opcionales. |
| Entorno | Cielo e iluminación ambiental, viento, vegetación deformable, niebla, lluvia y salpicaduras locales, humedad, película de agua en materiales, nieve, nubes procedurales y agua opaca visual. |
| Geometría | LOD por tamaño proyectado, perfiles configurables, generación de LOD para mallas elegibles mediante workers, impostores compartidos, instancing de geometría rígida y animada compatible. |
| Mundo abierto | Streaming visual regional, partición de GLB estáticos elegibles, HLOD exacto y simplificado conservador, LOD de terreno, prioridad de visibilidad, cancelación de trabajos, floating origin XZ y streaming físico por anclas independientes. |
| Animación | Importación de skins, clips y morph targets GLB; GPU skinning, morph GPU, animadores, blending, blend trees 1D/2D, máquinas de estados, retargeting offline y políticas LOD de geometría/animación. |
| Física | Rigidbodies estáticos/dinámicos, colisiones y barridos, colliders AABB/esfera/OBB/compound/convex/trimesh según restricciones, heightfields, capas/máscaras, triggers, sleeping, dinámica y joints limitados; consultas raycast y sphere cast. |
| Gameplay | `character` independiente, movimiento físico de IA o jugador, gravedad, salto, suelo, escalones y pendientes; teclado, gamepad estándar y gestos multitouch opt-in, movimiento relativo a cámara opcional y componente `npc` para excluir input humano. |
| Cámaras | `camera` para proyección; `cameraController` independiente con ocho modos, target explícito por GUID, control táctil de vista/vuelo, Pointer Lock opt-in y prevención opcional de obstáculos en tercera persona y órbita. |
| Audio | Web Audio nativo, AudioSource/AudioListener, audio espacial, volumen, loop, buses master/music/sfx/voice y presupuesto acumulativo de voces y PCM activo; actualización independiente de la admisión gráfica y transporte de estado authored desde el Worker. |
| Scripts | Clases de confianza registradas explícitamente; Unified Update: `onUpdate()` sin argumentos, `this.dt`, `this.actant`, `onInitialize/onEnable/onDisable/onDestroy`, frecuencia individual opcional. Sin callbacks legacy. Vinculación por asset en editor, sin ejecución implícita de JavaScript importado. |
| Recursos | Ownership de buffers/texturas, reutilización de mallas y materiales, admisión de importaciones, mips y residencia de texturas, formatos GPU según soporte, liberación y cancelación. |
| Diagnóstico | Estadísticas CPU/GPU, timestamps según capacidades, métricas de culling/LOD/triángulos/sombras/instancias, presupuestos y auditorías funcionales y de ciclo de vida. |

### Render e iluminación escalables

El editor conserva recursos referenciados por la escena activa y el historial acotado, y libera los que ya no se utilizan, preservando los materiales compartidos. La política de recursos habilita backing de texturas compactado sin pérdida en el perfil pequeño cuando es compatible. `xactora.memoryReport()` ofrece métricas de memoria explícita y heap cuando el navegador lo expone; el editor dispone de diagnóstico bajo demanda en Ayuda → Auditar editor. Las métricas no representan la RAM física total.

La preparación de luces locales reutiliza los planos del frustum por cámara y calcula la dirección sólo para luces admitidas; se conserva el orden de admisión y el layout GPU.

El renderer agrupa geometría compatible por malla, material y estado de render. Las copias de un asset pueden compartir geometría y texturas: esto reduce memoria duplicada y draw calls, pero el trabajo geométrico y de píxeles de las instancias visibles no desaparece. Los LOD, culling e impostores reducen ese trabajo cuando la política de calidad los considera adecuados.

La iluminación interna utiliza HDR lineal y presentación SDR con tone mapping. Los lightmaps HDR y probes son mecanismos de iluminación estática/mixta con validación de dependencias y atlas compartidos; se evita la contribución duplicada sólo en los casos soportados. El runtime usa `bakingLights:'autobake'` por defecto, y el editor emplea su configuración de autoría. La generación UV2, simplificación de geometría lightmapped e impostores tienen restricciones y controles experimentales. No se promete GI dinámica general ni un baker de path tracing.

Las opciones de post y entorno se activan según configuración y presupuesto. No equivalen a simulación atmosférica volumétrica completa, hidrología, fluidos, refracción física del agua ni AA temporal. Los perfiles de calidad son configuraciones escalables del mismo renderer, no motores paralelos.

### Mundo abierto y recursos

El motor puede cargar recursos GLB de forma cooperativa y cancelable, preparar geometría y derivados en workers y mantener regiones visuales residentes con límites. El streaming físico usa tiles XZ alrededor de anclas de gameplay, con sus propios límites y estados de disponibilidad. Las consultas de física no dependen del LOD ni del frustum gráfico. Los recursos compartidos sobreviven mientras hay consumidores; el sistema de recursos contabiliza asignaciones propias, no la VRAM o RAM física total del equipo.

Los mecanismos regionales requieren fuentes y configuración adecuadas al juego; no convierten automáticamente cualquier GLB en un mundo infinito sin límites. Existen formatos comprimidos nativos sujetos a capacidad y un contrato de KTX2; la transcodificación Basis universal no está empaquetada como backend funcional listo para todos los dispositivos (ver [`vendor/basis/README.md`](vendor/basis/README.md)).

### Gameplay y cámaras

`character` se dedica al movimiento físico. Puede recibir órdenes de una IA, de código del juego o de la entrada del jugador. `cameraController` decide posición y orientación de una cámara, sin exigir que el target sea un jugador o un personaje. Ambos componentes funcionan independientemente.

| Modo de cámara | Comportamiento |
| --- | --- |
| Fixed | Pose manual, sin control automático. |
| Free Fly | Vuelo libre con teclado y orientación por mouse. |
| WASD Fly | Navegación estilo Unreal con botón derecho + WASD. |
| Third Person | Seguimiento detrás del target, distancia/altura y orientación configurables; colisión opcional. |
| First Person | Vista a la altura configurable del target. |
| Orbit | Órbita y zoom alrededor del target; colisión opcional. |
| Top Down | Vista cenital con seguimiento. |
| Look At | Orientación hacia el target sin mover la posición. |

Para Third Person y Orbit, el SphereCast opcional usa colliders físicos actuales, incluyendo cuerpos movidos y tiles residentes. La cámara retrae la distancia al detectar obstáculos y recupera distancia gradualmente; una zona física no cargada no se interpreta como vacía. No se resuelve todavía toda penetración inicial ni se garantiza continuidad de la trayectoria entre poses. Para configurar las anclas y el radio de residencia, ver [`docs/PHYSICS_STREAMING.md`](docs/PHYSICS_STREAMING.md). Las cámaras de juego sólo actualizan su controlador durante simulación. Se conserva la lectura del seguimiento legacy para escenas anteriores sin controlador explícito. La cámara de gameplay publica su pose al final del paso fijo, después de física; el movimiento relativo usa la última vista completa de simulación. Con `interpolatePhysics:true`, el vuelo utiliza interpolación TRS y el seguimiento de targets interpolados se resuelve visualmente sin escribir estado de gameplay ni consumir input. Con escala temporal cero, el controlador de gameplay no avanza; la cámara de autoría sigue independiente. Todo gameplay requiere Worker. Ver [checkpoint 0.9.116](docs/EDITOR_09116.md) para pruebas, costes y límites.

## Editor visual

El editor es una aplicación de autoría separada del runtime. Trabaja sobre el ECS y el renderer reales, con proyectos externos en disco.

- Proyectos con `<nombre>.xac` (JSON), `assets/` y `scenes/`; apertura y conservación de `project.json` legacy sin migración automática; IDs persistentes, rutas relativas y manifiesto de dependencias de la escena derivado de las referencias authored.
- Jerarquía de actantes con menú contextual en cascada (crear hijos por categoría, expandir/contraer ramas, copiar/pegar dentro del proyecto, duplicar y eliminar), mismo menú de creación desde el botón +; búsqueda inteligente configurable por nombre, tipo de componente, nombre de script, tags y GUID con menú flotante que conserva el espacio del árbol; pestaña Escenas con proyecto padre, escenas hijas e Inspector de propiedades con autoguardado e indicador de disco; virtualización de listas; Inspector de componentes con catálogos virtualizados, edición de propiedades, reparentado, duplicación y eliminación.
- Viewport 3D con navegación RMB+WASD, gizmos, selección AABB, grilla métrica, cursor de autoría gobernado por la visibilidad general de iconos (su preferencia propia se conserva), maximización y HUD de rendimiento arrastrable dentro del viewport, doble clic para alternar FPS y detalle, recuperable desde Ver. Muestra FPS, draw calls, GPU/CPU/frame, VRAM contabilizada por el renderer de autoría (incluye recursos compartidos y en retirada) y heap JS usado que informa el navegador cuando está disponible; no es VRAM/RAM física total. Diagnóstico accesible desde Ver, no modal, flotante, arrastrable por título, con cierre, actualización bajo demanda y registro CPU; conserva métricas de la cola GPU, no controles de comparación manual (en Unified Update).
- Interfaz adaptable, temas Ice/Matrix/Graphite, tipografía del sistema, halo CSS, interruptores booleanos nativos con estilo compartido, español/inglés y preferencias locales.
- Selección incremental de filas de jerarquía y assets, edición TRS sin reconstruir paneles, selector virtualizado compartido de texturas, materiales, modelos GLB, mallas, audio, scripts, prefabs y actantes, muestras de texturas asignadas y selectores cuadrados de color sRGB con edición lineal numérica y HDR, y cola acotada de previsualizaciones de fondo.
- Biblioteca de assets con carpetas, vistas de iconos/detalle, previews PBR y animados, caché binaria; importación de GLB rígidos y animados, mallas, materiales, texturas, audio y scripts vinculables. Conservación del original GLB y extracción referenciada de subassets, sin duplicar binarios innecesariamente.
- Espacio Scripts de estilo IDE: árbol virtualizado de archivos y carpetas bajo demanda, editor JavaScript/JSON/HTML/CSS con colores de sintaxis y Markdown/TXT como texto editable, numeración, indentación, parejas de llaves, paréntesis y corchetes con colores por anidación y resaltado de pareja al mover el cursor; parejas de etiquetas HTML explícitas. Diagnóstico automático tras una pausa de escritura, con número de línea, marca de error y detalle inferior; JavaScript mediante parser de módulos Node, JSON mediante `JSON.parse`, HTML/CSS mediante comprobaciones estructurales acotadas y valores CSS reconocidos por el navegador. Verificación manual desde Edición. Autocompletado contextual JavaScript de la API Worker (`this.engine`, `this.actant`, componentes conocidos), firmas, argumento activo y correcciones de nombres al aceptar. `Ctrl+Space` solicita sugerencias JS; `Ctrl+S` guarda. Archivos de texto admitidos bajo la raíz del proyecto con escritura atómica y control de hash; las escenas JSON y prefabs admiten edición y guardado con validación del codec; al guardar la escena activa se reconstruye su autoría antes de volver al viewport. Los JSON de manifiesto legado, copias y descriptores generados se abren como copias editables descargables sin sobrescribir el original. Abrir archivos sueltos permite editarlos y descargarlos. No ejecuta JS ni monta HTML/CSS del usuario durante el análisis. Implementación específica en `editor/script-editor.js`, sin dependencias externas. Asistencia léxica hasta 64 Ki caracteres; no servidor semántico completo, validador HTML/CSS de conformidad ni análisis de lenguajes embebidos. Archivos mayores hasta 2 MiB en texto plano, comprobación explícita de sintaxis JS/JSON. Escena, Scripts y Configuración son excluyentes: se suspende el render de autoría fuera de Escena y se desmonta Scripts al salir, conservando un borrador y los recursos de autoría. Paleta e iconos sin glow, menú contextual sin toolbar duplicada.
- Materiales `.mat` persistentes, mapas PBR y edición compartida, gestión de referencias y recursos; reimportación GLB compatible con estructura existente. Al importar GLB, se conserva el GUID/identificador authored si existe, o el ID persistente de asset si no existe; los descriptores vinculan las primitivas a los `.mat`. Se extraen valores por defecto, propiedades glTF, extensiones y metadatos de texturas en una sección de procedencia independiente de los valores PBR activos. Specular (KHR_materials_specular) y Specular Glossiness (KHR_materials_pbrSpecularGlossiness) comparten el PBR WGSL; otras extensiones y configuraciones UV/sampler no soportadas se conservan como datos. El .mat es la autoridad: al abrir una escena se resuelven sus materiales por ID y se actualiza su manifest derivado únicamente si cambió. Las escenas cerradas se sincronizan al abrirlas. El Inspector evita guardados de material sin cambios efectivos. Los materiales residentes sólo conservan la receta gráfica; la procedencia GLB se conserva en disco y se consulta al inspeccionar el archivo. La reimportación GLB explícita y compatible restablece los .mat conservando identidades.
- Selección y transporte de clips, play/pause/restart/stop, seek y navegación de preview; estados temporales de animación no se escriben como configuración authored.
- Prefabs como plantillas de jerarquías independientes, creación de nuevas copias con GUIDs propios, edición explícita de plantillas. Prefabs vinculados y overrides pospuestos.
- Vista de autoría independiente por escena: posición y rotación del viewport en `editorViewport` dentro del JSON de escena; recuperación al abrir, guardado automático por gesto o ráfaga de rueda, sin historial ni cámara runtime. Escenas antiguas sin metadata usan la vista predeterminada.
- Autoguardado FIFO, historial Undo/Redo acotado, generación directa de la escena v2 sin construir un documento v1 intermedio, reutilización del JSON de transacción en la solicitud de guardado, comprobación de tamaño UTF-8 sin asignación de Blob cuando el límite está garantizado, escritura de escena atómica por archivo, indicadores de guardado y validación de documentos antes de reconstruir.
- La navegación de autoría (RMB + WASD/Q/E) usa el delta CPU no escalado del Clock antes de la admisión gráfica, no la cadencia de presentación. Sólo registra su consumidor durante el gesto; guarda la pose del viewport con el flujo existente. No necesita un Worker exclusivo para la cámara ni ejecuta scripts de gameplay durante edición.
- La toolbar de autoría contiene Play: solicita una pestaña independiente en un origen loopback temporal de sólo lectura. Usa el mismo constructor de paquete/runtime de exportación. El editor continúa en autoría, con sus recursos residentes; el juego tiene su propia instancia. Cerrar el juego o su control Detener finaliza el preview. La resolución de juego proviene del proyecto y la del viewport de las preferencias de autoría. Pause, Step e Inspector en pausa pertenecen al runtime independiente. Se conserva aislamiento: scripts de confianza registrados sólo en Worker de simulación, no evaluación en el origen del editor. No hay destino embebido ni fallback de gameplay local. Los proyectos antiguos conservan sus escenas y assets. Vista rápida con un solo motor pospuesta por decisión del operador. [Continuidad vigente](docs/CONTINUITY_09257.md).
- Crear/Abrir proyecto valida la ruta absoluta según el servidor local; una carpeta existente nunca se sobrescribe y el diálogo ofrece abrirla explícitamente, conservando la validación del manifiesto.
- Auditorías centralizadas en Ayuda, incluida validación WebGPU nativa en equipos compatibles.

## Inicio rápido

Requisitos: Node.js 20 o superior para el servidor de desarrollo y un navegador con WebGPU habilitado y adaptador compatible. No se necesita instalar paquetes npm para ejecutar el proyecto. Usar localhost o HTTPS, no `file://`.

En Windows, extraer el ZIP completo y ejecutar `START.bat`. Abre el editor en **http://127.0.0.1:8918/editor/**.

En cualquier plataforma, desde la carpeta del motor:

```bash
node tools/server.js --open
```

Alternativamente, `npm start` utiliza el puerto 8080 sin apertura automática; abrir `http://127.0.0.1:8080/editor/`. Ayuda → Auditar editor ejecuta en un clic la auditoría nativa, memoria antes/después, Web Audio e input sintético y registra el JSON en la consola. Los laboratorios técnicos independientes siguen accesibles directamente en `/editor/audits/` (rutas antiguas `/examples/` redirigidas). El puerto puede configurarse mediante `PORT`, pero las preferencias de LocalStorage corresponden al origen de cada puerto. Si el puerto habitual está ocupado, detener el servidor anterior antes de abrir la versión nueva. Crear o abrir un proyecto válido para iniciar la autoría. Los proyectos no deben almacenarse dentro de los archivos de distribución del motor.

### Uso del runtime desde JavaScript

Para juegos exportados, el manifest v2 y `openProjectGame()` abren siempre la sesión autoritativa. Reexportar los paquetes anteriores a .148; no existe fallback de simulación local. Las escenas persistentes v2 y los prefabs v1 conservan su formato.

```js
import { openProjectGame } from './src/assets/project-game.js';
const game = await openProjectGame(document.querySelector('#game'),
    new URL('./game.json', import.meta.url), { allowProjectScripts: true });
await game.play();
// await game.pause(); await game.step(); await game.dispose();
```

`allowProjectScripts: true` autoriza explícitamente el código de confianza del paquete. No es un sandbox de código hostil. Para integraciones directas, `xactoraengine.create(canvas, options)` inicializa WebGPU de forma asíncrona; después abrir una sesión con `openWorkerScene` (ver abajo). La entrada clásica `src/xactoraengine.global.js` expone la misma clase tras resolver `xactoraengineReady`. Servir `src/` completo por HTTP/HTTPS. `start()` necesita una sesión Worker abierta; `startPreview()` sirve exclusivamente para autoría. `dispose()` libera recursos y termina la sesión. Los scripts de gameplay actúan sobre `this.actant` y `this.engine` dentro del Worker; main no modifica sus espejos para cambiar el juego.

### Entrada táctil de gameplay

`xactora.input.setTouchControls(true)` habilita gestos en el canvas enfocable (`tabindex="0"`); `false` los desactiva, limpia las entradas y restaura su estilo `touch-action` previo. El paquete de Play captura la entrada y limpia su estado en Pause/Stop. No se captura el resto de la página.

| Zona del canvas | Gesto y efecto |
| --- | --- |
| Mitad izquierda | Stick flotante: arrastrar desde el punto inicial para movimiento analógico en X/Z. |
| Mitad derecha, excepto esquina de salto | Arrastrar para orientar cámaras Free Fly, WASD Fly, First Person, Third Person u Orbit. |
| Último 25% de ancho y alto (esquina inferior derecha) | Pulsación de salto en personajes con `playerInput:true`. |

Se mantienen roles por contacto, incluso si el dedo cruza otra zona; un dedo por rol, con hasta tres contactos simultáneos. El teclado tiene prioridad de movimiento, luego el stick táctil activo, luego el gamepad. Free Fly y WASD Fly consumen el movimiento para la cámara; los modos con target no lo consumen. En móvil WASD Fly admite gestos sin botón derecho; con mouse conserva su regla original. Fixed, Top Down y Look At no consumen el arrastre de vista. No hay pinch, vuelo vertical táctil ni HUD de juego personalizable todavía. Los controles pertenecen al canvas del juego aislado. El consumidor puede diseñar su propia interfaz usando punteros crudos con los gestos integrados desactivados.

### Escenas en runtime, NPC y tags

`game.load('Second.json')` cambia la escena declarada del paquete, cierra ordenadamente la sesión anterior y abre el Worker siguiente. Los cambios de transformaciones, físicas y Actantes de gameplay pertenecen a scripts del Worker. Por ejemplo:

```js
onUpdate() {
    this.engine.physics.setCharacterMove(this.actant, 0, 1);
}
```

`npc` es un marcador habilitable que excluye input humano; no añade IA ni avoidance. Las consultas por tags son sensibles a mayúsculas. Pointer Lock se solicita mediante un gesto explícito en el canvas del juego; Pause/Stop liberan la captura. El editor no ejecuta scripts de proyecto en su origen.

### Uso del multihilo en juegos y en la API

Play y Archivo → Exportar juego utilizan obligatoriamente la arquitectura multihilo. El motor empaquetado prepara los assets autorizados y llama a la misma sesión que puede utilizar una integración JavaScript:

```js
const session = await engine.openWorkerScene(document, {
    assets,
    remoteInput: true,
    remoteAudio: true,
    interpolatePhysics: true,
    interpolatePoses: true, // si existen rigs o prefabs GLB diferidos compatibles
    morph: true
});
await session.resume();
await session.pause();
await session.step(); // paso fijo manual a escala temporal 1
await session.close(); // cierre ordenado y espera de retiros GPU
```

Usar escenas authored v2 compatibles, el motor detenido, los recursos resueltos por el propietario y un módulo de scripts de confianza (`moduleURL`, mismo origen, exportación `registerSimulationScripts`). Omitir `interpolatePoses` si no hay rigs ni prefabs diferidos. `await engine.start()` reanuda la sesión abierta; `await engine.start({singleFrame:true})` avanza un paso en pausa. `session.timing` y `engine.time` exponen el tiempo autoritativo remoto. `setFPS` limita la presentación; configurar `setTimeScale` antes de abrir. Pausar o perder foco limpia la entrada y ocultar la pestaña solicita pausa. Los callbacks de autoría `frameSystems` no ejecutan gameplay remoto. `engine.stop()` aborta inmediatamente; un cierre normal debe terminar antes de liberar los assets compartidos. Worker no es sandbox de scripts.

**Snapshots y animación.** Las matrices exactas, paletas esqueléticas y pesos morph pertenecen al paso fijo capturado. La interpolación física usa `PhysicsPresentation` en el productor; la esquelética/morph usa TRS de dos estados consecutivos aceptados, cuaterniones de arco corto y jerarquía/inverse bind existentes. No hay Animator local de gameplay. Cortes, cambios de layout, saltos, loops, discontinuidades o pistas incompatibles conservan el estado exacto. Los modelos nativos se identifican por GUID raíz y clave del nodo de origen; las matrices de sus descendientes son siempre locales.

**Topología dinámica.** Las altas pertenecen a `engine.scenes.current` al finalizar la fase fija. Se permiten Actantes rígidos, reparentado dentro de la escena, componentes lógicos compatibles, scripts registrados, render con referencias lógicas admitidas, luces, cámaras y audio remoto. El Worker no acepta sustituir la escena por un World diferente, rebase de origen ni cambios parciales de la estructura interna de modelos nativos. Un modelo completo puede instanciarse o destruirse; sus referencias a recursos compartidos se mantienen mientras haya consumidores. Límite de 10.000 Actantes vivos y 100.000 GUID emitidos por sesión; no es un registro persistente de identidades globales.

**Prefabs y carga bajo demanda.** En Exportar juego → Prefabs de ejecución, seleccionar las plantillas por GUID; guardar selección para Play. El catálogo prepara los recursos anticipadamente por defecto. La opción «Cargar recursos de prefabs bajo demanda» admite preparación asincrónica y cancelación/reintento sin bloquear el Clock:

```js
onUpdate() {
    if (!this.instance && this.engine.scenes.requestPrefab(this.prefabGuid)) {
        this.instance = this.engine.scenes.instantiatePrefab(this.prefabGuid);
    }
}
```

`requestPrefab` sólo informa disponibilidad; `instantiatePrefab` exige recursos preparados. Una preparación pendiente; el propietario valida y registra referencias antes de instanciar. El catálogo admite hasta 1.000 documentos, 2 MiB por archivo, 8 MiB agregados y 10.000 nodos de plantilla. Sólo componentes compatibles y nodos GLB nativos completos, sin hijos authored propios; controladores de cámara con referencias locales. Cada instancia tiene GUID propios. Los recursos no usados se liberan entre escenas. Las celdas GLB elegibles también salen de GPU dentro de la misma escena por residencia espacial. El GLB monolítico se descarga completo inicialmente y sus datos CPU preparados permanecen mientras vive la plantilla; no es streaming HTTP por rangos. No se convierte automáticamente una escena plana en una referencia nativa particionada ni se mezclan ambas representaciones incompatibles del mismo recurso residente.

**Audio e Inspector.** `this.engine.audio.playClip(actant)`, `stopClip(actant)` y `setClipBusVolume(bus, volume)` envían estado/órdenes authored al único propietario Web Audio con `remoteAudio:true`; hasta 256 comandos por lote, no PCM ni nodos nativos. La reproducción requiere contexto desbloqueado mediante gesto. El paso manual no inicia sonido. `session.inspectActant(guid)` consulta el World autoritativo independientemente del render; devuelve `actant:null` si no existe. `session.editActant(guid,{position,rotation,scale,enabled})` sólo permite ediciones transitorias de hojas rígidas seguras en pausa; el Inspector de ejecución de Play utiliza esta API. No modifica el archivo authored ni avanza el Clock.

**Integración de bajo nivel.** `SimulationWorker.openScene` recibe `simulationDocument` y `simulationOptions` de `createWorkerScenePresentation`. Enlazar `bindTargets(client.targets, client.poses, client.morphs)`, reconciliar cada revisión antes de aplicar snapshots/audio y cerrar con los retiros GPU completados. La sesión del motor automatiza el contrato completo y es la vía recomendada. Sólo existe el protocolo revisionado; los selectores antiguos de layout fijo y matrices globales de descendientes nativos se retiraron en 0.9.147. No se eliminan validaciones, protecciones de identidad, variantes de calidad ni pruebas de referencia.

## Alcance pendiente y objetivos de calidad

La prioridad es completar una base profesional y estable, no acumular efectos o sistemas sin pruebas. Quedan abiertos: integración completa de gameplay y animación, UI táctil personalizable, pinch-to-zoom y control de cámara por gamepad, transiciones y cámaras avanzadas, navegación/avoidance, ampliación de herramientas de bake y exportación de juegos, UI de juego, audio de música por streaming, certificación de sesiones largas y móviles, y recuperación completa de device lost. Animaciones automáticas Idle/Walk/Run/Jump, Root Motion e IK están pospuestos. La ejecución directa de scripts externos y los prefabs vinculados/overrides requieren autorización explícita. La distribución en un único JS minificado con workers embebidos y BUILD.bat está pendiente de autorización de una herramienta de compilación; las dos entradas actuales siguen cargando ES Modules. Path Tracing Baker, efectos avanzados de GI, WebGL fallback y otras aspiraciones no se anuncian como disponibles.

Objetivos de rendimiento (no garantías): 30 FPS sostenidos en móvil modesto, 60 FPS en hardware moderno y 60 FPS o más en PC, con resolución, escena, perfil y presupuesto especificados. Las pruebas CPU o con comandos simulados no certifican el rendimiento WebGPU real. Los resultados de aceptación se documentan en CHANGELOG y los checkpoints.

## Organización del proyecto

| Ruta | Responsabilidad |
| --- | --- |
| `src/xactoraengine.global.js` | Entrada clásica opcional; expone la misma clase pública y la Promise de carga. |
| `src/core/` y `src/engine.js` | ECS, identidad, Transform, codec, entrada, cámara, reloj y coordinación del runtime. |
| `src/renderer/`, `src/gpu/` | Renderer WebGPU, recursos, shaders, iluminación, post y profiling. |
| `src/assets/`, `src/streaming/` | Importadores, trabajos de preparación y residencia visual. |
| `src/physics/` | Física, formas, solver, consultas y streaming físico. |
| `src/animation/`, `src/audio/` | Animación, morph, skinning coordinado, audio y ciclo de vida. |
| `editor/` | Interfaz de autoría y gestión del proyecto. |
| `tools/` | Servidor local, validación y herramientas de preparación. |
| `editor/audits/` | Diagnósticos técnicos independientes y fixtures de pruebas; accesibles desde Ayuda. |
| `tests/` | Pruebas funcionales, unitarias y de regresión. |
| `docs/` | Contratos, alcance y evidencia técnica. |

## Desarrollo, documentación y validación

```bash
npm test
npm run check
```

**Validación multihilo:** Ayuda → Laboratorio Unified Update → Ejecutar todas las pruebas → Descargar informe JSON. Mantener la pestaña visible y utilizar el servidor estándar iniciado con `START.bat`. El informe incluye CPU, GPU, bloqueo del hilo principal, paridad de escenas, cancelación HTTP GLB, retirada de celdas y comparación Main/Worker.

Las pruebas de integración del editor en `tests/editor-dom.py`, `tests/editor-assets-layout.py` y `tests/editor-virtual-layout.py` requieren un entorno de pruebas con Python y Playwright/Chromium ya disponible; no son dependencias de runtime. Ejecutar también las auditorías nativas desde el editor o sus páginas de diagnóstico con hardware WebGPU real.

- [AGENTS.md](AGENTS.md): única fuente normativa de reglas de desarrollo, autorización, rendimiento y auditoría.
- [Coordenadas](docs/COORDINATES.md), [arquitectura](docs/ARCHITECTURE.md), [escenas](docs/SCENES_093.md) y [contrato de proyectos y runtime](docs/EDITOR_0962.md): contratos y evolución del runtime.
- [LOD e impostores](docs/LOD_IMPOSTORS.md), [world streaming](docs/WORLD_STREAMING_ARCHITECTURE.md), [física regional](docs/PHYSICS_STREAMING.md), [lightmaps](docs/LIGHTMAPS.md) y [postprocesado](docs/POSTPROCESSING.md): diseño, API y restricciones por subsistema.
- [Controladores de cámara](docs/EDITOR_0958.md) y [colisiones de cámara](docs/EDITOR_0959.md): contrato de gameplay.
- [Autoguardado de proyecto y menú de jerarquía](docs/EDITOR_0963.md), [búsqueda](docs/EDITOR_0964.md) y [controles y ramas](docs/EDITOR_0965.md): contratos de autoría.
- [Roadmap 1.0](docs/ROADMAP_1_0.md), [plan maestro](docs/MASTER_PLAN.md) y [decisiones del proyecto](docs/PROJECT_DECISIONS_HISTORY.md): alcance, contratos y objetivos.
- [CHANGELOG.md](CHANGELOG.md): cambios vigentes; [historial completo separado](docs/HISTORY.md). La documentación histórica puede describir técnicas sustituidas; prevalece el contrato vigente.
- [Terceros y atribuciones](docs/THIRD_PARTY.md).

El Inspector de assets organiza los materiales en secciones plegables, muestra metadatos de geometría fuente e imágenes automáticamente y permite orbitar/zoom con el mouse (doble clic restablece). Las acciones de recarga, reemplazo y movimiento de texturas están en el menú contextual Assets, no en el Inspector. No hay controles ficticios de sampler por textura.
