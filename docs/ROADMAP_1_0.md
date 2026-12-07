# Xactora Engine 0.9.166 — Candidata de consolidación

- [Continuidad .166](CONTINUITY_09166.md): streaming por visibilidad/TTL sobre el planificador compartido, caché acotada, presión y retiro GPU; regresiones locales aprobadas. .165 PASS funcional físico, con objetivo rAF frío 133,37 ms fuera de rango; conservar pipeline de importación. .166 no se certifica físicamente hasta recibir el único JSON Unified Update con Krampus y verificar visualmente la escena. No confundir throughput de envíos, heap muestreado o inventario propio con FPS/RAM/VRAM físicos.
- Prioridad tras aprobación: checkpoint funcional, no ampliar alcance de forma automática. Orden propuesto y sujeto a autorización de arquitectura: .167 LOD/sombras (conservar calidad); .168 snapshots incrementales; .169 física/animación masiva; .170 auditoría integral. Permanecen diferidos VT real, formatos adicionales, backing persistente por página, IK/root motion, GI avanzada y certificación móvil. No se inicia aquí ninguna de esas fases.

# Xactora Engine 0.9.165 — Candidata de cierre de importación

- [Continuidad .165](CONTINUITY_09165.md): verificar físicamente bandas adaptativas, scratch de raster y recarga KTX2, <32 ms por segmento, BC7 bit-exact y 25 subsecciones Worker. La .164 pasó funcionalmente y redujo rAF máximo a 99,99 ms, pero maxSliceMs fue 68,395. Streaming por visibilidad/TTL pospuesto a .166 después de esta validación. No prometer límite absoluto de driver/GC.

# Xactora Engine 0.9.163 — Candidata de geometría compacta

- [Continuidad .163](CONTINUITY_09163.md): repetir auditoría UHD 605 y prueba visual; validar layout 20/24 B, picos heap/importación fría, cache KTX2 y 25 subsecciones Worker. No certificar tiempo máximo de GPU ni heap físico con pruebas simuladas. Mantener originales y resolución nativa. LOD/sombras, snapshots, física y VT pendientes.

# Xactora Engine 0.9.162 — Candidata de memoria persistente

- [Continuidad .162](CONTINUITY_09162.md): validar carga fría y recarga BC7 nativa en UHD 605, reserva explícita por rangos, memoria CPU recuperable y timeline; conservar la política de resolución. LOD/sombras, snapshots incrementales, física, codecs adicionales y residencia virtual siguen pendientes.

# Xactora Engine 0.9.161 — Candidata de estabilización

- [Continuidad .161](CONTINUITY_09161.md): completar auditoría física de caché, reimportación, geometría, inventario y escalabilidad antes de ampliar virtual texturing.

# Xactora Engine 0.9.160 — Candidata experimental Native BC7 & Paged Sources

- [Contrato](TEXTURES_09160.md): el operador reemplaza la política de reducción automática de mips y autoriza compresión GPU durante preparación. Validar BC7 real, calidad, tiempo, caché y Krampus bajo 96 MiB; completar formatos móviles, paginación de otros formatos y residencia virtual antes de declarar soporte universal. No alterar presupuestos ni Clock.

# Xactora Engine 0.9.159 — Candidata Native Texture Pipeline

- [Contrato](TEXTURES_09159.md): validar .159 físicamente con Unified Update y Krampus original; mantener fuentes intactas, budgets y runtime Worker. Fase siguiente: fuentes persistentes paginadas y residencia virtual 16K/32K, con autorización específica de los cambios de muestreo cuando corresponda. Evaluar compresión GPU sólo como preparación opcional de exportación, no codificar en carga en vivo. Continúan pendientes snapshots incrementales, culling de poses y escalabilidad física según .158. No certificar 1.0.

# Xactora Engine 0.9.158 — Candidata GPU Inventory & Worker Scalability

- [Checkpoint](EDITOR_09158.md): .157 validada físicamente (59,21 envíos/s); registrar inventario y resolución de streaming; medir nueve escenarios Worker con budgets existentes, sin cambiar producción ni hacer nuevas optimizaciones. Analizar JSON físico y localizar cuello de botella antes de elegir cambios. La causa histórica exacta de +3.201.036 B no está certificada. No afirmar escalabilidad física sin resultados.

# Xactora Engine 0.9.157 — Candidata Physics Hot Path & Dirty Instances

- [Checkpoint](EDITOR_09157.md): .156 física aprobada, déficit de pacing reducido a −1,21%. Implementadas exclusivamente las prioridades 1 (scratch físico) y 2 (dirty tracking de instancias). Comparar nuevo JSON Unified Update con .156 en Lenovo, observar P95/P99, pasos descartados, costes de física y contadores de instancias. Medir GC y cargas representativas antes de más cambios. No introducir SAB, VAT, SoA general, nuevas políticas de calidad ni fallback main.

# Xactora Engine 0.9.156 — Candidata Worker Presentation Pacing

- [Checkpoint](EDITOR_09156.md): .155 física Lenovo aprobada funcionalmente pero déficit gráfico Worker −41,80%. Defecto de pacing reproducido y corregido en pruebas virtuales, conservando arquitectura única; nuevas métricas en el mismo Unified Update. Prioridad: repetir informe físico ABBA en Lenovo, comparar contra .155 y medir callbacks ocupados, intercambio y aplicación. No declarar recuperación física, 1.0 ni certificar móvil. Mantener tareas de estabilización; no activar selector o fallback main. HDR opaque, memoria y demás pendientes sólo después de evaluar el pacing.

# Xactora Engine 0.9.155 — Candidata Editable Project Text & Game Splitters

- [Checkpoint](EDITOR_09155.md): edición segura de escenas JSON y prefabs, soporte MD/TXT, marca de dependencias JS y ajuste de viewport durante Play. Continuar estabilización y validación física.

# Xactora Engine 0.9.154 — Candidata Multi-language Code Workspace

- [Checkpoint](EDITOR_09154.md): resaltado de parejas y diagnóstico automático, edición de JS/JSON/HTML/CSS; preservar codecs de autoría y límite de análisis. Continuar estabilización y validación física del editor.

# Xactora Engine 0.9.153 — Candidata Contextual Script UI

- [Checkpoint](EDITOR_09153.md): refinamiento visual del editor de scripts y menú adaptado al espacio de trabajo activo. Conservar editor único, UI excluyente y runtime Worker; continuar estabilización general.

# Xactora Engine 0.9.152 — Candidata Script Workspace

- [Checkpoint](EDITOR_09152.md): editor de scripts contextual y espacios excluyentes, sin modificar el runtime Worker único. Validar interacción real, revisar límites de asistencia léxica antes de ampliar a análisis semántico; continuar estabilización general.

# Xactora Engine 0.9.151 — Candidata Editor Consolidation

- [Checkpoint](EDITOR_09151.md): limpieza demostrada de redundancias sin eliminar capacidades. Continuar ajustes del editor y estabilización del Worker único; verificar físicamente Play y Unified Update.

# Xactora Engine 0.9.150 — Candidata Dedicated Game Toolbar

- [Checkpoint](EDITOR_09150.md): toolbar exclusiva de Play embebido, bloqueo visual/funcional de autoría, maximización compartida y resolución en preferencias. Validar en GPU física y seguir ajustes del editor sin cambiar la arquitectura multihilo vigente.

# Xactora Engine 0.9.149 — Candidata Viewport & Floating Diagnostics

- [Checkpoint](EDITOR_09149.md): ocho mejoras de interfaz del operador, sin cambios de arquitectura de ejecución. Validar HUD, cursor, Play y diagnóstico, además del laboratorio Unified Update físico. Continuar estabilización del runtime único Worker.

# Xactora Engine 0.9.148 — Candidata Worker-only Gameplay

- [Checkpoint](EDITOR_09148.md): por decisión expresa del operador se elimina ejecución convencional de juego y selección adaptativa Main/Worker. Único runtime Worker, main propietario de recursos y autoría. Estabilizar Play/export y capacidades complejas dentro del Worker, residencia CPU y expulsión general, sonido audible, sesiones largas y móvil. .146 último checkpoint físico; aceptar .148 con informe único. Los apartados anteriores son historial, no requisitos vigentes.

# Xactora Engine 0.9.147 — Candidata Unified Worker Architecture

- [Checkpoint vigente](EDITOR_09147.md): .146 aprobada físicamente; arquitectura multihilo congelada y consolidada, sin variantes authored obsoletas. Priorizar estabilidad y eliminación de redundancias demostradas, no quitar capacidades activas. P3 streaming visual compartido validado en alcance; pendientes residencia CPU y expulsión general; P4 paridad compleja, P5 selección explícita hasta evidencia suficiente, P6 sonido audible, estabilidad sostenida, móvil y aceptación .147.

# Xactora Engine 0.9.146 — Candidata Shared Spatial Streaming

- [Checkpoint vigente](EDITOR_09146.md): .145 aprobada; P3 integra streaming espacial estático nativo y procedural existente con cámara Worker y retiro GPU, real HTTP GLB, cancelación/reintento y descarga de celdas comprobadas con GPU simulada. Queda aceptación física de la ruta nueva, expulsión general de otros recursos, compatibilidad restante/API e Inspector complejo (P4), selección explícita hasta evidencia suficiente (P5), sonido audible, uso prolongado y móviles (P6). No migrar escenas planas ni anunciar paridad universal.

# Xactora Engine 0.9.145 — Candidata Deferred Lifecycle Hardening

- [Checkpoint vigente](EDITOR_09145.md): .144 aprobada; estabilización de carga diferida/cierre/cambio de escena, cancelación recuperable, 40 cambios de escena adicionales Node con residencia estable. P3 carga diferida funcional, streaming espacial y expulsión intraescena pendientes; P4 Inspector básico validado, paridad restante y edición compleja pendientes; P5 dos A/B físicos sin superioridad universal, selección explícita; P6 aceptación .145, audio audible, estabilidad sostenida y móvil. No declarar paridad universal ni ampliar alcance ajeno al cierre.

# Xactora Engine 0.9.144 — Candidata Deferred Prefabs & Runtime Inspector

- [Checkpoint vigente](EDITOR_09144.md): .143 aprobada; P3 carga diferida opcional de catálogo, recursos preparados residentes hasta cambio de escena; P4 Inspector Play con edición segura en pausa; P5 evidencia A/B física sin superioridad universal, selección explícita; P6 validación física .144, sonido, estabilidad prolongada y móvil. Pendientes streaming espacial/expulsión intraescena, paridad API restante y edición de componentes complejos. No convertir pendientes en nuevas líneas de investigación ni declarar resuelta la paridad universal.

# Xactora Engine 0.9.143 — Candidata Dynamic Audio & View Components

- [Checkpoint vigente](EDITOR_09143.md): se cierra la implementación de componentes authored rígidos restantes de luz/cámara/audio; pendiente aceptación física. P3 carga bajo demanda/streaming; P4 paridad API fuera de este alcance, Inspector UI y edición; P5 selección adaptativa condicionada a informe comparativo real; P6 audio audible, estabilidad prolongada y móvil. Main predeterminado. Informe .142 no recibido: no declarar checkpoint físico posterior a .141 hasta nueva evidencia.

# Xactora Engine 0.9.142 — Candidata Authoritative Inspection & Runtime Comparison

- [Checkpoint vigente](EDITOR_09142.md): .141 aprobada físicamente; P4 añade consulta autoritativa de sólo lectura, P5 añade comparación A/B real del runtime (pendiente ejecutar en hardware del operador). No confundir la consulta con Inspector UI completo ni medición de escena de laboratorio con certificación de juego/móvil. P3 pendientes carga bajo demanda/streaming y componentes dinámicos restantes; P4 paridad API e Inspector UI/edición; P5 selección adaptativa condicionada a evidencia; P6 sonido audible, estabilidad prolongada y móvil. Main sigue disponible y predeterminado.

# Xactora Engine 0.9.141 — Candidata Resident Native GLB Lifecycle

- [Checkpoint vigente](EDITOR_09141.md): .140 aprobada por operador. P3/P4 avanzan con alta y baja completa de GLB residentes por prefab, incluso sin rigs iniciales, poses y morph revisionados, retirada de deformación con fence y empaquetado de GLB exclusivo de catálogo. Guards de jerarquía y componentes internos conservados. Pendientes: carga diferida/streaming (no confundir residencia de catálogo con streaming), altas de luz/cámara/audio, API/imports/Inspector remoto; comparación real y adaptación P5, estabilidad prolongada, sonido audible, móvil y release P6. Main sigue disponible y predeterminado; no anunciar cierre total del multihilo.

# Xactora Engine 0.9.140 — Candidata Mixed Rigid / Native GLB Runtime

- [Checkpoint vigente](EDITOR_09140.md): .139 aprobada mediante informe físico completo. P3/P4 avanzan: topología rígida y catálogo por GUID compatibles con modelos nativos residentes fijos en la misma escena, offsets de deformación revisionados, cortes de interpolación, empaquetado mixto y retirada GPU. Todavía no paridad de altas/bajas nativas, streaming/carga diferida, altas de luz/cámara/audio, imports/API e Inspector. P5/P6 abiertos: medición comparable del juego completo, selección adaptativa, sonido audible, móvil y release. Priorizar los bloqueos del multihilo, no ampliar efectos ni eliminar main útil.

# Xactora Engine 0.9.139 — Candidata Packaged Rigid Prefab Catalog

- [Checkpoint vigente](EDITOR_09139.md): .138 aprobada por operador. P3/P4 parciales: catálogo seleccionado de prefabs v1 rígidos por GUID, dependencias empaquetadas, carga única del catálogo y assets residentes entre escenas, mismo runtime Play/export y registro de scripts. Worker catálogo sólo escenas rígidas v2. Pendientes carga diferida y streaming, GLB dinámico, altas de luz/cámara/audio, imports/API, Inspector remoto y sonido audible. P5/P6 abiertos: benchmark de juego real, selección adaptativa, certificación móvil y release. No retirar main ni guard de GLB.

# Xactora Engine 0.9.138 — Candidata Resident Rigid Runtime Prefabs

- [Checkpoint vigente](EDITOR_09138.md): .137 aprobada mediante informe JSON completo. P3 parcial ampliado: prefabs v1 rígidos residentes mediante documento suministrado al SceneManager, con GUID nuevos, scripts, colliders, lifecycle y mismo protocolo estructural; no se habilitan modelos nativos dinámicos. P4 parcial: runtime compartido, pendiente selección y empaquetado explícito de archivos prefab/dependencias, altas luz/cámara/audio, GLB dinámico, streaming, imports/API general, Inspector y audio audible. P5/P6 abiertos: juego real main/Worker, adaptación, móvil y release. Conservar ruta convencional y guard de GLB fijo.

# Xactora Engine 0.9.137 — Candidata Resident Rigid Visual Topology

- [Checkpoint vigente](EDITOR_09137.md): .136 global PASS, informe truncado. P3 parcial ampliado: render rígido dinámico con assets residentes inicialmente referenciados, revisión de descriptores, retirada de buffers por fence durante crecimiento. P4 parcial; faltan altas de luz/cámara/audio, otros assets, prefabs/GLB dinámicos, streaming, imports/API, Inspector, sonido audible. P5/P6 abiertos: juego real main/Worker, adaptación y móvil. P95 churn aislado superior; medir antes de afirmar mejora. Mantener main y GLB fijo.

# Xactora Engine 0.9.136 — Candidata Dynamic Identities & GPU Retirement

- [Checkpoint vigente](EDITOR_09136.md): .135 aprobada en el alcance reportado; autorización de protocolo estructural y retirada GPU. P3 parcial ampliado: creación lógica, destrucción rígida, componentes lógicos, revisiones y GUID nunca reasignados dentro de la sesión Worker, memoria GPU retirada tras fence. Falta alta visual/nativa/prefabs, cambios de componentes visuales y audio, streaming, imports/API, Inspector, audio audible, benchmark de juego real, adaptación y móvil. P4 parcial, P5/P6 abiertos. Mantener main por defecto y protecciones de GLB hasta reemplazo validado; no introducir otra arquitectura paralela.

# Xactora Engine 0.9.135 — Candidata Authored Rigid Reparenting

- [Checkpoint vigente](EDITOR_09135.md): 0.9.134 aprobada físicamente, incluidas órdenes de audio (no audible). P3 parcial: reparentado rígido intraescena sin cambio de layout, validación de matrices/activación/cámara/audio y cortes. Pendientes topología general (alta/baja de identidades/componentes, native GLB), streaming, imports/API general, Inspector remoto, sonido audible, A/B de juego real, selección adaptativa y móvil. No activar Worker automáticamente ni retirar main. P4 parcial; P5/P6 abiertos. El siguiente cambio significativo de protocolo/ownership requiere diseño y autorización específica conforme a AGENTS.md.

# Xactora Engine 0.9.134 — Candidata Authored Audio Commands

- [Checkpoint vigente](EDITOR_09134.md): reproducción de clips authored desde scripts main/Worker integrada en paquete, con órdenes acotadas y lifecycle; 0.9.133 aprobada en Unified Update físico. P3 avanza; validar sonido real y casos de audio/buses en navegador. Topología dinámica, streaming, otras API/imports, Inspector remoto, A/B real main/Worker, selección adaptativa y móvil siguen abiertos. No retirar main ni activar Worker automáticamente sin evidencia. P4 parcial; P5/P6 abiertos.

# Xactora Engine 0.9.133 — Candidata parcial Worker Audio State & Lifecycle

- [Checkpoint vigente](EDITOR_09133.md): estado authored de audio de topología fija independiente de snapshots gráficos; reproducción explícita mediante API de consumidor de paquete existente, invalidación de voces, cancelación y liberación. P3 parcial, audio de scripts headless y paridad completa siguen abiertos. P4 parcial; P5/P6, topología dinámica, streaming, Inspector remoto, selección adaptativa y móvil pendientes. Conservar modo convencional; no activar Worker por defecto.

# Xactora Engine 0.9.132 — Candidata correctiva

- [Checkpoint vigente](EDITOR_09132.md): script authored estándar 0.9.131 confirmado visualmente por operador. Corrección de diálogo Crear/Abrir sin modificar núcleo. Pendientes audio, topología dinámica, streaming, paridad de API/imports, Inspector remoto, rendimiento comparativo, selección adaptativa y certificación móvil; mantener ruta convencional.

# Xactora Engine 0.9.131 — Candidata

- [Checkpoint vigente](EDITOR_09131.md): 0.9.130 Play confirmado por operador en ambas modalidades. Worker incorpora scripts authored empaquetados de confianza con cabecera estándar y dependencias nativas relativas; mismo registro y ScriptSystem, sin código de usuario en servidor ni en hilo gráfico. Pendiente confirmar Play real con script, imports generales, paridad de API de gameplay, audio, topología dinámica, streaming, Inspector remoto y selección adaptativa basada en medición de ambos modos. Mantener ejecución convencional; no declarar estabilidad total ni rendimiento móvil sin evidencia.

# Xactora Engine 0.9.130 — Candidata correctiva

- [Checkpoint vigente](EDITOR_09130.md): corregida apertura multihilo de paquetes con materiales/manifest no vacío, reproducción exacta del error y regresión con exportador real. Foco condicionado a gesto. Pendiente confirmación física de Play, scripts authored en Worker, audio, topología, streaming, Inspector remoto y selección adaptativa. Sin cambio de arquitectura ni nuevo reloj.

# Xactora Engine 0.9.129 — Candidata

- [Checkpoint vigente](EDITOR_09129.md): 0.9.128 aprobada. Play viewport y pestaña mediante runtime de exportación en origen estático temporal, scripts authored convencionales, Worker optativo para escenas compatibles sin scripts. Falta validar navegación y GPU física, resolver imports authored en Worker, audio, topología, streaming, Inspector remoto, mediciones y selección adaptativa. No activar automáticamente ni retirar ejecución convencional.

# Xactora Engine 0.9.128 — Candidata

- [Checkpoint vigente](EDITOR_09128.md): operador confirmó la 0.9.127 física, incluido combinedMotion y animatedRuntime. Navegación de autoría desacoplada de la admisión de imágenes, sin segundo Clock. P3/P4/P5 abiertos: audio, topología, streaming, Play/export, frontera de confianza de scripts authored, adaptación y coste total/móvil. No eliminar ruta convencional ni declarar equivalencia universal sin evidencia.

# Xactora Engine 0.9.127 — Candidata

- [Checkpoint vigente](EDITOR_09127.md): 0.9.126 aprobada por operador. P3/P4 parcial: sesión autónoma con GLB animado y morph, movimiento/cámara del productor y pose del consumidor a la misma fracción. Validación física nueva pendiente, Editor DOM sin certificación completa. Pendientes audio, topología dinámica, streaming, integración Play/export, adaptación y coste total/móvil; no activar por defecto.

# Xactora Engine 0.9.126 — Candidata

- [Checkpoint vigente](EDITOR_09126.md): 0.9.125 aprobada por operador, incluyendo interpolación esquelética/morph en GPU física. P3/P4 parcial: `openWorkerScene` optativo coordina Worker y proyección dentro del núcleo, captura input y ejecuta presentación con admisión previa; pausa, paso, reanudación, cierre y aborto. Regresión local aprobada; validar `workerScene.runtime` en navegador físico. Pendientes movimiento+pose, prueba autónoma de personajes animados, audio, topología dinámica, streaming, integración Play/export, paridad de API y mediciones de coste total/adaptación y móvil. No activar por defecto.

# Xactora Engine 0.9.125 — Candidata

- [Checkpoint vigente](EDITOR_09125.md): 0.9.124 confirmada por operador; interpolación optativa de poses locales y pesos morph entre dos snapshots consecutivos en consumidor, con identidad de muestra separada del paso. Alcance conservador: matrices externas estables y pistas lineales, fallback exacto en discontinuidades. Pendientes GPU física de la nueva ruta, interpolación combinada de movimiento/pose, input automático, audio, topología, streaming, Play/export, adaptación y móvil. No activar Worker general.

# Xactora Engine 0.9.124 — Candidata

- [Checkpoint vigente](EDITOR_09124.md): 0.9.123 confirmada en navegador físico del operador. P2/P3 parciales: transferencia morph authored, input procesado remoto y muestreo visual rígido del productor con PhysicsPresentation. Pendientes validación física nueva, interpolación de poses y entre snapshots en consumidor, audio, topología, streaming, Play/export, adaptación y móvil. No activar multihilo general.

# Xactora Engine 0.9.123 — Candidata

- [Checkpoint vigente](EDITOR_09123.md): 0.9.122 confirmada en navegador del operador; P2 parcial incorpora binding gráfico authored GLB de topología fija. Pendientes GPU física de nueva ruta, interpolación, morph, topología, P3–P6 y gates A–J. No activar Worker general.

# Xactora Engine 0.9.122 — Candidata

- [Checkpoint vigente](EDITOR_09122.md): 0.9.121 confirmada en GPU física y DOM completo repetido PASS; P2 parcial amplía `openScene` con definición lógica GLB explícita compartida por asset. Pendientes confirmación nueva ruta browser, binding gráfico authored, interpolación, morph, topología, P3–P6 y gates A–J. No activar Worker general.

# Xactora Engine 0.9.121 — Candidata

- [Checkpoint vigente](EDITOR_09121.md): 0.9.120 confirmada en GPU física; identidad de origen GLB entre hilos en alcance configurado. Pendientes DOM completo, confirmación nueva ruta browser, integración authored, interpolación, morph, topología, P3–P6 y gates A–J. No activar Worker general.

# Xactora Engine 0.9.120 — Candidata

- [Checkpoint vigente](EDITOR_09120.md): 0.9.119 confirmada por operador; P2 parcial añade publicación de paletas GLB con matrices del mismo paso y consumo explícito mediante SkinningManager existente sin Animator local. Pendientes paridad física GPU de la nueva ruta, integración authored GLB, morph, interpolación, topología, P3–P6 y gates A–J. No activar Worker general.

# Xactora Engine 0.9.119 — Candidata

- [Checkpoint vigente](EDITOR_09119.md): 0.9.118 confirmada en navegador físico; P2 parcial separa datos GLB CPU de gráficos y verifica transferencia inicial de rigs, pose y collider. Pendientes integración authored de GLB/skin, interpolación, morph, topología, P3–P6 y gates A–J. No activar Worker general.

# Xactora Engine 0.9.118 — Candidata

- [Checkpoint vigente](EDITOR_09118.md): 0.9.117 validada en navegador real; P2 parcial con proyección rígida de render/light/cámara, recursos residentes compartidos, sin duplicar gameplay. Pendientes GLB/skin, interpolación, topología, P3–P6 y gates A–J. No activar Worker general.

# Xactora Engine 0.9.117 — Candidata

- [Checkpoint vigente](EDITOR_09117.md): 0.9.116 confirmada por operador; P2 parcial con escena authored headless acotada, codec/GUID y paridad de 60 pasos. Rechazo de capacidades no soportadas y cierre ordenado. Pendientes proyección visual/GLB, topología, input/audio/streaming, integración Play/export, mediciones/adaptación y gates A–J. No activar Worker general.

# Xactora Engine 0.9.116 — Candidata

- [Checkpoint vigente](EDITOR_09116.md): corrección P1 cámara→gameplay con paridad de trayectoria CPU, incluso sin admisión de frames. Validar fluidez y costes en GPU/dispositivo real; continuar P1 dependencias restantes y paridad de escenas antes de P2–P6. No activar Worker general; gates A–J y aplazamientos vigentes.

# Xactora Engine 0.9.115 — Candidata

- [Checkpoint vigente](EDITOR_09115.md): navegación de autoría durante preview, regresiones y auditoría P1. Bloqueante de cámara relativa a presentación reproducido; autorización de frontera fija/presentación y paridad antes de integrar Worker de proyectos. Conservar Unified Update centralizado, gates A–J y pruebas físicas ya aprobadas de 0.9.114.

# Xactora Engine 0.9.114 — Candidata

- [Checkpoint vigente](EDITOR_09114.md): consolidación de pruebas temporales en Unified Update. Validar informe único en navegador del operador; mantener gates de 0.9.113 y paridad multihilo de proyectos completos.

# Xactora Engine 0.9.113 — Candidata

- [Checkpoint](EDITOR_09113.md): consolidación temporal, diagnóstico de cola GPU y Worker experimental. Validación física y comparación 2/4, paridad de proyectos completos, optimización móvil y gates A–J pendientes. No activar multihilo general sin evidencia.

# Xactora Engine 0.9.108 — Candidata

- [Checkpoint](EDITOR_09108.md): exportación inicial, HUD 2D/táctil, backup de escenas, recuperación controlada y juego de referencia. Mantener A–J y gates físicos; scripts exportados de confianza, UI 3D, baking persistente, robustez integral, estabilidad prolongada, móvil y API aún abiertos. DDGI no autorizado; vistas ortográficas, timeline y Path Tracing Baker pospuestos. No declarar 1.0 estable.

# Xactora Engine 0.9.107 — Candidata

- [Checkpoint vigente](EDITOR_09107.md): ciclo de vida de raíces gestionadas y recuperación de cámara. Mantener A–J, integración gameplay/juego completo, consolidación y estabilización física/móvil. Vistas ortográficas, timeline/keyframes/curvas y Path Tracing Baker pospuestos. No declarar estable. Comparación con Orillusion requiere benchmark externo equivalente, sin dependencia del motor.

# Xactora Engine 0.9.106 — Candidata

- [Checkpoint vigente](EDITOR_09106.md): evitar serializaciones redundantes en apertura de escenas. Mantener A–J, integración gameplay/juego completo y estabilización física/móvil. Vistas ortográficas, timeline/keyframes/curvas y Path Tracing Baker pospuestos. No declarar estable. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.105 — Candidata

- [Checkpoint](EDITOR_09105.md): consolidación del registro de assets por petición; mantener A–J y gates físicos. Vistas ortográficas y timeline/keyframes/curvas pospuestos por el operador. Prioridad: consolidación, integración gameplay/juego completo y estabilización. No declarar 1.0 estable. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.99 — Editor profesional

- [Checkpoint vigente](EDITOR_0999.md): informe de referencias de assets, mantener A–J y pendientes de autoría. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.98 — Editor profesional

- [Checkpoint vigente](EDITOR_0998.md): selección múltiple y movimiento colectivo de assets; mantener A–J y pendientes de autoría. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.97 — Editor profesional

- [Checkpoint vigente](EDITOR_0997.md): arrastre de referencias y restablecimiento de propiedades; mantener A–J y pendientes de autoría. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.96 — Editor profesional

- [Checkpoint vigente](EDITOR_0996.md): asignación colectiva de referencias; mantener A–J y pendientes de autoría. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.95 — Editor profesional

- [Checkpoint vigente](EDITOR_0995.md): visibilidad por rama y bloqueo de picking; bloqueo integral y vistas ortográficas pendientes. Mantener A–J y AGENTS.md. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.94 — Editor profesional

- [Checkpoint vigente](EDITOR_0994.md): portapapeles de componentes y pegado colectivo; mantener A–J, pendientes y AGENTS.md. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.93 — Editor profesional

- [Checkpoint vigente](EDITOR_0993.md): componentes comunes y validación por lotes; mantener A–J, pendientes y AGENTS.md. Historial en CHANGELOG y checkpoints.

# Xactora Engine 0.9.92 — Editor profesional

- [Checkpoint vigente](EDITOR_0992.md): avance de frames y resolución de juego; pendientes y límites. Historial en CHANGELOG y checkpoints. Mantener A–J y AGENTS.md.

# Xactora Engine 0.9.91 — Editor profesional

- [Checkpoint vigente](EDITOR_0991.md): gizmos colectivos, arrastre y profiler; backlog restante y límites. Mantener A–J y AGENTS.md.

# Xactora Engine 0.9.90 — Editor profesional

- [Checkpoint vigente](EDITOR_0990.md): alcance implementado y backlog profesional autorizado pendiente. Mantener bloques A–J y AGENTS.md; no duplicar funcionalidades existentes. Historial en CHANGELOG.

# Xactora Engine 0.9.89 — Consolidación

- [Checkpoint vigente](EDITOR_0989.md). Mantener bloques A–J y autorizaciones; priorizar consolidación, residencia y gates físicos. Las entradas históricas idénticas se consultan en CHANGELOG.

# Xactora Engine 0.9.88 — Instance Packing Consolidation (candidata)

Historial completo de 0.9.88: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.87 — Light Preparation Efficiency (candidata)

Historial completo de 0.9.87: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.86 — Physics Efficiency & Robustness (candidata)

Historial completo de 0.9.86: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.85 — Skeletal Pose Allocation Efficiency (candidata)

Historial completo de 0.9.85: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.84 — Transform Allocation Efficiency (candidata)

Historial completo de 0.9.84: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.83 — GLB Geometry Packing & Streaming Regression (candidata)

Historial completo de 0.9.83: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.82 — Descriptor & Texture Ownership Consolidation (candidata)

Historial completo de 0.9.82: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.81 — Single-pass GLB Import

- 0.9.80 aprobada físicamente por operador. 0.9.81 elimina el segundo análisis JSON en ProjectResources; el importador admite la fuente y resuelve materiales mediante preparación interna, sin caché nueva.
- A/B Node con GPU simulada: 2→1 análisis por carga; P50 1,625→1,180 ms (36,7 KB), 9,030→4,433 ms (633 KB), 50,931→30,042 ms (3,15 MB, metadata sintética). JS productivo +963 B. El presupuesto agregado ahora incluye la fuente GLB mientras se preparan texturas vinculadas; posibles rechazos cerca del límite.
- 879 Node, 265 sintaxis, Assets Layout y Virtual Layout código 0; Chromium DOM parcial por límite de ejecución. GPU física pendiente. Ver docs/EDITOR_0981.md y docs/CONTINUITY_0981.md. AGENTS.md intacto.
- Siguiente: completar regresión DOM, validar físicamente y medir relectura de descriptores, residencia CPU y duplicaciones restantes. Autorizaciones y tareas pospuestas vigentes.

---

# Xactora Engine 0.9.80 — Interactive Preview No-op Elimination

- 0.9.79 aprobada físicamente por el operador (`passed:true`, `validationError:null`). 0.9.80 evita capturas 3D de vistas idénticas ya mostradas o en ejecución; conserva reintentos tras fallo y los movimientos efectivos. La cola existente identifica prioridad 2 sin materializar array temporal.
- A/B Chromium: diez eventos de rueda en el límite y diez resets neutros, 20→0 capturas interactivas; 5 MiB acumulados de salida evitada en el ensayo. GPU simulada; no implica reducción de memoria residente o FPS. JS productivo 1194681→1194900 B (+219 B); sin nuevos módulos de producción, `src/` y `tools/` intactos.
- 877 Node, 265 JS sintaxis, Chromium DOM completo, Assets Layout y Virtual Layout aprobados. AGENTS.md intacto. Ver EDITOR_0980.md y CONTINUITY_0980.md.
- Siguiente: validar GPU física 0.9.80, medir recarga de descriptores/GLB, fuentes CPU y cargas/liberaciones sostenidas; consolidar duplicaciones con evidencia. No iniciar cambios sujetos a autorización sin cumplir AGENTS.md.

---

# Xactora Engine 0.9.79 — Preview Readback & Code Consolidation

- 0.9.78 aprobada físicamente por el operador (`passed:true`, `validationError:null`). 0.9.79 reutiliza `assetBytes`, consolida el reset de seguimiento de previews de Assets y evita su duplicación al remontar filas virtuales; copia nativa de píxeles RGBA/BGRA y conservación de alpha opaco, padding y ownership.
- A/B 256×256: P50 conversión RGBA 0,312→0,174 ms, BGRA 0,300→0,146 ms; readback GPU y número de capturas no cambian. Observador desconectado 2→1 veces por render probado. JavaScript de src/editor sin auditorías/tools 1.194.731→1.194.681 B, sin archivos productivos nuevos, `src/` y `tools/` idénticos. Ver EDITOR_0979.md.
- 877 Node, 265 JS sintaxis y benchmark MJS comprobado por separado; Chromium DOM, Assets Layout y Virtual Layout terminados con código 0 (GPU simulada). AGENTS.md intacto.
- Siguiente: GPU física 0.9.79, revisar capturas interactivas y relectura de descriptores, cuantificar fuentes CPU y cargas/liberaciones sostenidas, consolidar duplicaciones comprobadas. No eliminar funcionalidades, pruebas ni documentación para reducir tamaño artificialmente; autorizaciones específicas y tareas pospuestas siguen vigentes.

---

# Xactora Engine 0.9.78 — Persistent Viewport Camera

- 0.9.77 aprobada físicamente por el operador. 0.9.78 persiste `editorViewport` por escena, sin guardar navegación en historial ni modificar cámaras runtime. Guardado automático de vista mediante FIFO y escritura atómica, sin serializar World ni resolver assets para cambios exclusivos de vista.
- Comparación de estrategias en 10000 actantes: cuerpo de solicitud 3009121→174 B, P50 local 125,905→47,330 ms; no A/B de versiones ni mejora global de FPS. Dos ensayos de historial de 144 operaciones, contadores constantes; heap inconcluyente.
- 876 Node, 265 sintaxis, Chromium DOM completo con estrés y layouts aprobados; GPU simulada. Consultar `docs/EDITOR_0978.md` y `docs/CONTINUITY_0978.md` para detalle, fallo inicial y limitaciones.
- Siguiente: GPU física 0.9.78, residencia de fuentes CPU recuperables y mediciones de carga/liberación en escenas grandes; backlog general abierto, autorizaciones AGENTS.md vigentes.

---

# Xactora Engine 0.9.77 — Resource Residency Efficiency

- 0.9.76 validada físicamente por el operador; 0.9.77 optimiza ProjectResources sin alterar el contrato de residencia, eliminando recorrido con registro vacío y copia/ordenación de entradas retenidas. A/B de 10000 entradas conservadas P50 1,511→0,272 ms (operación aislada).
- Ensayo Chromium de 48 ediciones/Undo/Redo: contadores constantes y cinco muestras heap tras GC; incremento final 501312 B, sin diagnóstico concluyente de fugas. 874 Node, 264 sintaxis, DOM completo con estrés y layouts aprobados (GPU simulada). Ver EDITOR_0977.md y CONTINUITY_0977.md para resultados y límites.
- Siguiente: GPU física de 0.9.77, medición sostenida en escenas grandes y residencia de fuentes CPU; restantes fases abiertas. AGENTS.md intacto y autorizaciones específicas vigentes.

---

# Xactora Engine 0.9.76 — Direct Scene Serialization

- 0.9.75 aprobada físicamente. 0.9.76 elimina la representación v1 intermedia al serializar escenas v2 mediante el mismo codec; formato y contrato conservados. A/B y límites de medición en EDITOR_0976.md y CONTINUITY_0976.md.
- Siguiente: validar físicamente 0.9.76, medir heap estabilizado con ediciones/Undo/Redo repetidos, residencia CPU recuperable y coste integral de invalidación de mapas. Backlog general abierto; no iniciar tareas pospuestas o sujetas a autorización sin cumplir AGENTS.md.

---

# Xactora Engine 0.9.75 — Material Commit & Preview Efficiency

- Dos auditorías físicas 0.9.74 aprobadas. 0.9.75 elimina commits de material sin cambio y restaura prioridad visible de miniaturas invalidadas. Las dependencias de cambios reales se conservan. Ver EDITOR_0975.md y CONTINUITY_0975.md.
- Siguiente: validar físicamente 0.9.75, medir heap estabilizado en sesiones de edición/Undo/Redo; evaluar invalidación de mapas y residencia CPU recuperable. El backlog general sigue abierto y las autorizaciones específicas de AGENTS.md vigentes.

---

# Xactora Engine 0.9.74 — Unified Virtual Asset Pickers & Color Editing

- 0.9.73 validada físicamente. 0.9.74 integra selector cuadrado de colores de material y virtualización de modelos GLB/mallas en selector común; optimiza referencias de assets de capturas del historial. Ver EDITOR_0974.md y CONTINUITY_0974.md.
- Siguiente: validar 0.9.74 físicamente y el selector nativo en Windows; medir heap estabilizado en capturas y Undo/Redo, invalidación de mapas y costo integral de previews, residencia de fuentes recuperables. Backlog general abierto; las autorizaciones específicas de AGENTS.md y tareas pospuestas siguen vigentes.

---

# Xactora Engine 0.9.73 — Material Swatches & Snapshot Efficiency

- 0.9.72 validada físicamente. 0.9.73 incorpora muestras de mapas/colores del material pedidas por el operador y reduce asignaciones temporales en capturas JSON sin cambiar historial o persistencia. Pruebas Node/DOM/layout aprobadas; GPU física pendiente. Ver EDITOR_0973.md y CONTINUITY_0973.md.
- Siguiente: validar 0.9.73, medir capturas y heap sostenido, invalidación de cambios de mapas y latencia integral de previews; después residencia de fuentes y consolidación de UI. Backlog general abierto; no iniciar tareas pospuestas ni cambios sujetos a autorización sin cumplir AGENTS.md.

---

# Xactora Engine 0.9.72 — Selective Preview Invalidation

- 0.9.71 aprobada por el operador y suite DOM completa reejecutada con código 0. 0.9.72 reduce invalidación de preview de material mediante dependencias existentes, sin registro paralelo. 41→5 candidatos afectados y 63→2 canvas descartados en fixtures; conserva fallback global y cambios de mapas. Consultar EDITOR_0972.md y CONTINUITY_0972.md para alcance, pruebas y límites.
- Siguiente: auditoría física 0.9.72, medición de capturas/serialización y heap estabilizado, residencia de fuentes y consolidación de UI. No implica cierre de todo el backlog; mantener gates y autorizaciones según AGENTS.md.

---

# Xactora Engine 0.9.71 — Editor Transaction & History Optimization

- 0.9.70: auditoría WebGPU física del operador aprobada. Se inicia consolidación transaccional: reutilizar JSON de comparación e historial en el transporte de autoguardado; mismo documento y contrato HTTP, sin cambiar arquitectura ni servidor. No elimina las capturas anterior/posterior ni la reconstrucción del Undo/Redo.
- A/B reproducible en Node, 20 muestras por tamaño; mediana de preparación para 10k actantes 34,405 → 16,869 ms. 869 tests Node y 260 sintaxis aprobados. Chromium DOM parcial por límite externo; GPU física de 0.9.71 pendiente. Ver `EDITOR_0971.md`.
- Siguiente puerta: completar regresión de navegador y auditoría nativa 0.9.71. Después medir capturas y heap, invalidación selectiva de miniaturas mediante relaciones existentes, residencia de fuentes, simplificación UI y restantes bloques del backlog. La autorización general del operador no elimina la autorización específica exigida por AGENTS.md para dependencias, cambios significativos, infraestructura y riesgos; no se ejecutaron tareas pospuestas en esta candidata.

---

# Xactora Engine 0.9.70 — Editor Optimization & Consolidation

Historial completo de 0.9.70: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.69 — Asset Inspectors & Unified Audit

- Inspector inspirado en documentación oficial PlayCanvas: preview automático, material por secciones, datos geométricos de sólo lectura, mouse/teclado sin sliders. Texturas raster: zoom y pan de canvas limitado, sin texturas GPU nuevas. KTX2 no tiene preview raster. Operaciones de archivo trasladadas a menú contextual de assets, sin duplicar menús ni perder reemplazo/renombrado.
- Ayuda → Auditar editor ejecuta memoria antes/después, audio nativo, input sintético y la suite nativa editor en la misma consola; no abre diálogo. Laboratorios City/Mountain/Character/Lighting siguen independientes por URL, no ejecutados automáticamente. Próximos gates del editor integrados al mismo comando.
- GPU física 0.9.68 aprobada en consola del operador (incluido Specular 6457 y Glossiness 41168 píxeles). 0.9.69 sin cambios en `src/`, sin nuevas dependencias. Ver docs/EDITOR_0969.md y CONTINUITY_0969.md.

---

# Xactora Engine 0.9.68 — Material & Memory Consolidation

Historial completo de 0.9.68: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.67 — Materiales autoritativos y workflows especulares

- `.mat` es SSOT de propiedades. `.xac` registra identidad/ruta; `scene.json` mantiene el manifest derivado de recursos usados, sin procedencia GLB voluminosa. Actualizar escena activa al editar, y escenas cerradas sólo al abrir; refrescar recursos residentes y previews afectados. Texturas/mallas incluyen ID, nombre de archivo y ruta en el manifest. No watcher continuo.
- Importación GLB conserva identidad authored cuando es válida y única para el registro, y fallback persistente; conserva GUID original del material. Reimportación explícita compatible restablece sus `.mat`, incluso con GLB idéntico; preservar referencias, validar antes de escribir, rollback ante fallos ordinarios. Layout, nombres, IDs y bytes de imágenes deben seguir siendo compatibles.
- Specular y Specular Glossiness integrados en importador, Inspector, materiales y PBR WGSL; dos mapas opcionales, canales alpha lineal y RGB sRGB, sin segundo renderer. Mantener metadata de extensiones no renderizadas. Materiales especulares avanzados excluidos del impostor convencional. GPU física pendiente; nuevo gate `preview3D.specularVisual`.
- Build del juego (unificación/minificación de scene.json), networking, servidores y streaming pospuestos. No nuevas dependencias ni migración automática. Ver docs/EDITOR_0967.md y CONTINUITY_0967.md.

---

# Xactora Engine 0.9.66 — Identidad y metadatos de materiales GLB

Historial completo de 0.9.66: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.65 — Estabilización de autoría

- Filtros flotantes, interruptores compartidos, expansión/contracción de ramas, revisión y limpieza focalizada sin cambios de runtime. 859 Node, 258 sintaxis, DOM/virtual/assets aprobados. Ver EDITOR_0965.md y CONTINUITY_0965.md. GPU física pendiente; no añadir dependencias de build sin autorización, ni reabrir funcionalidades pospuestas. 

---

# Xactora Engine 0.9.64 — Jerarquía y buscador

- Menú contextual sin Añadir componente ni Prefab; creación en cascada compartida con +; búsqueda configurable por cinco campos y Smart Search. Conservar autoguardado de proyecto y editor virtualizado. Ver docs/EDITOR_0964.md y CONTINUITY_0964.md.
- 857 Node, 258 sintaxis, DOM final/assets/virtual código 0. Núcleo y herramientas intactos. No se recibió auditoría física 0.9.63; 0.9.64 pendiente. No retomar bloques pospuestos ni herramienta de build hasta nueva autorización del operador.

---

# Xactora Engine 0.9.63 — Autoría de proyecto y jerarquía

- 0.9.62 aprobada nativamente por operador, incluido Scene Manager, NPC/tags y Pointer Lock sintético. 0.9.63: auto-guardar propiedades de proyecto por FIFO con disquete; sin botones Guardar/Convertir, sin migración automática. Menú contextual jerárquico con comandos reales, copia/pega mediante codec existente y corrección de doble clic de escena durante cancelación de preview. 856 Node, 258 sintaxis, DOM completo/assets/virtual código 0. Núcleo y herramientas idénticos, GPU física pendiente. Ver EDITOR_0963.md y CONTINUITY_0963.md.
- Mantener BUILD monofichero pendiente de autorización de herramienta de build, no retomar animaciones automáticas, Root Motion, IK, navegación/avoidance, prefabs vinculados/overrides ni scripts authored. Esperar prioridad del operador antes de ampliar el backlog.

---

# Xactora Engine 0.9.62 — Escenas de runtime, NPC, tags y proyecto XAC

Historial completo de 0.9.62: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.61 — Entrada táctil de gameplay

Historial completo de 0.9.61: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.60 — API pública y dos entradas de carga

Historial completo de 0.9.60: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.59 — Cámara y mundo abierto

- 0.9.58: auditoría nativa aprobada por operador, incluidos cameraFollow/cameraControllers, GUID y liberación. 799.858 triángulos, 23 draws, cero draws de sombra, GPU instrumentada 1,048576 ms a 1061×470 (muestra aislada). No cambio de renderer.
- F: colisión Third Person/Orbit opt-in con colliders actuales, filtro dinámico por AABB y SphereCast más cercano; respeta residencia PhysicsStreaming y floating origin, retracción inmediata y recuperación suave. No se carga desde cámara ni se promete depenetración o CCD completo. 842 Node, 254 sintaxis, 42 focalizadas; P50 consulta CPU fixture 502 dinámicos .364388→.175053 ms (-51,96%), candidatos 502→2. Gate cameraCollision pendiente física; ver EDITOR_0959.md/CONTINUITY_0959.md.
- README: producto, alcance y featuring; historial en CHANGELOG (incluidos bloques complementarios históricos trasladados). Mantener controladores independientes, prefabs vinculados/overrides pospuestos y JS externo no autorizado. Siguiente F/I: touch, locomoción/animación e integración jugable; mantener gates A/J, exportación y certificación móvil pendientes. START 8918; ZIP sin validation/.

---

# Xactora Engine 0.9.58 — Controladores independientes

Historial completo de 0.9.58: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.57 — Cámara de seguimiento

Historial completo de 0.9.57: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.56 — Movimiento relativo a cámara

Historial completo de 0.9.56: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.55 — Control jugable de personajes

Historial completo de 0.9.55: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.54 — Presupuesto acumulado PCM de audio

Historial completo de 0.9.54: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.53 — Edición explícita de plantillas de prefab

Historial completo de 0.9.53: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.52 — Plantillas de prefabs independientes

Historial completo de 0.9.52: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.51 — Diagnóstico preciso de GPU y LOD

Historial completo de 0.9.51: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.50 — Viewport completo, HUD compacto y LOD de GLB rígidos

Historial completo de 0.9.50: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.49 — Viewport maximizado, HUD y glow reforzado

Historial completo de 0.9.49: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.48 — Editor glow, cursor y selección AABB

Historial completo de 0.9.48: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.47 — Editor adaptable y transporte binario de previews

Historial completo de 0.9.47: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.26 — Previsualización de personajes y clips

Historial completo de 0.9.26: [CHANGELOG.md](../CHANGELOG.md).

# Xactora Engine 0.9.19 — Proyecto obligatorio y sesión local del navegador

- Eliminada la configuración global en disco: preferencias y sesión se guardan exclusivamente en LocalStorage, con claves `xeProjectName`, `xeProjectPath`, `xeProjectScene` y `xePreferences`. Los proyectos externos y `project.json` permanecen compatibles.
- Al entrar: restaurar proyecto/escena si ambos identificadores existen y el proyecto es válido; de lo contrario, mostrar modal obligatorio para crear o abrir un proyecto, con el editor bloqueado y el bucle del viewport detenido. Importar abre el selector nativo únicamente después de activar un proyecto.
- Puerto fijo de START: 8918; `npm start` conserva 8080, origen independiente. Si está ocupado, detener el servidor anterior; no hay cambio de puerto automático. Las referencias antiguas a configuración global en las secciones históricas no son instrucciones vigentes.
- Pruebas: 746/746 Node, 250 sintaxis; integración Chromium con HTTP/disco/GLB/PNG reales y almacenamiento de navegador/GPU simulados por restricciones del entorno. Núcleo 89 módulos idénticos. Sin dependencias nuevas. No incluir `validation/`. Ver `docs/EDITOR_0919.md` y `docs/CONTINUITY_0919.md`.

# Roadmap de cierre — Xactora Engine 0.9.13, runtime y herramientas de autoría

El número de versión no es un porcentaje de finalización. Estado: alfa avanzada del runtime, con subsistemas validados mediante fixtures en una RTX 5060 Laptop. No equivale a un motor de producción ni a certificación móvil. Este documento reorganiza el MASTER_PLAN original en entregables de cierre; no declara implementadas capacidades que solo estaban previstas. Las opciones experimentales caras no son requisito para publicar un núcleo útil.

Checkpoint 0.9.13: logo WebP único, cursor de autoría persistente y protegido, selector de mallas GLB, conteo por escena y diálogo de auditorías. 737 Node, 249 checks; GPU nativa pendiente. Próximo: GLB y texturas en editor, ownership, audio, Play/Stop y F. Ver EDITOR_0913.md.

Checkpoint 0.9.8: AGENTS.md universal, auditoría estática total JS y revisión manual focalizada, toolbar/viewport expandible, biblioteca de assets, jerarquía ordenable, escenas de sesión, preferencias agrupadas y accesibilidad de texto. Ver `docs/EDITOR_098.md`. H/F/G abiertos: no declarar editor profesional terminado ni GPU nativa validada. Siguiente: validar gizmos/UI nativos, assets externos/materiales/scripts, retomar personajes/gameplay y juego de integración; certificación prolongada/móvil imprescindible.

Checkpoint 0.9.9: proyectos locales persistentes, catálogo de idiomas, assets de disco y UI. G/H avanzan, importación real de recursos y materiales, scripts y Play/Stop siguen pendientes; F, I y A/J siguen abiertos. Ver `docs/EDITOR_099.md`.

Checkpoint 0.9.10: IDs persistentes, importación de archivo, GLB rígido y material básico; pruebas locales/DOM aprobadas, GPU nativa pendiente. Las propuestas aceptadas de editor aún incompletas se detallan en `docs/EDITOR_0910.md`. Prioridad: completar integración de assets, scripts/Play/Stop y retomar F; no saltar a 1.0.

Checkpoint 0.9.12: identidad Xactora/Actant, UX de editor y auditoría nativa ampliada, 733 pruebas; ejecución GPU nativa pendiente. Ver EDITOR_0912.md. Roadmap funcional sin cambios.

Checkpoint 0.9.11: mapas PBR externos persistentes, emisión HDR y alpha, ownership del TextureManager y edición sin recargar mapas. 731 pruebas; Chromium con decoder/HTTP reales y GPU simulada. Ver `EDITOR_0911.md`. No se declara cerrado G/H ni F. Siguiente: audio externo con contrato de escena y límites de AudioBuffer; luego GLB animado, preview/miniaturas y herramientas mínimas Play/Stop. Mantener gates GPU y móvil.

## Núcleo y calidad visual: seis bloques restantes

| Bloque | Entregables mínimos | Puerta de aceptación |
|---|---|---|
| A. Estabilización | Orden de visibilidad; equivalencia UV2; cachés y presupuestos; auditoría de duplicaciones, código y recursos. | Repetición HDR reproducible con modo ordenado; criterio numérico explícito para geometrías equivalentes, sin ocultar diferencias; medir modo rápido y estable a igualdad de cámara. |
| B. Iluminación estática/mixta | Shadowmask/solo casters dinámicos donde sea correcto; bake UV2 automático de charts válidos; generación y empaquetado offline; GI con LOD e impostores; integración de probes y materiales PBR sin doble contribución. | Interior de referencia con luz estática y personajes móviles; liberación/streaming de atlas; comparación visual y de draw calls, CPU, GPU, bytes. No exigir Path Tracing Baker. |
| C. Realismo por ms | Completar materiales PBR relevantes, AA de especular, tangentes correctas, sombras de contacto y LOD de sombras, AA temporal y escalado si superan baseline. SSR/SSGI, luces de área, reflejos planos y GI dinámica solo si el presupuesto los justifica. | Escena interior/exterior con cámara móvil; efectos OFF sin recursos/pases exclusivos; perfiles móvil y escritorio. |
| D. Ambiente y agua | Completar EnvironmentSystem: precipitación, humedad, nieve, charcos, nubes, día/noche; agua y efectos atmosféricos escalables. Compartir viento, partículas, iluminación y recursos ya existentes. | Transiciones, oclusión, consumo de pantalla y presupuestos; restauración; coste en móvil. |
| E. Streaming y memoria | Consolidar residencia GLB/procedural y prioridad multivista, caché persistente y carga por red; completar compresión multiplataforma, LOD/HLOD general y vegetación. Mejorar datos de escena/dirty sets solo tras medir. | Recorrer mundo grande con cámara y física independientes; verificar cancelación, retorno, memoria acotada y ausencia de stalls sostenidos. |
| F. Runtime de personajes y juego | Terminar contratos de animación (root motion, IK, eventos/capas, retargeting), física (contactos/CCD/solvers y controller), navegación/avoidance, audio con mixer y presupuesto, input touch/gamepad, cámaras y reloj común. | Juego de prueba con personaje, NPC, física, animación y audio funcionando independientemente del LOD visual; pruebas de ciclo de vida y pausa/reanudación. |

Los bloques pueden solaparse si las dependencias lo permiten. A completó la regresión nativa de 0.8.3 sin bloqueantes; E tiene admisión de entradas y asignaciones decodificadas validada en las tres escenas; F inicia consolidación de audio en 0.9.0, pendiente de validación Web Audio nativa; B, C y D quedan cerrados para el alcance conservador validado;  los gates restantes de A (sesión larga, móvil, UV2 experimental) se mantienen abiertos hasta publicación. C y E se iteran según perfil de rendimiento. No incorporar una segunda implementación de un sistema existente. Las auditorías por feature se registran en Run All, con fixture controlado, coste y restauración.

## Producto/editor y publicación: cuatro bloques adicionales

| Bloque | Entregables mínimos | Puerta de aceptación |
|---|---|---|
| G. API y escenas | API pública estable de entidades/componentes/scripts, prefabs y serialización versionada, referencias a assets, guardar/cargar. Exponer tick con el reloj existente, sin segundo reloj. | Escena creada por código y recargada sin pérdida; pruebas de ciclo de vida. |
| H. Editor | Árbol de entidades, inspector por componentes, gizmos y viewport, importación/materiales, herramientas bake, gestión de assets, undo/redo, guardar y exportar. Separado del runtime. | Crear una escena nueva sin editar a mano el código del motor; build de juego reproducible. |
| I. Integración de juego | UI 2D/3D, input, eventos, escenas/transiciones, persistencia y herramientas de debug; dos muestras jugables con assets distintos de las demos técnicas. | Juego pequeño completo y escena de mundo abierto, sin soluciones hardcodeadas en demos. |
| J. Release y móvil | Documentación/API, packaging, licencias, pruebas de compatibilidad, recuperación de device lost, sesiones largas, profiling térmico y de memoria. | Hardware WebGPU real: móvil modesto 30 FPS objetivo, moderno 60 FPS objetivo, PC 60+; resolución y calidad declaradas, percentiles, presupuesto y regresión visual. No garantías sin mediciones. |

## Fuera del mínimo 1.0 (opcional o posterior)

Path Tracing Baker (pospuesto explícitamente), hardware RT, virtual geometry/meshlets, DDGI avanzada, agua FFT de alta calidad, cloth/destrucción, motion matching/VAT, vehículos complejos, multijugador/WebXR. Evaluar con prototipos, no agregar por el solo hecho de que existan en otros motores. Algunos efectos avanzados del MASTER_PLAN se mantienen como aspiraciones, no como prerequisitos rígidos de la primera versión estable. El editor no debe inflar el bundle del juego.

## Estado de .90

- 0.3.89 nativa: City 70/1/7, Mountain rápido 69/2/7, Mountain ordenado 70/1/7, Lighting Lab 69/1/8 (aprobadas/fallidas/omitidas). Total 278/5/29. 2432 callbacks, 389 con movimiento, cero gaps >25 ms. En la prueba completa rápida/ordenada de la misma cámara, GPU P50 City 1.998848/2.686976 ms, Mountain 1.47456/1.572864 y 1.703936/1.769472 ms, Lab .98304/.98304. La hipótesis de orden de instancias se refuerza; no es una prueba universal de determinismo.
- UV2: cuatro repeticiones con 1554 canales distintos y máximo delta 15; referencia analítica independiente máximo 23 en ambas triangulaciones, error medio 1.7237555/1.724394, cobertura idéntica. No se relaja la auditoría estricta. Añadida comparación de un atlas constante para distinguir cobertura/binding de interpolación de texels variables; activación automática UV2 sigue opt-in.
- 0.3.90: decisiones de visibilidad por máscara de 32 bits y LOD por cuatro palabras de 32 bits por lane (hasta 32 decisiones). Se limita la suma de prefijos a los bins usados. Rangos mayores mantienen recomputación previa. Mismo algoritmo de compactación ordenada, mismos buffers, mismos pipelines y dispatches; el modo rápido no cambia. Coste local de registros/spills y tiempo GPU pendientes de medir. Auditoría amplía la prueba a 2049 instancias para cubrir fallback. 574 pruebas Node, 214 checks JS. Validación de compilación y rendimiento WGSL nativos pendiente. No claim de ahorro FPS hasta obtener mediciones.

## Estado de .91

- .90 nativa: 279 aprobadas, 4 fallas (solo `lightmapLODAudit`), 29 omitidas en cuatro sesiones. Clima repetido y restaurado exactamente en las cuatro; no prueba universal de determinismo. 1485 renders, 67 en movimiento, cero gaps >25 ms. Visibilidad ordenada de 2049 instancias correcta. P50 GPU rápida/ordenada: City 2.228224/2.490368 ms, Mountain 1.441792/1.507328 y 1.6384/1.703936 ms, Lab 1.245184/1.245184 ms.
- UV2 LOD: atlas constante exacto en las cuatro ejecuciones, atlas variable sigue con 1554 canales diferentes y máximo 15 códigos. No se modifica la exigencia anterior; opt-in continúa. No se demuestra una ventaja GPU consistente en la prueba pequeña.
- Bloque B, primer paso de UV2 automática: `generateLightmapUV2` y `bakeAutomaticUV2` offline, para geometría rígida interleaved del motor. Componentes coplanares conectados por aristas, proyección local, separación de costuras, densidad explícita, padding, empaquetado shelf compartido, presupuesto de geometría. Rechaza caras degeneradas, atlas insuficiente y triángulos sin texeles; solapamiento verificado por el rasterizador en centros de texel, no validación geométrica continua universal. No es xatlas ni un unwrap óptimo de superficies curvas; no modifica GLB originales ni activa importación automática, ni añade runtime.
- Nueva auditoría `Automatic UV2 GPU audit JSON`: cubo sin UV2, 6 charts, 24 vértices originales y generados, 384 texeles cubiertos, comparación HDR y restauración, contadores y coste offline. Validación GPU pendiente.
- Próximo: resolver criterio numérico UV2 LOD y validar generación con mallas adicionales; shadowmask estático/dinámico independiente, GI en impostores y bake integrado. Bloques C–J pendientes según tabla.

## Estado de .92

- A: visibilidad ordenada sigue disponible y exacta en el diagnóstico; rápida no determinista ante empates. UV2 LOD variable sigue opt-in con auditoría estricta abierta.
- B: generación automática UV2 validada en GPU .91. Bake por página y reutilización de malla/atlas implementados offline .92; GPU pendiente. Faltan integración con assets/escenas y colocaciones generales, shadowmask y sombras dinámicas independientes, GI con impostores y cobertura PBR. No hay que confundir el bake por página con un bake automático de toda la escena.
- C–J: sin cambios respecto al plan anterior.

## Estado .93

- .92: atlas compartido validado en City, Mountain y Lab; 214 auditorías correctas, 4 fallidas (2 tipos conocidos), 22 omitidas. 43,75% reducción lógica de bytes en la página compacta de .93 frente a la página explícita de .92, igualdad de texeles comprobada offline, GPU pendiente. Transformaciones afines positivas admitidas. Núcleo sin cambios.
- B siguiente: iluminación mixta correcta. Separar componente solar directo de GI indirecta, no oscurecer GI con la sombra de un actor. Mantener fallback completo si hay receptores sin cobertura baked, luces incompatibles, cambios de geometría o sombras de casters dinámicos no contemplados. Evaluar reutilizar una profundidad estática nativa con composición de profundidad dinámica para receptores no baked; comparar bytes, copias, draw/dispatch, GPU y CPU frente al camino actual. No duplicar sistemas de sombras ni habilitar por defecto un camino que no haya demostrado ahorro.

## Estado .94

- A: dos diagnósticos abiertos, sin relajar criterios. B: matrices afines y atlas compartido validados en .93, pero padding elevaba memoria +125%. Nueva página sin padding exterior, dilatación aislada, límite de sobrecoste lógico de textura cero por defecto, presupuesto explícito. 1024 B frente a 2304 B en fixture, misma cantidad de texeles. Comparación GPU de memoria, HDR y tiempos pendiente.
- B siguiente: separar iluminación directa de indirecta y sombras dinámicas conservando fallback correcto. Medir memoria total, CPU/GPU y calidad, no solo draw calls. No instalar atlas de forma automática hasta considerar compatibilidad de lotes, residencia, presupuesto global y coste real. C–J permanecen según tabla.

## Estado de .95

- A: las dos fallas conocidas permanecen abiertas; modo ordenado disponible, UV2 LOD automático opt-in.
- B: atlas compartido sin sobrecoste de textura validado (.94), subtotal de buffers/textura −4.92%. Primer paso de sombras mixtas: RGB indirecto + alfa de visibilidad solar estática en RGBA16F opcional (.95). No cambia sombreado actual; falta seleccionar casters dinámicos por luz, comprobar cobertura, combinar máscara estática y sombra dinámica sin atenuar GI, gestionar materiales/formatos comprimidos y fallback seguro. Evitar duplicar mapas depth o descomprimir RGB automáticamente. Después: GI con LOD e impostores, bake GLB integrado, cobertura PBR.
- C–J: sin cambios. Path Tracing Baker pospuesto.

### Avance 0.3.96
Shadow Mask direccional con casters dinámicos exclusivamente: implementada de forma opt-in bajo cobertura completa de receptores de sombra, pendiente de validación GPU. Si un receptor dinámico necesita sombras estáticas, se conserva el mapa completo. No se duplican mapas ni se amplían formatos comprimidos. Continúan pendientes la cobertura general de receptores dinámicos, GI con impostores, bake GLB automático y la equivalencia UV2 LOD.

### Avance 0.3.97
Sombras mixtas direccionales conservadoras validadas nativamente en .96; no oscurecen GI, pero el coste CPU de validación aumentó. .97 reduce copias de dependencias y mantiene comprobaciones exactas (benchmark local del modo mixto −33–34% con 128/1024 receptores). Pendiente medir en GPU real y escenas representativas. No cambia el límite de memoria ni se habilita por defecto. Receptores dinámicos iluminados, batches mixtos, GI con impostores y bake GLB integrado siguen pendientes. C–J sin cambios; dos diagnósticos A permanecen abiertos.

### Avance 0.3.98
.97 validada nativamente: 223/4/22, sombras mixtas correctas pero todavía con sobrecoste CPU en el fixture pequeño. .98 integra la extracción offline de transporte real desde GLB rígido opaco sin texturas, reutilizando parser, jerarquía, transformaciones, BVH y atlas existentes. Presupuestos explícitos de malla fuente y geometría de transporte. No cambia src. La auditoría CPU obtiene 64 texeles iluminados y 64 bloqueados, atlas 1024 B; validación GPU pendiente. Siguiente: agrupar/paginar receptores por compatibilidad de materiales y presupuestos, preparación de material y bake integrado al flujo de escenas. Sombras mixtas para receptores dinámicos iluminados, GI/impostores y diagnósticos A siguen abiertos. C–J sin cambios.


### Avance 0.3.99
.98 validada nativamente: 227/3/22; transporte GLB pasa las tres escenas. Paginación offline por compatibilidad de malla/material, presupuestos explícitos, cero huecos de textura y una sola preparación de BVH/radiosidad. Admisión conservadora frente a deduplicación nativa RGBA16F: si el agrupamiento puede gastar más que texturas independientes deduplicadas, se rechaza. No modifica src ni aplica materiales automáticamente. Nueva auditoría de cinco receptores, dos materiales, tres páginas en validación GPU. Pendientes: materiales con texturas, flujo integrado de aplicación/propiedad de recursos del bake GLB, GI con LOD/impostores, receptores dinámicos iluminados, diagnósticos A. C–J sin cambios; Path Tracing pospuesto.

## Checkpoint 0.4.0 — bloque A

- Hecho localmente: contrato de pérdida GPU, cierre idempotente y clasificación explícita del diagnóstico UV2; 604 pruebas Node y 215 checks. No se declara cerrado A. No se reduce el alcance B–J.
- Pendiente inmediato: Run All .4.0 City, Mountain, Lighting Lab; auditoría GPU de ciclo de vida en dispositivo aislado; descarga de JSON completo. Lighting Lab .99 no fue recibido. Weather fast sigue bloqueante si reproduce diferencias; ordered opt-in como hasta ahora. UV2 permanece experimental y no se baja el gate de 2 códigos half.
- Siguientes ciclos: diagnóstico aislado de UV interpolada y filtrado; repetición prolongada de weather rápido/ordenado; cachés, presupuestos y liberación bajo streaming y errores; prueba de juego mínimo y sesiones largas; dispositivo móvil real, métricas y freeze de API. No iniciar B nuevo hasta resolver o aislar formalmente bloqueantes del alcance declarado. Path Tracing Baker sigue pospuesto.
- La cantidad de ciclos es orientativa, no una fecha de entrega ni porcentaje de producto. Sin GPU real no se certifica desktop; sin móvil no se certifica móvil. Ver `STABILITY_040.md`.

## Checkpoint 0.4.1 — bloque A

.4.0 nativa: 232/4/22 (1 bloqueante, 3 experimentales); ciclo de vida validado. Ordenado es ahora default del núcleo, rápido opt-out explícito; coste A/B previo en City +30.14% GPU P50, Mountain +6%, Lab −11.11%. Candidata, no certificada. UV2 automático sigue opt-in; el fallo experimental no se oculta. Cerrar A mediante confirmación ordenada y coste, recorrido largo/ownership/memoria, juego mínimo y freeze API, móvil compatible. 2–4 ciclos desktop orientativos, condicionados. No reducir B–J ni agregar Path Tracing. Ver STABILITY_041.md.

## Checkpoint 0.4.2 — bloque A

- Native 0.4.1: 233 passed, zero blocking failures, three known UV2 experimental failures, 22 skipped. Weather HDR restored exactly in all three scenes. Ordered visibility default unchanged. City A/B cost still significant.
- Existing visual streaming audit now verifies eight disjoint round trips, all outgoing mesh generations, matching return residency and final cleanup. Node mock verifies 425 meshes, peak 25 regions / 21000 B, final 0 B. 606 Node tests and 215 syntax checks. No runtime source changes. Native 0.4.2 and mobile pending; isolated audit is not a sustained session. START.bat port 8402. See docs/STABILITY_042.md and validation/release-0.4.2.json.
- Next: native stress, long live movement, API freeze and minimum game; mobile qualification separately. Path Tracing Baker deferred.

No se amplía el alcance 1.0 ni se declara estable hasta cumplir los gates.

## Checkpoint 0.4.3 — cierre A

- Native .42: 233 passed, zero blocking failures, 3 known UV2 experimental failures, 22 skipped; 425 mesh generations per scene checked with zero tracked residual bytes. Weather and isolated GPU lifecycle exact. No sustained movement yet.
- Actual Engine loop integration fixture for character, triggers, scripts, hierarchy, pause/restart and teardown. Node with mock GPU: 74 frames, 69 fixed steps, 607/607 tests and 215 syntax checks. Existing isolated-device audit now renders the fixture before testing loss/disposal; native .43 pending. No extra runtime passes or managers; src byte-identical.
- Existing camera sweep extends to 600 seconds with sampled tracked allocation endpoints and peak. Mountain long run and native smoke remain required for desktop closure; mobile separately. Public contract proposal in docs/STABILITY_043.md. START.bat 8403. Full metrics in validation/release-0.4.3.json. Path Tracing Baker deferred.

B–J sin reducción de alcance. Si pasa validación nativa integrada y sesión larga, cerrar desktop limitado y avanzar a B; móvil pendiente explícito.

## Checkpoint 0.4.4 — cierre A

- Native 0.4.3: 232 passed, one blocking City runtime smoke timeout, three known experimental UV2 failures, 22 skipped. Mountain and Lighting Lab game/lifecycle passed (74 frames, 69 fixed steps, 28 GPU resources released, 8076→0 tracked bytes). Weather exact in all three. City timeout cause not established. No completed ten-minute sweep in supplied logs.
- Existing smoke audit now rejects hidden tabs immediately, propagates engine errors, and reports progress on timeout (same 8-second watchdog). The isolated device loss audit is attempted even after a smoke failure; the failure remains blocking. The long sweep displays active seconds and cannot be silently cancelled by audit buttons. Runtime src byte-identical; no new shaders, managers or dependencies. 609/609 Node tests; 215 syntax checks. Native 0.4.4 pending.
- START.bat 8404. City isolated smoke and Mountain completed ten-minute session are the remaining desktop validation tasks. Keep tab visible; wait for completion then download full report. Mobile remains unqualified; B–J unchanged; Path Tracing Baker deferred. See docs/STABILITY_044.md and validation/release-0.4.4.json.


# 0.5.0 — Textured diffuse transport (bloque B)

- Baseline native 0.4.4: 233 passed, 0 blocking, 3 known experimental UV2 failures, 22 skipped. Game smoke, lifecycle and weather exact/valid in all three scenes. 624 callbacks, zero moving; no completed 10-minute run. Freeze limited runtime API provisionally and advance B; long live session, mobile certification and strict UV2 diagnostic remain open. No stable/production claim.
- `prepareTexturedStaticGLBTransport` (browser/offline) and `prepareStaticGLBTransport(input,{decodedImages})` (sync, externally decoded RGBA8 Map keyed by image index) share the existing parser, geometry, transforms and transport builder. Embedded PNG/JPEG base-color, opaque rigid geometry, UV0, repeat wrapping and linear sampling at mip0. Three interior barycentric samples per triangle, sRGB decoded before interpolation, baseColorFactor × (1−metallicFactor). Reuses existing per-face linear RGB transport for planar, UV2, multibounce and probes. It is a coarse approximation, not texel-level ray-hit material sampling; high-frequency/large triangles may lose detail. No automatic bake installation or Path Tracing.
- Shared GLB source validation and browser image decoder now also used by realtime import; no new frame work, managers, shader, buffer layout or render pass. Decodes each embedded source once per bake; decoded RGBA budget 16 MiB, source budget includes per-face colors, transport budget unchanged. Browser transient decode memory is not bounded by the RGBA budget. Unsupported samplers, UV sets, transforms, texture formats, metallic-roughness/normal/emissive/AO maps, alpha and animated content rejected; runtime import remains as before. No automatic fallback to constant colors.
- Existing static GLB transport audit extended with real PNG fixture, linear interpolation analytic reference, shared face colors and direct-atlas equality, colored bounce vs black wall. Existing native GPU atlas test retained. Node 612/612, 215 syntax checks; new browser decode/native GPU audit pending. Fixture: source 344→368 B (+6.98%) plus 8 B decoded RGBA; transport 288→288 B; 789 bounce rays, red/green nonzero, blue zero and direct exact. Core 83 JS, 667969→668501 B (+0.07964%), gzip per file 230809→231022 B (+0.09228%). No measured GPU speedup.
- START.bat port 8500. Test Lighting Lab static GLB transport and Run All; keep Mountain 600 s session as remaining release gate. Next B: finish material transport and integrated atlas/material ownership/rollback, GI with LOD/impostors and dynamic receivers; then C–J. Path Tracing Baker deferred.


# 0.5.1 — Exact PNG readback candidate (B)

- Native 0.5.0 Lighting Lab: 76 passed, 1 blocking textured GLB diffuse-bounce failure, 1 known experimental UV2 failure, 8 skipped. Weather exact, game smoke and lifecycle pass. 1369 live callbacks, 29 moving, one gap >25 ms; long 600 s and mobile gates remain open. GPU post P50/P95 0.589824/2.228224 ms (different sessions, no causal regression claim).
- Actual embedded PNG decoded independently with Pillow: RGBA [128,0,0,255,0,255,0,255]. Replaying unchanged JS bake with first texel [129,0,1,255] reproduces all three reported bounce sums exactly. This is consistent with pixel readback variation; the underlying browser cause is unconfirmed.
- Shared decodeGLBImage now accepts direct:true for offline PNG. Native ImageDecoder packed RGB frame copy with no colorSpaceConversion, BGRA/BGRX swizzle and X alpha fill; release frame and decoder on all exits. Canvas path remains for runtime import, JPEG, unsupported type/API/format. Decode/copy failures propagate; no silent acceptance of altered pixels. Existing decoded-byte cap applies before copying; transient decoder memory not bounded. Strict face-color audit runs before bounce and reports backend and actual/expected face colors. No tolerance change, no new frame work or GPU resources. Native exactness not yet confirmed.
- Node 613/613 and 215 syntax checks; new mock test covers direct BGRA, budget/cleanup, unsupported format/type and existing import path. Core 83 files, 668501→669704 B (+0.180%), gzip 231022→231431 B (+0.177%). Native WebGPU unavailable in this environment; no measured speedup claimed. START.bat port 8501. Run only static GLB transport audit first, then Run All if it passes. Next: complete material transport and integrated atlas ownership/rollback, dynamic receiver GI, LOD/impostors. Path Tracing Baker deferred.


# 0.5.2 — Imported indirect lightmap pages (B)

- Native 0.5.1 Lighting Lab: 77 passed, 0 blocking, 1 experimental UV2 failure, 8 skipped. Native ImageDecoder confirmed; face error 6.623e-9, 789 bounce rays, RGB [0.6768272612,3.4024910182,0], direct irradiance exact. Weather and GPU lifecycle pass. 210 callbacks, 18 moving, 0 gaps >25 ms; the 600 s and mobile gates remain open. GPU current post P50/P95 0.589824/2.162688 ms, CPU render P95 0.295 ms; no causal comparison across sessions.
- Offline `bakeStaticGLBLightmaps(input,settings)` reuses textured transport and memory-neutral receiver page planner. Returns `admitted`, `package`, receiver count, nominal RGBA16F atlas bytes. Package v1 includes SHA-256 of the GLB bytes, indirect-only Float32 RGB pages, node/primitive identities, exact source world matrices and texel-aligned rects. Explicit authored UV2 only. The tool rejects direct irradiance/shadow mask and unsupported transport content; no bake during gameplay. A dedup rejection returns `package:null` rather than silently expanding the atlas.
- `engine.loadGLB(input,{bakedLightmaps:package})` validates source and page layout, loads UV2 for affected meshes, maps by node/primitive, allocates via existing texture manager (auto HDR encoding), uses existing `createLightmapVariant` and `setLightmapChart`. One transaction before the root becomes active; invalid source, placement, texture/tracked budget or assignment error falls back to original materials, with warning and package resources released. Existing owner model retains atlas/materials across clones and releases them at final instance destruction. Existing placement guard rejects moved charts; `bakingLights:'off'` selects realtime. No direct light or shadow suppression, new shader or per-frame system. Source signature binds the GLB, not external lighting dependencies; user must bake for matching authored illumination and geometry. Package is an in-memory API, not a serialized sidecar format; generated UV2 installation, regional streaming integration, dynamic receiver GI and full invalidation of external scene changes are pending. UV2 meshes stay on existing non-partitioned path; late rollback retains decoded UV2, so may forgo streaming/autoLOD. Auto HDR format can differ from independent maps; 1024 B is a conservative RGBA16F upper bound, not a proof of physical VRAM or independent packed-format savings.
- Tests: 615/615, 216 syntax checks. Actual GLB + existing Renderer/TextureManager with mock WebGPU: two receivers/one atlas/one variant, original and clone lifetime, move/restore, invalid identity/duplicate receiver/matrix/nonfinite irradiance/budget and failure after first chart assignment. Original material preserved and tracked fixture resources released. Native `staticGLBTransportAudit` now also imports through public API and checks HDR toggles, move fallback, restoration, commands, release. Native execution pending; no new FPS measurement. Core 83→84 JS, 669704→674745 B (+0.7527%), gzip 231431→233489 B (+0.8892%), 3 core files changed/added. No new manager or shader.
- START.bat port 8502. Run static GLB transport audit first in Lighting Lab, then all if successful. Next: generated UV2 install, package serialization and streamed residency, external bake validity and dynamic receiver lighting. Keep UV2 LOD opt-in and strict diagnostic. Path Tracing Baker deferred.

## API (offline producer → runtime consumer)

```js
import { bakeStaticGLBLightmaps } from './tools/lightmap-baker.js';
const input = await (await fetch('./scene.glb')).arrayBuffer();
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.mesh.uv2 != null,
    tileWidth: 32, samples: 64,
    sun: { direction: [0,-1,0], color: [1,1,1], intensity: 2 }
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Check model.warnings for fallback. The package is optional.
// No direct-light replacement is inferred from indirect irradiance.
```


# 0.5.3 — Generated UV2 in imported indirect lightmaps (B)

- Native 0.5.2 Lighting Lab: 77 passed, 0 blocking, 1 known experimental UV2 LOD failure, 8 skipped. Two imported receivers share one RGB9E5 atlas (512 B), exact HDR restoration and moved fallback, zero added draws/dispatches, owner release. Textured bounce remains exact at 789 rays. GPU post P50/P95 0.524288/1.507328 ms; CPU render P95 0.365 ms. 96 callbacks, no moving frames, no gaps >25 ms. No causal timing comparison; mobile and 600 s gates open.
- `bakeStaticGLBLightmaps` now accepts eligible rigid primitives without TEXCOORD_1. The existing page planner generates UV2 once per unique geometry; the producer preserves the exact chart UVs and remapped corner indices used by that bake. Optional `layouts` in the in-memory version 1 package; authored-only packages remain compatible. No runtime unwrap or duplicate generator. GLB source hash remains mandatory.
- Import validates layout identity, typed arrays, range, geometry budget (8 MiB generated geometry), device buffer limits and receiver membership before GPU upload. Each generated vertex is reconstructed exclusively from the original corner mapping, preserving position, normal, UV0, triangle order and winding. Staged replacements commit only after every layout succeeds; invalid layout uses original geometry and realtime lighting. Shared mesh, material and texture ownership unchanged. Late atlas/material failure preserves realtime materials but can retain generated geometry; the non-partitioned UV2 path and default UV2 autoLOD restriction still apply. Budget measures logical payload, not transient JS/driver memory. Source hash does not bind external illumination. Packages are trusted authored data, not proof of chart validity for arbitrary edits.
- Tests: real GLB without receiver UV2, exact uploaded corner attributes and indices, one layout for two receivers, clone lifetime, five invalid layout cases and folded seam (4→6 vertices, same two triangles). Plane fixture geometry 140→172 B (+22.86% vs no UV2), 44 B layout payload, 1024 B nominal atlas budget unchanged vs authored fixture. Folded seam geometry 140→252 B (+80%, includes UV2). Node 617/617, 216 syntax checks. Core 84 JS, 674745→677936 B (+0.473%), sum individual gzip 233489→234337 B (+0.363%). Two core files modified, no new shaders, managers or frame algorithms. Existing native static GLB audit now covers authored and generated input, HDR toggles, move fallback, restoration, commands and release. Native 0.5.3 pending.
- START.bat port 8503. Run static GLB transport audit in Lighting Lab first. Next: persist packages (bounded format), regional residency, external lighting invalidation, dynamic receiver GI and lightmapped LOD/impostors. Path Tracing Baker deferred.

## API

```js
const result = await bakeStaticGLBLightmaps(input, {
    selectReceiver: s => s.material === 0, // example selection, not a core rule
    tileWidth: 32, padding: 3, texelsPerUnit: 2, samples: 64
});
const model = await engine.loadGLB(input, { bakedLightmaps: result.package });
// Unsupported/insufficient chart layouts fail closed offline; inspect admitted/warnings.
```


---
# 0.5.4 — Persistent binary GLB lightmap packages (B)

- Native 0.5.3 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Authored and generated UV2 both imported two receivers sharing one 512 B RGB9E5 atlas, exact HDR restoration, zero added draw/dispatch calls, moved fallback and owner release. Generated layout 44 B. Textured bounce exact (789 rays). GPU post P50/P95 0.524288/0.589824 ms; CPU render P95 0.370 ms. 175 callbacks, no moving frames, no gaps >25 ms. Timings are not controlled version comparisons. Long run and mobile certification remain open.
- WGLM binary sidecar stores exact Float32 RGB and UV2, Uint16/32 corner indices and a compact JSON manifest. Little-endian magic WLM1, manifest length, aligned payload, SHA-256 trailer. Entire file <=48 MiB, manifest <=16 MiB, existing 32 MiB logical atlas/8 MiB generated geometry limits. Read actual network bytes with a cap, validate checksum before JSON parsing and array views; then use the original GLB source hash, semantic validation, topology, budget, texture ownership and rollback path. Checksum detects corruption, not authenticity or external lighting changes. Little-endian hosts only. Input snapshot and network concatenation can temporarily duplicate CPU payload; limits are logical, not peak heap. No compression of HDR on disk beyond avoiding JSON number strings; GPU format selection remains existing RGB9E5/other supported path.
- Public `bakedLightmaps` option accepts the old in-memory object, ArrayBuffer/typed view, Blob/File or URL. HTTP/decode/integrity/semantic failures keep realtime and emit warning. No automatic URL discovery or per-frame work. Explicit sidecar path avoids a second fetch for models without a bake. No new manager, shader or GPU pass.
- Node 619/619, 217 syntax checks. Real disk roundtrip of authored and generated fixture, exact decoded values, deterministic encoding, mock GPU upload/lifetime, corruption/truncation/invalid manifest/oversized stream/stale GLB fallback. Generated fixture 2036 B vs 6552 B compact JSON with numeric arrays (-68.93%); authored 1928 vs 7697 (-74.95%). Both comparisons include metadata, not compressed JSON. No rebake required on load. Native audit now exercises binary Blob for authored and persisted URL for generated, retaining all prior HDR assertions. Native 0.5.4 pending.
- Core 85 JS, 677936→683795 B (+0.864%), sum individual gzip 234337→236596 B (+0.964%). One new codec module and one importer integration. START.bat port 8504.

## API

```js
import {bakeStaticGLBLightmaps} from './tools/lightmap-baker.js';
import {encodeGLBLightmapPackage} from './src/assets/glb-lightmap-package.js';
const result = await bakeStaticGLBLightmaps(glbBytes, settings);
if (!result.admitted) throw Error(result.reason);
const binary = await encodeGLBLightmapPackage(result.package);
// Store binary as model.wglm using fs.writeFile or a browser File/Blob.
// In a future session, load without running the baker:
const model = await engine.loadGLB('model.glb', {bakedLightmaps: 'model.wglm'});
```

The fixture `examples/assets/bake-transport-generated.wglm` is already baked; it is generated from the corresponding GLB with the exact settings in `tests/lightmaps.test.js`. The test reads it and verifies byte equality. Next: regional atlas residency for imported packages, external light invalidation, dynamic receiver GI, lightmapped LOD/impostors. Path Tracing Baker deferred.

# 0.5.5 — Regional residency for persistent GLB lightmaps (B)

- Native 0.5.4 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Binary Blob (1928 B) and persisted URL (2036 B) each import two receivers sharing a 512 B RGB9E5 atlas, exact HDR restore/moved fallback, zero extra draw/dispatch commands, owner release. Textured bounce still exact, 789 rays. Post GPU P50/P95 0.524288/0.917504 ms; live render CPU P95 0.300 ms (121 samples; performance audit line missing). P95 GPU +55.56% from 0.5.3, not a controlled comparison. 121 callbacks, no moving frames, no gaps >25 ms. Mobile and prolonged movement not certified.
- Opt-in `streamingOptions:{lightmaps:true}` with `bakedLightmaps` uses the existing StaticAssetStreaming selector and VisualStreaming regional atlas material/texture ownership. Each compatible rigid UV2 primitive remains whole, no HLOD/LOD/impostor rewriting. Shared geometry is one page per mesh; per-atlas receiver groups share variants and release their GPU atlas owner when the last attached receiver leaves, even if another atlas keeps the same geometry resident. Camera reach, existing budgets, and one shared geometry upload turn are unchanged. Authored absolute matrix is preserved across eviction, cloning and floating origin; moved charts fall back instead of reauthoring at the new transform. The base material is preserved on budget denial or allocation failure (unexpected allocation failures are reported).
- The source WGLM is read and validated in full; no HTTP range requests or network streaming. Atlas RGB is snapshotted, charged conservatively per mesh against existing CPU streaming source budget, and cleared on last asset release. Geometry upload bounded to min(8 MiB, tracked target/32); no splitting of oversized primitives. If regional preparation fails, the existing resident import is attempted within its budgets; if that fails, realtime. Regional texture denial remains until eviction/reentry; no new per-frame retry. Existing authored/generated UV2 validation remains, including conservative layout admission and full logical package limits. No automatic external light invalidation, no dynamic receiver GI, no UV2 HLOD. `streaming:false` overrides the new option. No changes to default import behavior.
- Node 622/622; syntax 217. Mock GPU tests: 0→512→0→512→0 B atlas; two distinct atlas pages over one mesh 1024→512 B while geometry stays resident; clones, transform fallback across unload/reload, origin rebasing, budget/exception fallback and CPU source release. Native audit extended with persisted URL, isolated streaming manager over actual GPU world, real HDR and eviction checks; native 0.5.5 pending. No new manager class, shader, or pass. Core 85 JS, 683795→688821 B (+0.735%), gzip 236596→238035 B (+0.608%). START.bat port 8505.


# 0.5.6 — External lighting guard for imported indirect lightmaps (B)

- Native 0.5.5 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Regional atlas 0→512→0→512→0 B; source 1708 B, geometry 172 B; exact HDR restoration and moved fallback, released. Textured bounce exact (789 rays). GPU post P50/P95 0.589824/1.966080 ms; CPU render P95 0.315 ms; 268 callbacks, no moving frames or gaps >25 ms. Compared with 0.5.4, P50 +12.50%, P95 +114.29%, CPU P95 +5.00%; independent sessions, not a controlled regression. Native 0.5.6 pending. CPU render metrics extracted from truncated console JSON, not fabricated.
- Imported indirect packages capture live import-time lighting after identity/semantic validation, not at region attachment. Reuse existing light signature fields with absolute placement. Include enabled directional/ambient lights, static/mixed point/spot lights, enabled environment source/probe identity and intensity, weather sun/ambient/environment scales, shadow strength. Dynamic point/spot lights stay realtime and are excluded. Weak identity keys avoid retaining old HDR assets. Snapshot shared by variants, regional pages and clones. WGLM v1 and authored standalone maps unchanged.
- Only active imported atlas batches capture a common live context once per updateInstances call; compare per guarded batch. Validity transitions update the existing rect buffer (zero rect = existing realtime fallback) without matrix upload, geometry recreation or shadow invalidation. No upload when validity stays unchanged; restore charts when lighting returns and placement is valid. Texture stays resident until ordinary eviction. No new GPU passes, managers, shaders or core files. CPU cost scales with relevant lights and guarded batches, native overhead unmeasured.
- Limitation: initial WGLM must be authored for current lighting. v1 does not contain portable offline scene-light signature; guard detects changes after import, including eviction, not initial compatibility or external occluder/material changes, arbitrary mutable environment internals, or per-light coverage. Whole imported indirect atlas conservatively falls back on tracked changes; no rebake or direct-light suppression. Existing direct bake snapshot unchanged. UV2 LOD remains opt-in experimental.
- Node 624/624; syntax 217. Mock GPU tests: 32 B atlas update for 2 receivers, 0 matrix bytes, 0 idle atlas bytes, unchanged caster revision; light/ambient/weather changes, dynamic local exclusion, eviction, clone and rebase. Native static GLB transport audit compares invalidated HDR to bakingLights=off, restoration to original, resident and regional. Core 85 JS, 688821→691185 B (+0.343%), per-file gzip9 238035→238634 B (+0.252%). START.bat port 8506.
- Next: native validation, existing probes for dynamic GI, safe lightmapped LOD/impostors. Portable initial lighting compatibility remains an authoring requirement. Mobile/prolonged movement certification still open; Path Tracing Baker deferred.

# 0.5.7 — Shared offline GI for dynamic receivers (B)

- Native 0.5.6 Lighting Lab: 77 passed, 0 blocking, 1 known UV2 LOD experimental failure, 8 skipped. Imported lightmap context changes/restoration exact, 32 B chart uploads and 0 B matrix or idle chart uploads; regional context restored exactly. GPU post P50/P95 0.524288/1.703936 ms; CPU render P95 0.335 ms. Compared to 0.5.5, -11.11%/-13.33%/+6.35% respectively (independent sessions, not controlled). Native 0.5.7 pending.
- `bakeLocalProbes` reuses the existing static transport BVH, face radiosity and environment SH/reflection baker. Up to four authored volumes, one transport preparation per group; bounded 1–4 bounces. Optional sky bounce uses face-averaged sky contribution; first-hit solar visibility remains point-sampled. SH-only by default, no new GPU resources or runtime paths. Legacy single-probe API retains reflection default. `prepareTexturedStaticGLBTransport` geometry can be used directly.
- Two probes: 1536 shared radiosity rays vs 3072 independent (-50%); 288 B SH payload. Tests compare exact independent coefficients/cubemaps, black absorption, sky bounce, budget limits and colored GLB regional contrast. 626/626 tests, 217 syntax checks. Core src byte-for-byte unchanged (85 JS, 691185 B, 238634 B gzip by previous audit method). Native diffuse probe audit extended with skinned receiver, animation seek, region exit, exact restore, resource release and no additional steady draw/dispatch/cube bytes assertions.
- Scope: probes are authored regional environment descriptors, not per-object lightmaps. Install before importing WGLM so lightmap guard captures the correct probe configuration. Probe persistence, automatic validity/lifetime under changed lighting, and large-world probe selection remain pending; no automatic WGLM initial lighting provenance, full UV2 LOD/impostor support, mobile or sustained certification. Path Tracing Baker deferred.


# 0.5.8 — Baked SH probe validity (B)

- Native 0.5.7 Lighting Lab, two complete runs: 77 passes, 0 blocking, 1 unchanged experimental UV2 LOD failure, 8 skipped each. Baked actor probe HDR, rigid equivalence, animation pose Y=.125, exit and restoration exact, no additional draw/dispatch/cube bytes, resources released. 2 probes, 288 B SH, 1536 radiosity rays. GPU post P50/P95 .524288/2.031616 and .524288/.917504 ms; CPU render P95 .330/.305 ms. Independent runs, not a controlled speedup. Lifetime 340 callbacks, no moving frames, no gaps >25 ms; no sustained/mobile test.
- `engine.setEnvironmentProbes(probes, {baked:true})` opts into existing live lighting context guard for SH-only authored probes. Install with environment enabled, under the intended lighting, before importing WGLM. Directional/ambient, static/mixed local lights, sky source identity, environment intensity, weather scales and shadow strength are checked; dynamic local lights remain realtime. Existing ordinary SH/reflection probes are unchanged. Baked reflections are deliberately rejected for this guard until their residency policy is established.
- Reuse captureBakeLighting/matchesBakeLighting and existing uniform; the probe-set identity is the last element and excluded only for the probes' own guard. Renderer passes the current context from environment.prepare through updateCamera to updateInstances, avoiding a duplicate light scan when both guarded atlas batches and probes are active. No additional scan for ordinary scenes without guards. `bakingLights:'off'` disables guarded SH without affecting ordinary environmental probes. On invalidity or restore, upload existing 784 B local-probe block once; stable frames keep existing 160 B global uniform upload only. No extra resources, shaders, passes or managers. The comparison still has CPU cost proportional to relevant lights; native cost not isolated.
- 627/627 Node tests, 217 JS syntax checks. Mock GPU test covers changed directional light, dynamic local exclusion, weather, off/on, enable/disable, rejected reflection payload, restoration, no idle block uploads, unchanged cubemap revision/bytes and resource disposal. Native probe audit now compares invalidated HDR to off with the same changed light and checks exact restore after removal. Native 0.5.8 pending.
- Core 85 JS, 691185→692577 B (+0.201%), per-file gzip9 238634→239058 B (+0.178%). Changed: src/engine.js, src/renderer/mobility.js, src/renderer/environment.js, src/renderer/renderer.js. START.bat port 8508. No new dependencies.
- Scope: this is an installation-time signature, not portable bake provenance. Probes still require explicit placement/installation, max four authored volumes; persistence can be done by the author storing descriptors and reconstructing Float32Array, but automatic package loading is pending. External geometry/material edits and arbitrary HDR in-place mutations are not tracked by this guard. WGLM initial lighting validation, safe lightmapped LOD/impostors, large-world probes, mobile and sustained certification remain open. Path Tracing Baker deferred.


# 0.5.9 — Conservative lightmapped LOD admission (B)

- Native 0.5.8 Lighting Lab: 77 passed, zero blocking, one unchanged experimental UV2 LOD failure, eight skipped. Baked SH actor dependency fallback and restore exactly zero differing channels, rigid equivalence and outside-volume behavior exact, zero additional draw/dispatch/cubemap bytes, resources released. 216 live callbacks, no moving frames or >25 ms gaps; no sustained/mobile certification. Post current GPU P50/P95 0.524288/1.441792 ms, CPU render P95 0.330 ms. Independent sessions, not a causal speedup/regression.
- Nonstreamed indirect WGLM import now admits automatic affine UV2 LOD only for a globally constant RGB page, untextured dielectric material, and geometry accepted by the existing exact rectangular UV2 simplifier. No new simplifier. Optional allocation starts after atlas admission, uses the existing LOD worker and resource reservation, and stores the approved material/atlas pairs on the shared LOD spec. Batches with variable irradiance retain LOD0 while baking is active even if they share a mesh with an approved receiver. Texture changes also reject the restricted LOD. `autoLOD:false` or `lodOptions.allowUV2:false` disables this path; `allowUV2:true` remains the existing explicit experimental opt-in for arbitrary UV2. Generic createMesh defaults unchanged. Streaming regional whole primitives unchanged.
- Lightmapped materials are mesh-LOD-only in the existing mobility policy; GLB impostor requests inspect the final material instead of the pre-bake base. No wasted jobs solely for already baked receivers; ordinary materials can still request impostors. No HDR impostor implementation, no new shaders, managers, passes or dependencies. Existing LOD visibility buffers and draw/dispatch overhead still apply when LOD is active.
- 628/628 Node tests, 217 syntax checks. New actual GLB and WGLM fixture (`bake-lod-affine`) contains two instances of the same 2048-triangle affine mesh, one uniform and one variable authored HDR page. Mock GPU test confirms one shared 2-triangle optional mesh (172 B), one eligible batch, variable batch full mesh, texture change/restore, no impostor jobs, opt-out, rejected placement, shared clone lifetime and exact resource cleanup. Expected mixed geometry submission 4096→2050 (-49.95%), single eligible receiver 2048→2 (-99.90%); these are topology counts, not measured FPS or actual native submission yet. Native audit extends `Static GLB transport GPU audit JSON` with `safeLOD` and strict full-image equality, actual GPU triangle counts, return to full resolution, no impostor jobs, resource release and draw/dispatch counts. Existing variable-atlas diagnostic retains max delta <=2 requirement; failure still explicitly reported.
- Core 85 JS, 692577→693944 B (+0.197%); sum per-file gzip9 239058→239557 B (+0.209%). Four core files changed. START.bat port 8509. Native 0.5.9 pending.
- Scope: this is limited LOD admission, not general UV2 LOD or lightmapped impostors. Keep the experimental variable-irradiance branch disabled by default. To avoid extending B indefinitely, validate this conservative path, then advance to C with unsupported features explicitly deferred (portable lighting provenance, automatic SH persistence/large-world probe selection, variable UV2 and HDR impostors, regional baked LOD). Mobile and long-session gates remain open. Path Tracing Baker deferred.



# 0.6.0 — PBR specular anti-aliasing (C)

- Native 0.5.9 Lighting Lab: 77 passed, zero blocking, one unchanged experimental UV2 LOD failure, eight skipped. Native safeLOD: 4096→2050 triangles (-49.95%), 172 B optional geometry, identical full HDR and restore, no incompatible impostors, released; +1 draw and +1 dispatch from mixed LOD batches. GPU P50/P95 .524288/.851968 ms; CPU render P95 .315 ms. Independent sessions, not a controlled improvement. Lifecycle 8076→0 tracked bytes, 28→0 resources; weather exact. No mobile or sustained certification.
- Block B closed for the conservative validated scope, not the entire original lighting roadmap. Deferred: variable-irradiance UV2 LOD, HDR impostors, regional baked LOD, portable lighting provenance, automatic SH persistence and large-world probe selection, external geometry/material invalidation. Strict variable-UV2 diagnostic remains unchanged and explicitly experimental. Path Tracing Baker deferred.
- Specular AA uses the existing PBR material uniform word: -1 Lambert, 0 ordinary PBR, .25 PBR with filtering, 1 unlit. No material buffer enlargement. Default enabled when a normal map is supplied at material creation; explicit `specularAA:true` enables geometric normal filtering, false disables it. `loadGLB` forwards optional override, undefined uses per-material default. Texture changes do not change the creation-time choice. Lightmapped variants inherit the choice, impostor materials copy the word, streaming recognizes lit .25. Existing direct Lambert bake and unlit behavior unchanged.
- Existing fragment shader computes screen-space variance from final normalized normal derivatives before discard, caps the variance at .25, broadens GGX roughness as `(rough^4 + variance)^(1/4)` capped at 1; exact original roughness if zero variance. Uses same roughness for direct lighting and IBL. No extra sampling, geometry, buffers, bindings, passes, dependencies or manager. Cost of derivatives, precision, filtering quality and temporal stability require real GPU validation; no claim of FPS improvement. This is spatial specular filtering, not TAA and not full normal-map mip variance preservation. Diffuse Fresnel can also vary with IBL roughness.
- Existing Material GPU audit now calls isolated HDR fixture: changing normal gradient must alter HDR, flat normal must be exactly unchanged, off restore exact, no draw/dispatch increase. Reports center and peak half codes, not a temporal flicker benchmark. Native shader compilation and image checks pending; Node tests check code ordering and material ABI/variant/import ownership with mock GPU. 630/630 tests, 217 JS syntax checks. Core 85 JS, 693944→694398 B (+0.065%), sum individual gzip9 239557→239750 B (+0.081%). 4 core files modified. START.bat port 8600.
- Next C: verify the actual material shader in native GPU, then prioritize missing glTF PBR material features (emissive, separate AO, tangent compatibility) and evaluate contact shadows and AA against cost. Do not add a duplicate rendering path for a feature that can share the existing renderer. Finish remaining roadmap blocks D–J with mobile and long-run release gates still open.

## 0.6.1 update

# 0.6.1 — Independent glTF ambient occlusion (C)

Native 0.6.0: 77 passed, zero blocking, one known experimental UV2 LOD failure, eight skipped. Specular AA changes 291096 HDR channels in the varying-normal fixture; flat-normal and OFF restoration are exact, zero additional draws/dispatches, unchanged 64 B material. Spatial filtering proven, temporal flicker reduction and isolated timing not measured. GPU P50/P95 .524288/.851968 ms; CPU render P95 .305 ms. Independent sessions, no causal speed claim.

- `createMaterial({aoMap,ormMap,aoStrength})` and `setMaterialTextures(material,{aoMap})` support a separate linear AO map in the red channel. GLB `occlusionTexture` uses it automatically when not shared with metallicRoughnessTexture. Shared ORM uses one sample, AO-only preserves roughness and metallic factors; strength uses existing mix and affects indirect, not direct BRDF. Existing UV0/no texture transforms/global sampler restrictions remain; unsupported AO UV/transform now fails consistently with other maps instead of silently omitting AO.
- Shared `surfaceORM` used by existing PBR and impostor capture: combines AO into existing ORM red, preserves G/B, no additional impostor atlas. Existing map uniform word encodes flags 0/1/2/3, material buffer remains 64/80 B. One extra sampled-texture binding in main PBR (binding 5; lightmap and sampler move to 6/7). Pinned white texture fallback; no new default textures or buffers. Separate AO with ORM requires one additional sample when enabled. Impostor capture samples AO, proxy uses packed ORM. Native correctness and timing not yet measured. Indirect lightmap variants retain AO, direct Lambert bake rejects AO conservatively. Safe lightmapped LOD excludes materials with AO via existing map flags. Existing texture owner/residency paths include AO, dependency snapshots track its identity.
- Embedded `material-ao.glb` fixture contains three actual PNG images, 1x1 RGBA8 each, and separate, packed, and AO-only materials. Node tests mock decode and exercise real import, texture ownership, clone lifetime, texture replacement, lightmap variants, 64/80 B ABI and cleanup. Native material audit `independentAO` loads this asset and compares the same plane under separate vs packed vs AO-only ambient, direct-only AO OFF/ON, lightmapped variants and restore. No measured native result yet.
- Local: 632/632 tests; 217 JS syntax checks. Core 85 JS, 694398→694924 B (+0.076%), sum individual gzip9 239750→239907 B (+0.065%). Six core files changed. No new managers, shader modules, passes or dependencies. Native WGSL compilation pending. START.bat port 8601. Next: emissive RGB/texture, tangent compatibility, then remaining C quality gates. Path Tracing Baker deferred; mobile and sustained certification pending.

```js
const mat = engine.renderer.createMaterial({ormMap, aoMap, aoStrength:0.5});
engine.renderer.setMaterialTextures(mat,{aoMap:null});
```
Run `Auditar materiales GPU` and check `independentAO` in Material GPU audit JSON. Full native 0.6.0 log and release metrics included.


**0.6.2:** C remains blocked pending native AO byte/HDR equivalence and controlled timing. Do not advance emissive RGB until this gate passes. See REALISM_062.md.


## 0.6.3 — C, emisión HDR

AO 0.6.2 validado sin bloqueantes. Emisión RGB/HDR e importación glTF implementadas; compilación y HDR nativos pendientes. Véase REALISM_063.md. Siguiente: tangentes y consolidación de C. No ampliar el scope de B salvo regresión.


## 0.6.4 — C, corrección de precisión PNG

0.6.3 nativa: 76 aprobadas, 1 bloqueante (emisión), 1 experimental, 8 omitidas. Se reutiliza ImageDecoder para todos los PNG GLB, sin cambiar PBR. 636 pruebas locales y 217 controles de sintaxis. Validación nativa pendiente; siguiente tangentes y cierre conservador de C. Ver REALISM_064.md.


## 0.6.5 — C, robustez de tangentes derivadas

0.6.4 nativa sin bloqueantes; emisión y AO exactos. 0.6.5 recupera bases UV pequeñas y explicita la limitación TANGENT de glTF; 638 pruebas locales. Validación nativa pendiente. C podrá cerrarse para alcance conservador, no para equivalencia MikkTSpace ni AA temporal; D sigue con clima y agua. Ver REALISM_065.md.

## 0.7.0 — D, humedad superficial

C validado en alcance conservador; 77/86, 0 bloqueantes. D iniciado con wetness y exposición por material; 641 pruebas, 217 checks. Precipitación, nieve, charcos, agua, nubes y certificación móvil siguen pendientes. Ver ENVIRONMENT_070.md.

## 0.7.1 — D, lluvia

0.7.0 native Lighting Lab: 77 passed, 0 blocking failures, 1 known experimental UV2 LOD failure, 8 skipped. Wetness reference/protected/restore/lightmapped HDR differences all zero; no added draws or dispatches. GPU post P50/P95 .524288/.786432 ms versus .524288/1.900544 ms in .65; independent sessions, no causal speedup. CPU render P95 .310 ms. Native log retained.

- `engine.weather.transitionTo('rain',{duration:5})` uses the same weather clock; preset sets rain and wetness to 1 with overcast lighting and fog. `transitionTo({rain:0},{duration:3})` stops precipitation but preserves target wetness; clear or an explicit wetness change dries it. Rain intensity in [0,1]. Default off. No automatic moisture accumulation/drying yet.
- Existing ParticleSystem, WGSL and additive/depth-tested pipeline reused; one internal emitter, no entities, per-drop CPU work, storage buffers, compute or extra render pass. One instanced draw and 96-byte uniform while admitted; 96 bytes uploaded per active frame; removed on intensity zero. Pipeline lazily initialized, shared with ordinary emitters, retained for reuse; errors reported in `rainError` and no retries until dry. Existing emitters receive priority. Density 2400 at normal quality, 800 at low tier/performance, subject to existing count, tracked resource and conservative square screen coverage budgets; 2.5% screen-height maximum quad extent. `rainInstances` is actual admitted count. Wrapped fixed-size local volume (24 x 20 x 24 units), world-aligned phase using absolute origin modulo period, boundary fading and camera-projected elongated drops. Wind horizontal velocity sampled once per emitter via existing field; depth-tested additive visual approximation. No physical collisions, splash spawning, roof/shelter detection, snow, puddles, refraction or water simulation; drops may be visible indoors. Camera movement/wind can change wrapping/fades; no claim of full trajectory continuity.
- Three local regression tests cover weather transition, memory/particle/screen admission, origin rebase, disable/release. Existing particle GPU audit now checks frozen HDR repeat, animated phase, exact off restore, full/quarter count, cap, auto screen budget, release, and 12 warmed GPU timestamp samples per on/off mode when supported. No tolerance changes. Actual WGSL compile, appearance and GPU timing still pending native run. Native audit should be run on all scenes eventually; mobiles and long-duration tests remain open.
- Node 644/644, 217 syntax checks. Core 85 JS files, 698576 → 700718 bytes (+0.307%), per-file gzip9 241051 → 241752 bytes (+0.291%). Two existing core files changed. No new manager or shader module. START.bat port 8701. Next: sheltered precipitation/splashes, accumulation, snow, clouds and water, within measured budgets. Path Tracing Baker deferred.

## 0.7.2 — D, refugio de lluvia

Lluvia 0.7.1 validada en GPU nativa (77 aprobadas, cero bloqueantes); protección por cámara implementada, pendiente de prueba nativa. Ver ENVIRONMENT_072.md. Salpicaduras, acumulación, nieve, nubes, agua y móviles pendientes.

## 0.7.3 — D, salpicaduras locales

Native 0.7.2 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Shelter 2400 → 0 → 2400 drops, 96 → 0 → 96 B, exact HDR inside/exit/restore; cached checks zero. Post GPU P50/P95 .589824/2.162688 ms vs .589824/1.114112 (independent sessions, not causal); CPU render P95 .310 vs .300 ms. Native log retained.

- Existing ParticleSystem gains optional camera-local splash patch (default on; `engine.renderer.particles.rainSplashes=false`). A bounded downward static collider query at 4 Hz game time, max distance 4 units, only when exposed rain count >=20. First eligible hit must have upward normal >=.99. Cache stored in absolute coordinates, suppress patch if camera moves outside its radius or height range. Reuse static hit predicate with rain shelter. No queries when dry or sheltered. Patch is a 4×4 unit approximation, fade at edges, short ballistic additive flecks generated by the existing WGSL pipeline. No per-drop collision, no new manager, shader module, textures or dispatch. One additional 96-byte emitter/draw while admitted; 120 normal/40 low requested at full intensity, after existing emitters and rain; shared count, screen and memory admission. Does not guarantee actual floor coverage, may spill at ledges or adjacent roofs, only local near-horizontal static surfaces; no accumulated puddles or physical simulation. Cached updates can lag .25 game seconds. No per-drop CPU work. No splash GPU timings yet; native audit compares rain-only vs splash on, repeat/restore, budget, cache, missing floor, dry release and 12 GPU samples each if supported. Phase comparison includes rain motion.
- Local 648/648 Node tests, 217 syntax checks. Core 85 JS, 701544 → 703387 bytes (+0.263%), gzip9 242051 → 242561 bytes, one core file changed. Native WGSL and mobile tests pending. Next: accumulation/puddles, snow, clouds and water. Path Tracing Baker deferred.


**D / 0.7.4:** humedad, lluvia, protección local y salpicaduras validadas en Lighting Lab; película de agua acumulada implementada, pendiente GPU nativa. Charcos geométricos, escorrentía, nieve, nubes y agua abierta pendientes. No equiparar esta aproximación a simulación de agua.

**D / 0.7.5:** película de agua validada en GPU nativa. Nevada y cobertura superficial implementadas con infraestructura existente; pendientes validación nativa, nubes y agua abierta. Charcos geométricos, simulación física de nieve y protección espacial de precipitación quedan fuera del alcance conservador actual.

# 0.7.5 — Snowfall and surface snow (D)

Native 0.7.4 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Puddles reference, repeated/restore, slope, protected/dry and lightmapped HDR comparisons exact; 500814 changed channels; no extra draws, dispatches or bytes. Wet vs puddles GPU P50 .360448/.327680 ms (-9.09%), P95 1.245184/.655360 (-47.37%), 12 samples per mode. Not a causal acceleration. Native log retained. Post profile .589824/1.507328 ms versus .524288/.851968, independent runs.

- `engine.weather.transitionTo('snow',{duration:5})` drives snowfall and snowCover to 1. `{snow:0}` retains cover; `{snowCover:0}` melts it through explicit transition. Both validated [0,1], clock and interpolation shared; clear/disable reset. No autonomous temperature, melting or accumulation simulation.
- Existing ParticleSystem mode 3 uses wrapped camera-local volume, slower fall (-2 units/sec), round additive flakes, shared wind, culling, screen/count/memory budget, same shelter query (legacy `rainShelter` controls both). 1200 normal / 400 low requested, rain before snow before splashes when mixed. 96 bytes and one instanced draw per admitted snowfall emitter; zero when disabled or sheltered, no per-flake data, texture, dispatch, new pipeline or manager. Snow/rain may coexist. Additive flakes are a visual approximation; no opaque flake occlusion of underlying color, physical collisions, snowfall visible through windows or snowdrifts.
- Existing weatherExposure opt-in on lit PBR non-impostor surfaces. Snow cover uses SH alpha word 11, upward-facing mesh-normal mask smoothstep(.5,.95,y), mixes roughness toward .85, metallic toward 0 and base RGB toward [.85,.9,.95]. Existing wetness precedes snow color; emission/normal maps unchanged by snow. No extra textures, material bytes, passes or uniform upload. Approximate surface coating, not new geometry or snow GI; baked lighting remains an approximation, no per-surface shelter detection. No claim of wet/snow impostor equivalence.
- Native `Snow cover GPU audit JSON`: reference, mid, protected/slope, repeat/restore, lightmap and resource/draw checks. `Snowfall GPU audit JSON`: phase, count, roof, cap, release and 12 GPU timestamps per mode. Both within existing registered audits; native WGSL and mobile validation pending. Local 653/653 tests, 217 syntax checks. Core 85 JS, 703936 -> 705061 B (+0.160%), gzip9 242714 -> 242979 B. Three existing core files changed. Next: clouds and open water, then streaming/memory. Path Tracing Baker deferred.


**D / 0.7.6:** nevada y cobertura de nieve validadas; nubes procedurales implementadas con validación nativa pendiente. Agua abierta sigue pendiente, junto con la certificación móvil y el alcance avanzado explícitamente diferido.

# 0.7.6 — Procedural cloud layer (D)

Native 0.7.5 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Snow cover reference 13 channels differing by one FP16 code; exact center, repeat, restore, protected/slope and lightmap. Snowfall 1200 flakes, one draw and 96 B, 64 under budget restriction, roof/release exact. Snowfall GPU P50 .327680/.327680 ms off/on, P95 .589824/1.900544 ms (+222.22%), 12 samples each; investigate sustained tail latency, no causal attribution from this small sample. Post GPU P50/P95 .589824/1.900544 vs .589824/1.507328 independent sessions. CPU profile omitted in pasted log. Native log preserved.

- `engine.weather.transitionTo('clouds',{duration:5})` selects .65 cloud coverage, otherwise clear weather. `transitionTo({clouds:.85},{duration:5})` modifies coverage without resetting other weather targets; `clouds:0` or disable removes layer. Validated [0,1], default zero; existing presets unchanged. Game time drives a bounded periodic diagonal drift; no extra clock, no phase accumulation or drift while paused. This initial layer uses fixed drift, not the wind field. Coverage and phase occupy unused SH alpha words 15 and 19, same 160-byte recurring global upload, no changes to RGB SH or probe ABI.
- Existing sky WGSL uses two frequencies of periodic interpolated value noise projected along sky direction, horizon fade and a neutral cloud color based on existing sky luminance; applied before fog. Branch skipped when coverage is zero or ray below horizon. No new manager, shader module, pipeline, draw, dispatch, texture, sampler, bind group or buffer. Sky hidden or IBL disabled means no cloud render. Cloud layer affects only the visible sky; existing cubemap, reflections, SH, direct lighting and lightmap provenance are unchanged. Not physically based atmospheric scattering, wind-coupled transport, volumetric clouds, cloud shadows, cloud reflections or automatic weather simulation. Use existing weather light scales explicitly for lighting changes.
- `Clouds GPU audit JSON` inside existing weather audit uses isolated upward sky camera, unchanged light settings, checks coverage/phase, frozen repeat, exact restore and hidden sky, resource/draw/dispatch/cube revision invariance, and 12 interleaved serialized GPU timing samples per mode if timestamps supported. Native WGSL and mobile cost pending. No FPS claim from Node tests.
- Local 654/654 tests, 217 syntax checks. Core 85 JS, 705061 -> 706094 B (+0.147%), gzip9 242979 -> 243426 B (+0.184%), one existing source file modified. Next: open water, then consolidate conservative D and move toward streaming/memory. Path Tracing Baker deferred.


# 0.7.7 — Open water (D)

Native 0.7.6 Lighting Lab: 77 passed, 0 blocking, 1 known experimental variable UV2 LOD, 8 skipped. Clouds: 5176490 changed HDR channels, 2166884 mid-transition and 5168798 phase-dependent; exact repeat, restore and hidden-sky comparison; no extra GPU bytes, draws or dispatches, cube revision unchanged. Off/on P50 .458752/.393216 ms, P95 1.507328/.720896 ms, 12 samples per mode; no causal speedup claimed. Post P50/P95 .524288/2.097152 vs .589824/1.900544, independent sessions. CPU render P95 .305 ms; previous full CPU profile absent. Native log preserved.

- `renderer.createMaterial({water:true})` creates an opaque nonmetallic realtime PBR material, defaults dark teal linear RGB and roughness .12. Color and roughness configurable; existing textures, lights, shadow reception, fog, local/global IBL, batching and mesh LOD remain available. `specularAA:false` opts out of normal variance filtering, while wave footprint fade remains active. Two wave modes occupy unused material surface.w values .125/.375; 80-byte material layout, bindings and ordinary paths unchanged. Water rejects lightmaps, weather coatings, unlit/Lambert and blend/mask modes; direct regional lightmap and impostor requests reject water. Mesh LOD remains permitted. No new pipeline or shader module.
- Two analytic periodic normal waves, existing camera game clock (8-second phase repeat), world XZ period 16 units, upward-facing normal mask; derivative footprint fades undersampled waves before existing specular AA. SH alpha words 23/27 contain origin X/Z remainder, same 160-byte global update (two extra remainder operations per frame, even with no water). No extra textures, GPU buffers, per-instance fields, draw or dispatch for replacing an ordinary material. An additional water surface still has normal mesh costs. This is opaque visual water, not refraction, geometric waves, fluid/shoreline, underwater rendering, buoyancy, wind-coupled spectrum or planar/SSR reflections. Existing generic dielectric Fresnel F0=.04, not physically exact water IOR. No cloud reflection integration. Large coordinate precision depends on Floating Origin; origin packing tested in Node, native rebase visual comparison not performed.
- Optional preview `?scene=lighting&lightmaps=1&water=1`; standard audit baseline without water query flag. `Water GPU audit JSON` within material audit uses black diffuse and HDR gradient environment, compares ordinary and water materials, frozen repeat, moving phase, 8-second loop, no-reflection, restoration, draw/dispatch/bytes invariance and 12 interleaved GPU samples per mode. Native WGSL compile, HDR and GPU timings pending. Node tests exercise ABI, validation, LOD/impostor exclusion, resource release, origin packing and derivative placement. First full test run 655/656 due to old specular-AA source regex; updated to assert both branches and derivative order, final 656/656.
- Local 656/656 tests, 217 syntax checks. Core 85 JS, 706094 -> 707349 B (+0.178%), per-file gzip9 243426 -> 243902 B. 6 existing source files changed. No new managers or dependencies. D baseline completion conditional on native water validation; mobile/long-run and advanced environment scope remain open. Next: E, streaming and memory, avoiding redundant systems. Path Tracing Baker deferred.

**D / 0.7.7:** nubes validadas; agua abierta opaca implementada, pendiente GPU nativa. Si pasa, cerrar alcance básico D y abrir E (streaming/memoria).


# 0.8.0 — Streaming y memoria (E)

D cerrado para el alcance básico validado: tres corridas 0.7.7, 231 aprobadas, 0 bloqueantes, 3 experimentales UV2 conocidos, 24 omitidas. Agua HDR/restauración exacta, P50/P95 iguales al PBR convencional dentro de cada corrida. Nubes P50 +62.5%, +25%, +100% en las tres nuevas sesiones A/B; coste no nulo, móvil pendiente. Alcance avanzado ambiental diferido.

- Entrada GLB/WGLM compartida y acotada; GLB por defecto usa presupuesto de fuente existente por perfil, override `maxInputBytes` y cancelación `signal`. Rechazo previo a parse/GPU y aborto de red al disponer o perder dispositivo. Cap por archivo, no RAM total, ni decodificación, ni reserva concurrente. No nuevo manager/pipeline.
- 661/661 pruebas, 219 controles JS, 86 archivos núcleo, 707349→709280 B (+0.273%), gzip9 243902→244728 B. Ver `docs/STREAMING_080.md` para límites, compatibilidad y auditoría nativa pendiente. START puerto 8800. Próximo E: memoria agregada y streaming regional; F–J pendientes. Path Tracing Baker pospuesto.


## Checkpoint 0.8.1 — Estabilización y arquitectura

- 0.8.0 nativa: 77 aprobadas, 0 bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Entrada GLB limitada/abortada sin asignaciones rechazadas. Ciclo de vida 8092 B/28 → 0.
- Consolidación de lista de texturas, preparación de grupos y guard de propiedad; corrección de flags de mapas explícitos y rollback al fallar una máscara durante streaming. Sin features visuales, shaders, managers ni layouts nuevos. Cuatro regresiones nuevas; 665/665 pruebas, 219 checks. Núcleo 86 JS, 709280→710633 B (+0,191%), gzip9 244728→245106 B (+0,154%).
- Reglas obligatorias `AGENTS.md` y `docs/CODING_RULES.md`; auditoría, ownership, ABI y pendientes en `docs/STABILITY_081.md`. START puerto 8801. Validación nativa 0.8.1 pendiente: Run All de las tres escenas, giro sostenido, móvil y freeze API. A continúa transversalmente, E retoma presupuesto agregado tras validar sin bloqueantes. Path Tracing Baker pospuesto.


## Checkpoint 0.8.2

- 0.8.1 nativa: City 78, Mountain 78 y Lighting 77 aprobadas; total 233, cero bloqueantes, tres fallos experimentales UV2 conocidos, 22 omitidas. Logs preservados. Regresión de escritorio aprobada; estabilidad prolongada y móvil pendientes.
- ResourcePolicy contabiliza bytes fuente GLB/WGLM de importaciones activas; CooperativeWork libera la reserva al finalizar, cancelar o fallar. El lector compartido reserva longitud declarada válida y ajusta por bytes reales. No hay espera ni cola nueva: rechaza exceso de presupuesto y permite reintentar. `maxInputBytes` ya no permite sobrepasar el presupuesto agregado del perfil. No es límite de RAM real o datos decodificados.
- 667/667 tests, 219 checks; 86 archivos núcleo, 710633→711838 B (+0.170%), gzip9 245106→245482 B. Sin managers, shaders, pipelines ni trabajo por frame nuevos. Ver `docs/STABILITY_082.md`. START puerto 8802, validación nativa 0.8.2 pendiente. Path Tracing Baker pospuesto.



# 0.8.3 — Admisión de asignaciones decodificadas GLB (A/E)

- 0.8.2 GPU nativa Lighting: 77 aprobadas, 0 bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Presupuesto agregado y cancelación correctos, reserva final 0, sin asignaciones rechazadas. Post GPU P50/P95 .32768/.32768 ms, igual a 0.8.1; CPU render P95 .295 vs .315 ms (sesiones independientes).
- `ResourcePolicy` reutiliza validación central de reservas con un presupuesto decodificado separado (50% del trackedTarget, 48/128/256 MiB en auto). `CooperativeWork` carga cumulativamente las asignaciones explícitas de accessors, vértices intercalados, índices generados/convertidos y readback RGBA antes de crear esos arrays. Rechaza exceso y libera su reserva en finally. Conservador: puede contar temporales ya liberados y rechazar una importación válida grande; no es una medida del pico de RAM física.
- 670/670 tests, 219 controles de sintaxis, 86 archivos núcleo, 711838→713044 B (+0.169%), gzip9 245482→245770 B. Tres archivos de núcleo modificados, cero managers/shaders/pipelines nuevos, cero trabajo por frame. Ver `docs/STABILITY_083.md`. START puerto 8803. GPU nativa 0.8.3 pendiente.

Siguiente: revisar gates de A/E y pasar al runtime/API mínimo, no prolongar la optimización sin evidencia. Sesión larga, móvil, Basis y freeze de API pendientes.


# 0.9.0 — Runtime: audio (F/A)

- 0.8.3 nativa: 233 aprobadas en tres escenas, cero bloqueantes, 3 experimentales UV2 conocidos, 22 omitidas. Entrada y asignaciones decodificadas válidas, reservas finales cero. Logs conservados.
- AudioSystem: buses master/music/sfx/voice perezosos, límite central de voces 16/32/64, reemplazo seguro, desconexión inmediata y cierre idempotente. Sin nuevo manager ni shader. 674/674 tests, 221 checks, 86 JS núcleo, 713044→715434 B (+0.335%), gzip9 245770→246325 B. Ver `docs/RUNTIME_090.md`. START puerto 8900. Prueba Web Audio nativa independiente por gesto; Run All GPU, sesión larga y móvil pendientes. Path Tracing Baker pospuesto.



# 0.9.1 — Runtime: entrada (F/A)

- 0.9.0 Lighting nativa: 77 aprobadas, cero bloqueantes, 1 experimental UV2 conocido, 8 omitidas. Web Audio nativo pendiente.
- Input perezoso en `engine.input`, teclado del canvas enfocado, punteros activos mouse/touch/pen y gamepad bajo demanda. Sin trabajo automático por frame, sin cambios de shaders, sin dependencias. 678/678 tests, 224 checks, núcleo 86→87 JS, 715434→718363 B (+0.409%), gzip9 246325→247175 B. Ver `docs/RUNTIME_091.md`. START puerto 8901. Auditoría sintética en navegador y prueba manual de dispositivos, más audio nativo, sesión prolongada y móvil pendientes.
- Agrupación propuesta: 0.9.2 gameplay/personajes, 0.9.3 API/escenas, 0.9.4 editor mínimo/integración, 1.0 RC tras gates. No calendario ni garantía de que cada bloque se cierre en una versión. Path Tracing Baker pospuesto.


## Checkpoint 0.9.2 — coordenadas antes de congelar API

0.9.1: City 78, Mountain 78 y Lighting 77 aprobadas, 0 bloqueantes, 3 experimentales UV2 conocidos, 22 omitidas. La 0.9.2 migra el mundo a LH estilo Unity y mantiene el espacio de vista GPU. El contrato `COORDINATES.md` es obligatorio para F/G/H/I. Se desplaza la agrupación prevista de gameplay hasta validar esta migración. Repetir Run All en las tres escenas, sin ampliar la clasificación UV2 experimental. No se cierra A, F ni G por pasar las pruebas Node; input/audio nativos, sesión sostenida, móvil, serialización y juego de integración permanecen pendientes. Path Tracing Baker pospuesto.

## 0.9.3 — Inicio de G: escenas/prefabs

- 0.9.2 nativa: 233 aprobadas, 0 bloqueantes, 3 experimentales UV2 conocidos, 22 omitidas. World axes GPU exacto en City, Mountain y Lighting. 11968 callbacks / 2476 moving frames, ninguno >25 ms; no sesión de diez minutos. Logs conservados.
- API inicial `serializeScene` / `instantiateScene`: descriptor versionado LH, jerarquía, TRS o matriz, enabled, render rígido con assets compartidos, cámaras, luces y colliders primitivos. Valida antes de crear entidades, verifica ownership/kind en sets existentes del renderer, rollback si falla el commit. Sin otro manager ni trabajo por frame. No serializa estado vivo ni assets GPU. Ver `docs/SCENES_093.md`.
- 691/691 tests Node, 226 checks, núcleo 87→88 JS, 719027→728293 B (+1.289%), gzip9 247400→250448 B. Un módulo nuevo y una exportación. START puerto 8903, Run All incluye `Scene roundtrip GPU audit JSON` dentro de materiales. Validación nativa 0.9.3 pendiente. Path Tracing Baker pospuesto.

G parcial: falta serializar componentes de gameplay con contratos explícitos, referencias persistentes a fuentes de assets, integración de editor. F parcial: audio/input hardware, controladores de gameplay y navegación según necesidad del juego mínimo. A/E: sesión sostenida y móvil; la memoria decodificada no es medida de RAM física. H/I: editor mínimo y juego de integración. J: gates finales antes de RC. No prometer cierre de todos los bloques por número de versión.

# 0.9.4 — Editor de escenas mínimo (H/G)

- 0.9.3 nativa: 233 aprobadas, cero bloqueantes, tres UV2 experimentales conocidos, 22 omitidas. Scene roundtrip HDR exacto y assets compartidos en las tres escenas; logs preservados. Post GPU P50/P95 City 1.572864/1.835008, Mountain 1.048576/1.245184, Lighting .32768/1.703936 ms (sesiones independientes).
- Editor independiente en `editor/`: jerarquía, creación de primitivas/grupos/luces/cámaras, inspector parcial, duplicado/eliminación, viewport y JSON versionado con paleta fija. Reutiliza World, Renderer y API de escenas; no copia assets ni agrega código al runtime. Contrato y prueba manual en `docs/EDITOR_094.md`. No es un editor completo ni un juego publicado.
- 694/694 tests, 229 checks, núcleo 88 JS / 728293 B sin cambios byte a byte. START puerto 8904. HTTP local verificado; Chromium bloqueó localhost en este entorno. Editor nativo/UI pendiente, junto con undo/redo, gizmos, assets externos e integración jugable, audio/input reales, sesión larga y móvil. Path Tracing Baker pospuesto.

H inicial, no cerrado. G conserva el contrato de subárbol y faltan assets persistentes y componentes de gameplay. F/I y J permanecen abiertos. Prioridad: juego mínimo y gates medibles, no más efectos por defecto.

# 0.9.5 — Gizmos WebGPU nativos y Scene Studio profesional (G/H)

- **F (personajes/animación/gameplay) sigue abierto**: 0.9.2 se reasignó al contrato espacial Unity. No se confunde la implementación previa de skinning/LOD/retarget/blend trees/controller/física con la consolidación jugable final. Retomar F tras validar esta prioridad de autoría.
- `Gizmos` opcional en el núcleo, una pipeline WGSL y pasada después de present; traslación global/local por eje/plano, rotación Euler y escala local/uniforme, snap, picking conservador, grilla XZ depth-aware, iconos de cámara/luces y wireframe. Sin crear entidades auxiliares ni activos duplicados. Buffer hasta 512 KiB, sin render targets nuevos; cuando no se crea no hay trabajo geométrico/recursos GPU/pases exclusivos. La GPU nativa debe validar la pipeline.
- `editor/` Scene Studio: layout `viewport` (`panelentity`, `panelvieport`, `panelatributes`, splitters) y `scripteditor`; inspiración Unity/Unreal/PCSE sin dependencia de PlayCanvas. RMB+WASD, Q/E, Shift, rueda, F, jerarquía, búsqueda, drag/drop, historial, inspector por metadata y tipos reales. Script editor local de texto, no ejecución ni vinculación. Paleta fija de assets, no importación general todavía.
- Escena v2 mapa de entidades por ID con parent/children/componentes, coordenadas explícitas, assets compartidos. Editor guarda v2; loader v1/v2 comparte plan, compatibilidad API v1. Inspector usa `sceneComponentSchemas`, `sceneComponentOptions` y `validateSceneComponent`; campos desconocidos no se guardan silenciosamente.
- Node 706/706, sintaxis 235. Núcleo 88→89 JS, 728293→756269 B (+3.841%), gzip individual 250448→259621 B (+3.663%). Cuatro archivos existentes modificados, uno nuevo de gizmos; sin nuevos gestores globales, dependencias ni shaders de juego. Chromium DOM con mock GPU aprobado, hardware WebGPU no validado por bloqueo de navegación. No se atribuyen mejoras de FPS ni certificación móvil. START.bat puerto 8905. Ver `docs/EDITOR_095.md` y `validation/release-0.9.5.json`.

**Orden de continuación:** validar gizmos/editor nativos; retomar bloque F con juego de integración y contratos mínimos de animación/gameplay; consolidar proyecto/assets y API G/H en paralelo solo cuando sean necesarios para esa prueba. Gates A/E/J (sesión larga, memoria bajo presión, compatibilidad y móvil) siguen abiertos. No tratar versiones como porcentaje ni prometer 1.0 sin gates.

# 0.9.6 — Corrección de rutas del editor (H/A)

- `tools/server.js`: las URLs de directorios sin barra final redirigen con HTTP 308 a la URL canónica, conservando el query string y sin cachear la redirección. Antes `/editor` devolvía HTML con URL base incorrecta; el navegador solicitaba `/style.css` y `/main.js` en lugar de `/editor/style.css` y `/editor/main.js`. No se duplican assets ni se hardcodean puertos.
- Nueva regresión HTTP real `tests/server.test.js`: `/editor`, `/editor/`, `/editor/index.html`, query, otros directorios, CSS/JS/MIME, import de núcleo, raíz y 404. 707/707 pruebas Node; 236 controles de sintaxis. Los 89 archivos JS del núcleo quedan idénticos byte a byte. Sin cambios gráficos ni de rendimiento esperado en runtime; GPU nativa de gizmos y validación visual siguen pendientes. START puerto 8906; `npm start` puerto 8080 por defecto.


# Xactora Engine 0.9.14 — Identidad compacta y previsualización de assets

- Auditoría WebGPU nativa de 0.9.13 aprobada por el operador: gizmos, cursor, HDR, PBR, restauración y liberación; `validation/native-editor-0.9.13-operator.json`. El campo adapter está vacío, no identifica hardware por sí mismo. No implica certificación móvil ni una ejecución nativa de 0.9.14.
- Cabecera: símbolo XE y palabra XACTORA recortados por CSS desde un único `editor/xactoraengine.webp` original (94.914 B). Versión en Ayuda > Acerca de; auditorías permanecen agrupadas. Favicon WebP explícito y redirect HTTP de `/favicon.ico` al mismo archivo, sin imagen adicional.
- Assets: previsualización explícita en Inspector de PNG/JPEG/WebP, resolución original y canvas de hasta 256 px; información GLB (incluida estructura animada) mediante parser existente, sin importar mallas ni texturas. 738/738 Node, 249 checks, DOM Chromium + HTTP real con GPU simulada aprobado. Núcleo 89 JS idénticos; editor +2,58%. START 8914. Ver `docs/EDITOR_0914.md`, `docs/CONTINUITY_0914.md` y `validation/release-0.9.14.json`.

Siguiente: miniaturas reales en mosaico con carga perezosa y caché acotada, previsualización 3D y GLB animado sin pérdida, ownership/desalojo, audio externo, Play/Pause/Stop y bloque F. Los gates de estabilidad prolongada y móvil siguen abiertos. Path Tracing Baker pospuesto.

# Xactora Engine 0.9.15 — Corrección de importación de assets

- Importar responde sin proyecto, selector nativo síncrono, arrastre externo al panel, progreso y resultados por archivo, sin abortar el lote por un error. Mantiene límite 16 MiB y no sobrescribe; añade `Editor asset import JSON` para diagnóstico. El fallo exacto del operador no se reprodujo con proyecto válido en Chromium Linux.
- 739/739 Node, 249 controles de sintaxis, regresión Chromium con selector real, HTTP real por puente y GPU simulada. Límite exacto comprobado por HTTP/bytes en disco. Núcleo idéntico; editor +1,95%. START 8915. Ver `docs/EDITOR_0915.md`, `docs/CONTINUITY_0915.md` y `validation/release-0.9.15.json`.

Los pendientes de 0.9.14 permanecen abiertos; confirmar la importación en Windows antes de avanzar.

## 0.9.16 — Importación de paquetes GLB

Importación en carpeta actual; carpeta exclusiva por modelo con original intacto, imágenes extraídas, materiales PBR editables y descriptores de malla, animación, skin y morph por ID/índice. Parser y receta PBR compartidos con runtime; sin dependencias. Materiales separados aún no vinculados automáticamente al modelo, GLB animado no instanciable en editor; límite 16 MiB de entrada y extracción. 741 Node, 250 checks, Chromium/HTTP real con GPU simulada, auditoría léxica 0 ciclos/ausentes/externos. Núcleo +0,0424%; no nuevo trabajo por frame ni validación nativa nueva. Ver `docs/EDITOR_0916.md`, `docs/CONTINUITY_0916.md` y `validation/release-0.9.16.json`. START 8916. Los gates de estabilidad y móvil y los bloques de gameplay continúan abiertos.

# Xactora Engine 0.9.17 — Materiales vinculados y texturas actualizables

- `.mat` JSON por defecto; legado `.material.json` compatible. Materiales de paquetes GLB rígidos resueltos por ID y prestados al importador; edición al confirmar cambios, reemplazo/recarga de imagen por ID, badges según relaciones reales. Sin nuevos módulos de producción, dependencias ni shaders; sin procesamiento extra por frame.
- 744/744 Node, 250 syntax, Chromium/HTTP/PNG/GLB reales con GPU simulada, 0 errores de página. Benchmark de ownership: 2→1 materiales, 160→80 bytes lógicos uniformes; no mejora CPU demostrada. Auditoría nativa del reemplazo añadida y pendiente en hardware real. START 8917. Ver `docs/EDITOR_0917.md`, `docs/CONTINUITY_0917.md`, `validation/release-0.9.17.json`.
- Pendientes: miniaturas reales, preview 3D, GLB animado, reimportación estable, archivos grandes, cache/desalojo, audio y gameplay.


# Xactora Engine 0.9.18 — Selector de importación y distribución

- Importar abre el selector de archivos nativo antes de comprobar si hay proyecto. Sin destino, después de seleccionar, se permite abrir o crear un proyecto explícitamente, manteniendo la selección; cancelar no escribe nada. Con proyecto activo, conserva la carpeta del panel. Mismo servicio, límite 16 MiB, IDs y desglose de GLB.
- ZIP sin `validation/` por decisión del operador; las referencias históricas de la documentación apuntan a entregas anteriores. Pruebas Node y auditorías ejecutables conservadas. START 8918. Ver `docs/EDITOR_0918.md` y `docs/CONTINUITY_0918.md`.



# Xactora Engine 0.9.20 — Importación binaria de archivos grandes

- Corrección del límite reportado por el operador: transferencia binaria de File/Blob, 256 MiB por archivo y hasta 256 MiB extraídos por paquete GLB, lectura binaria acotada y reemplazo por ID. Se conserva API JSON/Base64 legada de 16 MiB, proyecto obligatorio, parser, formatos, confinamiento, registro y presupuesto del runtime. No promete memoria constante ni cargar en viewport todo archivo admitido en disco.
- 747/747 Node, 250 controles de sintaxis, HTTP real de GLB y PNG superiores a 16 MiB, comparación de bytes, límite exacto de 256 MiB con archivo genérico; Chromium con HTTP real por puente y GPU/LocalStorage simulados. Núcleo idéntico; benchmark de transporte P50 149,074 → 51,011 ms (8 MiB, 12 muestras por modalidad). START fijo 8918. Sin dependencias nuevas; ZIP sin validation/. Ver `docs/EDITOR_0920.md` y `docs/CONTINUITY_0920.md`.


# Xactora Engine 0.9.21 — Panel Assets y miniaturas raster

- Iconos de tamaño constante y filas sin compresión; scroll vertical sin horizontal; detalle con tres columnas ajustables mediante ratón/teclado y scroll ambos ejes. Miniaturas PNG/JPEG/WebP visibles bajo demanda usando el decoder y presupuestos existentes, máximo 64 px, 64 resultados, una tarea concurrente, lectura máxima 8 MiB y fallback de icono. Se conservan vínculos y se invalidan miniaturas al actualizar recursos.
- 747/747 Node, 250 sintaxis, Chromium de layout (80 assets, cinco tamaños), HTTP/PNG/GLB reales mediante puente de prueba, GPU/LocalStorage simulados. Núcleo intacto, cero dependencias nuevas. START 8918; ZIP sin validation/. Ver `EDITOR_0921.md` y `CONTINUITY_0921.md`. Previews 3D y GLB animado pendientes.



# Xactora Engine 0.9.22 — Previsualizaciones 3D explícitas

- Preview de GLB rígido y material `.mat` con el renderer PBR existente, salida offscreen 256 px y encuadre conservador; miniatura 64 px bajo demanda en caché compartida, liberación de recursos temporales y restauración de escena. No preview automático de modelos por scroll ni preview interactivo todavía, por coste de reconstrucción de batches y targets. Sin dependencias ni shaders nuevos.
- 755/755 Node, 252 sintaxis, Chromium real con GPU/LocalStorage simulados. Nueva auditoría nativa `preview3D` de material/GLB, restauración HDR y ownership, pendiente en GPU física. Núcleo +0,0468%, editor +5,9809%; sin pasada nueva en frames normales. START 8918; ZIP sin validation/. Ver `docs/EDITOR_0922.md` y `docs/CONTINUITY_0922.md`.

Pendientes prioritarios: medir 3D nativo, miniaturas 3D automáticas y preview interactivo, GLB animados, reimportación, audio, caché, Play/Pause/Stop y gameplay F.

# Xactora Engine 0.9.23 — Preview automático y caché temporal

- Selección de GLB rígido, malla y .mat genera preview 3D automático cancelable; cache de salida en tmpdir del OS, 64 entradas LRU/16 MiB por servidor, claves por ID y dependencias. Sin render en cache hit. Retirados los botones solicitados de GLB/mallas. Malla individual reutiliza las primitivas originales. No render por scroll ni segundo renderer.
- Operador aprobó auditoría nativa 0.9.22. Nueva auditoría de malla pendiente; 761/761 Node, 252 sintaxis, Chromium/HTTP/disco reales y GPU/LocalStorage simulados, 0 errores de página. Benchmark local UI P50 hit 147,4 vs miss forzado 200,6 ms (−26,52%). START 8918; ZIP sin validation/. Ver `EDITOR_0923.md` y `CONTINUITY_0923.md`.

Pendientes: GLB animado y serialización, preview interactivo, reimportación, audio, caché/desalojo, Play/Pause/Stop y gameplay F. Las miniaturas de modelos no seleccionados por scroll requieren presupuesto y medida. Gates de estabilidad y móviles abiertos.

# Xactora Engine 0.9.24 — Cola de previsualizaciones priorizada

- Precálculo de GLB rígidos, mallas y .mat al importar un paquete o entrar en carpeta. Una captura 3D activa con cola por ID; último seleccionado primero, visibles después, fondo al final. Reutilizar tarea activa/pendiente, no publicar Inspector obsoleto, pausar/drain con operaciones de autoría, proteger miniaturas visibles. Caché temporal existente y presupuestos intactos. Sin cambios de núcleo ni nuevas dependencias.
- Operador aprobó nativamente 0.9.23 (incluida malla individual); 11 misses medianos 328.53 ms, un hit del mismo asset 21.285 vs 408.195 ms. 763/763 Node, 252 sintaxis, Chromium/HTTP/disco reales con GPU/LocalStorage simulados, cero page errors, cache UI P50 75.5 vs 129.2 ms (hit/miss forzado, diez muestras por modalidad). GPU física y fluidez de fondo nuevas pendientes. START 8918; ZIP sin validation/. Ver `EDITOR_0924.md` y `CONTINUITY_0924.md`.

Siguiente: GLB animado y personajes, reproducción, preview interactivo, reimportación, audio, cache/desalojo, Play/Pause/Stop, gameplay F y estabilidad/móviles. Medir fluidez real de cola.

# Xactora Engine 0.9.25 — Inspector adaptable y materiales directos

- Inspector ajustado al panel, valores y labels arriba, wrap vertical sin desbordamiento. .mat con preview primero y formulario PBR automático, sin botones retirados por el operador; autoguardado y actualización de materiales compartidos. Lectura del JSON y catálogo independiente de GPU. Se retira también drop implícito de material; Render y referencias existentes permanecen.
- Dos auditorías nativas 0.9.24 aprobadas por operador, 12 misses P50 324.99 ms y 17 hits P50 16.575 ms (sin cola). 763/763 Node, 252 sintaxis; Chromium/HTTP/disco reales con GPU/LocalStorage simulados, 40 combinaciones de Inspector sin scroll horizontal y cero errores de página. Núcleo idéntico, sin dependencias. Ver `docs/EDITOR_0925.md` y `docs/CONTINUITY_0925.md`. START 8918; ZIP sin validation/. Próximo GLB animado/codec de personajes.


# Xactora Engine 0.9.26–0.9.27 — Personajes

- Previsualización estática de GLB animado y clips con importador y AnimationSystem existentes, aprobada nativamente en 0.9.26. 0.9.27 resuelve ownership al destruir jerarquías y recetas de material prestado para futuras instancias. Pruebas de regresión reproducen los fallos en 0.9.26; nuevo gate nativo pendiente.
- Siguiente: contrato del codec de instancias animadas, límites, rollback, duplicación y undo/redo. No habilitar placement antes de ello. Después reproducción/preview interactivo, reimportación, caché/memoria, audio, Play/Pause/Stop, gameplay F y certificación. Ver `EDITOR_0926.md`, `EDITOR_0927.md`, `CONTINUITY_0927.md`.

# Xactora Engine 0.9.28 — Instancias animadas de escena

- Referencia nativa opcional por ID de GLB y sourceIndex de clip en codec v1/v2; inserción, duplicación, historial y reapertura con raíz authored protegida, límites expandidos y rollback. No edición interna de rig, pose viva, playback UI ni reimportación todavía. Operador aprobó gate nativo de ownership 0.9.27; nuevo gate de sceneRoundtrip pendiente en hardware físico. Ver EDITOR_0928.md y CONTINUITY_0928.md.
- Siguiente: selección y controles de clip persistentes, preview interactivo, reimportación, gestión de caché/memoria, audio, Play/Pause/Stop, scripts, prefabs, F y gates de estabilidad/móviles.

# Xactora Engine 0.9.29 — Corrección de la auditoría nativa

- La auditoría 0.9.28 del operador terminó con `passed:false`, `animatedId is not defined` en `auditTextureVisual`. La causa era una copia accidental de `sceneRoundtrip` dentro de la auditoría de texturas; se elimina exclusivamente esa copia. El gate de personajes permanece en `auditPreview3D`, sin cambios ni relajación de criterios. El fallo de JavaScript no demuestra un fallo gráfico ni una auditoría aprobada.
- Nueva regresión ejecutable en `tests/editor-resources.test.js` reproduce la excepción exacta sobre el código anterior (exponiendo la función de auditoría para invocarla); pasa tras el fix. Usa TextureManager, material, ownership y escena reales con decodificador y HDR sintéticos y dispositivo simulado. Verifica restauración, reemplazo, liberación y ausencia de referencias temporales. No sustituye prueba física.
- 773/773 Node, 252/252 sintaxis, regresión Chromium con HTTP, disco, GLB y PNG reales, GPU/LocalStorage simulados, 0 errores de página. Grafo estático: 252 módulos, 959 aristas, 0 ciclos, imports ausentes o externos. Núcleo 89 JS / 764154 B idénticos; editor JS 151097→149671 B (−1426 B, −0,9438%); herramientas idénticas. Sin dependencias, cambios de formato o trabajo por frame. No se midió mejora de FPS.
- Operador 0.9.28: 13 hits de caché, P50 19,03 ms, rango 15,615–20,18 ms, sin cola; último trabajo de fondo registrado 1203,4 ms incluyendo cola. No hay misses en el log y no permite comparar causalmente contra otra versión. Auditoría física completa 0.9.29 pendiente.
- START 8918, ZIP sin validation/. Siguiente: confirmar `preview3D.sceneRoundtrip` y auditoría global en GPU física, luego controles y selección persistente de clips. Ver `docs/EDITOR_0929.md` y `docs/CONTINUITY_0929.md`.


# Xactora Engine 0.9.30 — Controles de animación

- Operador aprobó la auditoría WebGPU nativa 0.9.29, incluido sceneRoundtrip. 0.9.30 expone selección persistente de clip por índice GLB original y reproducción/pausa/reinicio/detención transitorios en el Inspector del actante raíz. Reutiliza codec, instancia, animador y reloj; no cambia formato ni agrega trabajo por frame. Sin edición de rig o timeline.
- 774/774 Node, 252 controles de sintaxis, Chromium/HTTP/disco/GLB/PNG reales con GPU/LocalStorage simulados, cero errores de página. Grafo 252 módulos/960 aristas, cero ciclos/imports ausentes/externos no nativos. Núcleo +0,2129%, editor JS +1,5334%, herramientas intactas; sin nuevos módulos, dependencias ni shaders. CPU despacho de cinco comandos P50/P95/P99 0,007409/0,010386/0,042220 ms (1000 muestras; sin render). Ver `docs/EDITOR_0930.md` y `docs/CONTINUITY_0930.md`.
- Nuevo gate preview3D.clipControls pendiente en GPU física. START 8918; ZIP sin validation/. Próximo: preview interactivo/control de tiempo y resto de roadmap, sin cerrar estabilidad ni certificación móvil.



# Xactora Engine 0.9.31 — Control temporal de animaciones

- Operador aprobó auditoría WebGPU 0.9.30 completa, clipControls incluido. Control temporal del clip en Inspector: seek 0..duración, pausa local, último fotograma, retorno al loop nativo, sin persistir tiempo/pausa ni crear historial. Reutiliza GLB, codec y animador; no polling ni reloj adicional. No cambia formato. Preview de assets interactivo sigue pendiente.
- 775/775 Node y 252/252 sintaxis. Nueva regresión esquelética/morph, límites y liberación; integración Chromium con GPU/LocalStorage simulados. Grafo 252 módulos/960 aristas, 0 ciclos/imports ausentes/externos no nativos. Núcleo +0.1641%, editor JS +1.5800%, herramientas idénticas; cero nuevas dependencias, módulos y shaders. Seek + lectura P50/P95/P99 esquelético 0.005148/0.007186/0.040242 ms (1000 muestras, sin pose/render). Ver `docs/EDITOR_0931.md`, `docs/CONTINUITY_0931.md`.
- Nuevo gate preview3D.seekControls pendiente de ejecución física. START 8918; ZIP sin validation/. Siguiente: preview interactivo de assets y resto de roadmap, estabilidad y móviles sin cerrar.



# Xactora Engine 0.9.32 — Controles de vista de assets 3D

- Operador aprobó 0.9.31, seekControls incluido. Inspector de GLB/mallas/.mat/clips compatibles: órbita, elevación y zoom al confirmar cambios. Reutiliza cola y renderer, coalescing de cambios rápidos, vista manual sin alterar caché canónica ni escena. No vista continua, no segundo renderer.
- 776/776 Node, 252 controles de sintaxis, Chromium/HTTP/disco reales con GPU/LocalStorage simulados, cero errores de página. Grafo 252 módulos/960 aristas, cero ciclos/imports ausentes/externos no nativos. Núcleo 89 JS idénticos; editor JS +2.6405%; herramientas intactas. Tres cambios rápidos: 1 captura, 130.4 ms (una muestra de UI simulada, no GPU). Nuevo gate preview3D.viewControls pendiente de ejecución física. Ver `docs/EDITOR_0932.md`, `docs/CONTINUITY_0932.md`.
- START 8918; ZIP sin validation/. Próximo: reimportación estable, memoria, audio, Play/Pause/Stop, scripts, gameplay F y estabilidad/móviles. No cerrar preview continuo sin medir costes.


# Xactora Engine 0.9.33 — Reimportación compatible

- Operador aprobó 0.9.32 completa, viewControls incluido. Inspector GLB permite sustituir el original conservando IDs, .mat, texturas y escena. Preflight, staging de escena residente y commit de un archivo; se rechazan cambios de layout o imágenes embebidas. Reinicio de historial/playback confirmado, no autoguardado de escena. No conciliación estructural ni reimportación arbitraria.
- 777/777 Node, 252 sintaxis, Chromium con GPU/LocalStorage simulados salida 0 y pruebas de rollback, vértice y dos personajes/clip. Núcleo idéntico, editor JS +2.36%, tools +1.97%, grafo estático 252 módulos/960 aristas sin ciclos o imports ausentes/externos no nativos. Ver EDITOR_0933.md y CONTINUITY_0933.md. Nuevo log Editor model reimport JSON; operación física pendiente. START 8918, ZIP sin validation/.
- Pendiente: identidad/reconciliación explícita de subassets con cambios estructurales, memoria/caché (incluido coste de staging y preparación previews), audio, Play/Pause/Stop, scripts, gameplay F y certificación. No cerrar estabilidad/móviles.


# Xactora Engine 0.9.34 — Residencia de assets por escena

- Operador aprobó auditoría nativa 0.9.33 completa, sin comprobar reimportación en ese log. Tras cambiar de escena o reconstruirla por reimportación, liberar modelos/materiales no referenciados; conservar materiales prestados por plantillas activas. No modificar disco, codec, historial durante edición ni presupuesto del núcleo. Rollback de preparación conserva recursos anteriores. Nuevo log Editor scene resources JSON y gate preview3D.sceneResidency pendiente de GPU física.
- 778/778 Node, 252 controles sintácticos, Chromium salida 0 con GPU/LocalStorage simulados. Escena poblada→vacía: 9→0 entradas de proyecto, 9→2 mallas, 7→1 materiales, 1→0 skin assets, 20→0 bytes lógicos de textura; reapertura recupera recursos. Poda 0.20 ms (una muestra). Núcleo intacto; editor JS +1.2844%, grafo estático 252 módulos/960 aristas, sin ciclos/imports ausentes/externos. Ver `docs/EDITOR_0934.md`, `docs/CONTINUITY_0934.md`. START 8918; ZIP sin validation/.
- Pendiente: liberación durante edición con historial, picos de staging, optimización previews, reimportación estructural, audio, Play/Pause/Stop, scripts, gameplay F, estabilidad/móviles.



# Xactora Engine 0.9.35 — Residencia de recursos del historial

- Operador aprobó auditoría nativa 0.9.34, incluido sceneResidency (3→1→0 entradas, modelo conservado hasta dejar de necesitarlo), HDR exacto y cero errores. El log de arranque 0→0 corresponde a una escena sin entradas de proyecto; no mide una liberación adicional.
- Cada snapshot existente conserva el conjunto de IDs de recursos referenciados. Al expirar un snapshot por los límites vigentes de cantidad/tamaño o descartar Redo al crear una nueva rama, se reutiliza ProjectResources.releaseUnused para conservar escena activa, Undo, Redo y materiales prestados. No se cambian límites, codec, disco, renderer ni se agrega trabajo por frame.
- 779/779 Node, 252 controles sintácticos; grafo de 252 módulos/960 aristas sin ciclos/imports ausentes/externos no nativos. Núcleo idéntico; editor JS +0.8066%. Nuevo log Editor history resources JSON y gate preview3D.historyResidency pendiente de GPU física. Ver `docs/EDITOR_0935.md` y `docs/CONTINUITY_0935.md`. START 8918; ZIP sin validation/.
- Pendiente: catálogo de materiales no residentes, liberación de cargas no referenciadas entre podas, picos de staging, optimización previews/caché, reimportación estructural, audio, Play/Pause/Stop, scripts, gameplay F y certificación móvil.



# Xactora Engine 0.9.36 — Planificación de caché y métricas de previews

- Operador aprobó 0.9.35 completa, historyResidency incluido. PreviewQueue conserva una sola tarea activa, prioridad, cancelación y margen inicial; un hit confirmado no reinicia el cooldown de 80 ms, las capturas y fallos sí. Sin cambiar caché, ownership, GPU ni núcleo. Nuevas métricas cacheReadMs/captureMs/loadMs/cacheWriteMs; no se ha identificado la causa de la pausa de ~15.2 s del log anterior.
- 780/780 Node, 252 sintaxis; grafo 252 módulos/960 aristas sin ciclos/imports ausentes/externos no nativos. Núcleo idéntico, editor JS +0.4034%. A/B de 12 hits instantáneos simulados, tres repeticiones: mediana 963.871→92.302 ms (−90.42%), solo timers/cola, no I/O ni GPU. Ver `docs/EDITOR_0936.md` y `docs/CONTINUITY_0936.md`. START 8918, ZIP sin validation/.
- Pendiente: medir logs físicos, optimizar preparación de previews, catálogo de materiales no residentes y picos de staging, audio externo, Play/Pause/Stop, scripts, prefabs, reimportación estructural, gameplay F, estabilidad/móviles.



# Xactora Engine 0.9.37 — Persistencia de escenas y autoguardado

- Array `assets` raíz derivado de referencias reales y dependencias de materiales; sincronización de `.mat` en escena activa, migración al abrir/guardar, sin binarios duplicados. Autosave de ediciones confirmadas y Undo/Redo, FIFO, atomic rename, reintentos acotados, indicador de disquete, aviso al cerrar con guardado pendiente/fallido. Sin nuevo gestor ni trabajo por frame. No merge de sesiones ni watcher externo; ver límites en `docs/EDITOR_0937.md` y `docs/CONTINUITY_0937.md`.
- 784/784 Node, 252 sintaxis, grafo 252/961 sin ciclos/imports ausentes. Núcleo +111 B (codec), editor JS +1.0544%, tools JS +3.8952%. GPU/Windows físico pendiente; se conservan auditorías. Operador entregó log 0.9.35 aprobado. START 8918; ZIP sin validation/.
- Pendiente: catálogo de materiales no residentes, picos de staging/previews, audio externo, Play/Pause/Stop, scripts, prefabs, reimportación estructural, gameplay F, estabilidad/móviles.


# Xactora Engine 0.9.38 — GUIDs persistentes y virtualización del editor

- UUID v4 inmutable en el motor (`Entity.guid`), `World.guids` para lookup y liberación. Codec v2 y jerarquía por GUID; selección/historial, reapertura y reimportación conservan identidad; duplicados y escenas nuevas generan IDs propios. Compatibilidad con IDs históricos, v1 migrado al guardar desde editor. ID numérico de runtime intacto.
- Un `VirtualRows` compartido para jerarquía y assets grid/detalle, grupos de filas según viewport, scroll nativo, sin dependencias. A/B 10000 actantes + 10000 assets: elementos HTML 100002→466 (-99.53%), no memoria física; arrastre entre clusters probado. 786/786 Node, 253 sintaxis, Chromium completo/layout/estrés salida 0, grafo 253/964 sin ciclos/imports ausentes. Nuevo gate guidIdentity/guidReleased pendiente de GPU física. Ver docs/EDITOR_0938.md y docs/CONTINUITY_0938.md.
- Límite JSON de escena 2 MiB conservado; el estrés DOM no equivale a persistencia 10000 actantes. Pendiente: presupuesto coherente para escenas grandes/autosave/historial, catálogo materiales no residentes, picos de staging/previews, audio, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F, estabilidad/móviles. START 8918, ZIP sin validation/.


# Xactora Engine 0.9.39 — Persistencia de escenas grandes

- Operador aprobó 0.9.38, GUIDs incluidos. Presupuesto de escena 8 MiB UTF-8 independiente de JSON normal 2 MiB; límite codec 10000 actantes. JSON compacto si el formato legible excede 2 MiB. HTTP acotado por operación; cierre correcto de solicitudes excesivas. Conserva autoguardado FIFO, historial, GUID, manifest y compatibilidad.
- Ensayo real HTTP/disco/ECS con 10000 actantes: 4948983→3008955 B (-39.20% por formato), reabre, recupera GUIDs, sincroniza material, rechaza exceso. No mide FPS ni RAM física. Núcleo idéntico. Ver docs/EDITOR_0939.md y docs/CONTINUITY_0939.md. START 8918, ZIP sin validation/.
- Pendiente: catálogo materiales no residentes, picos de autosave/staging, audio externo, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F y certificación móvil.



# Xactora Engine 0.9.40 — Catálogo de materiales no residentes

- Operador aprobó auditoría nativa 0.9.39. Selector Render filtrable y virtualizado mediante VirtualRows: catálogo de `.mat` / `.material.json` por ID/ruta, materiales existentes, carga al aplicar, validación, Undo/Redo, autoguardado y rollback. Reutiliza catálogo GLB y ProjectResources, sin cambios del núcleo ni dependencias. Límite de recorrido 10000 entradas. Ver docs/EDITOR_0940.md y docs/CONTINUITY_0940.md.
- 788/788 Node, 253 controles de sintaxis, grafo 253/966 sin ciclos ni imports ausentes/externos no nativos. Núcleo idéntico; editor JS +2.1977%, tools +0.1037%. Pendiente validación GPU física del flujo. START 8918; ZIP sin validation/.
- Siguiente: picos de autosave/staging e historial, escritura de caché, audio externo, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F, estabilidad/móviles.



# Xactora Engine 0.9.41 — Coste de edición y autoguardado

- Operador aprobó auditoría nativa 0.9.40. Creación de actantes sin serializar todo el árbol, reutilizando encabezado y validador del codec. Autoguardado transfiere documentos detached al FIFO sin clonarlos; guardado público conserva copia defensiva. Se omite cálculo de referencias de historial descartadas. No cambia formato, límites, GUID, manifiesto, atomicidad ni trabajo por frame. Ver docs/EDITOR_0941.md y docs/CONTINUITY_0941.md.
- 790/790 Node, 253 sintaxis, grafo 253/966 sin ciclos/imports ausentes/externos. Chromium salida 0, GPU/LocalStorage simulados. A/B 5000 actantes, 50 muestras: creación P50 11.35→0.29 ms (-97.46%), encolar documento existente 17.22→0.008 ms (-99.96%), sin medir disco ni latencia total. Núcleo +211 B, editor JS +325 B. START 8918; ZIP sin validation/.
- Pendiente: optimizar escritura de caché, picos de staging, historial/guardado incremental, audio, Play/Pause/Stop, scripts/prefabs, reimportación estructural, gameplay F, estabilidad/móviles.



# Xactora Engine 0.9.42 — Escritura binaria de previsualizaciones

- Operador aprobó auditoría nativa 0.9.41. Reutilizar transporte binario para escribir previews RGBA de 256 KiB, conservar ruta JSON/Base64 anterior, misma cola, claves, invalidación y resolución. Sin cambiar núcleo, renderer, caché de lectura o trabajo por frame.
- Benchmark Node/HTTP local con escritura real y 50 muestras por modo: P50 19.66→3.66 ms (-81.38%), P95 36.13→4.77 ms (-86.80%). Cuerpo HTTP -25.05%. 791 pruebas Node, 253 controles sintácticos JS, grafo 253/966 sin ciclos ni imports ausentes; benchmark separado. Núcleo idéntico. Ver docs/EDITOR_0942.md y docs/CONTINUITY_0942.md. GPU/Windows pendiente. START 8918; ZIP sin validation/.
- Pendiente: audio externo, Play/Pause/Stop, scripts/prefabs, lectura de caché, picos de staging, historial/guardado incremental, reimportación estructural, gameplay F y estabilidad móvil.



# Xactora Engine 0.9.43 — Audio externo persistente

- Operador aprobó auditoría 0.9.42. AudioSource/AudioListener authored en codec v1/v2; clip por ID de proyecto, manifiesto derivado, catálogo virtualizado compartido, carga bajo demanda mediante Web Audio nativo, Play/Stop manual y liberación de voces. Sin autoplay, PCM persistente ni streaming. Límites por clip; pico decode y presupuesto acumulado pendientes. Ver docs/EDITOR_0943.md y docs/CONTINUITY_0943.md.
- 795 pruebas Node y 253 sintaxis aprobadas; grafo 253/970 sin ciclos ni imports ausentes. Núcleo +906 B, editor JS +3628 B, tools +280 B. Sin dependencias ni nuevos módulos de producción. START 8918; ZIP sin validation/.
- Siguiente: Play/Pause/Stop del juego, scripts/prefabs, lectura caché, guardado/historial incremental, picos de staging, audio streaming/presupuesto acumulado, reimportación estructural, gameplay F, estabilidad/móviles.



# Xactora Engine 0.9.44 — Play / Pause / Stop (primera fase)

- Operador aprobó auditoría WebGPU 0.9.43 (GUID, HDR, personajes, recursos); audio audible no comprobado. Tres controles de juego en toolbar; cámara activa seleccionada o primera cámara authored activa. Sin cámara, no entra en ejecución. Esperar FIFO de guardado y rechazar si queda fallo de escena. Checkpoint detached del codec v2 existente; reconstruir al iniciar y al detener, conservar GUIDs y recursos compartidos. Sin escribir cambios de gameplay, sin reset del historial. Bloqueo de autoría y previews mientras juega o está pausado.
- Un solo Engine/World/renderer y Clock. `simulationEnabled:false` en editor impide scripts y fixed systems/física en la ruta existente; presentación, frameSystems (navegación/estadísticas), animación de autoría y streaming siguen activos. Runtime por defecto no cambia. Pause detiene RAF y suspende AudioContext previamente activo; Resume reusa el reloj con rebase; Stop detiene voces y reconstruye escena. No autoplay ni scripts importados ejecutados. No cambia esquema ni servidor.
- Primera fase: protege el subtree authored, no sandbox de código arbitrario, no restaura mutaciones de assets compartidos, entidades fuera de la escena o sistemas globales; no preserva posición temporal de previews de clips. Los componentes de gameplay authored (rigidbody, character, scripts), limpieza global, audio automático y aislamiento de código quedan pendientes. Reconstrucción puede solapar instancias temporales, no promete RAM constante. El checkpoint está acotado por el límite de escena existente de 8 MiB. No se duplica el ECS ni se crea otro reloj.
- 796 pruebas Node aprobadas tras corregir default en fixture de frame timing. Grafo 253 módulos/970 aristas, sin imports ausentes/ciclos/externos no nativos. Núcleo +170 B, editor JS +3784 B; tools sin cambios. Gate nativo `gameCheckpoint` pendiente GPU física. START 8918; ZIP sin validation/.
- Siguiente: componentes de gameplay persistentes y vinculación explícita de scripts, ciclo de vida/ownership en modo juego, prefabs; audio streaming/presupuesto, guardado incremental, caché de lectura, picos de staging, reimportación estructural, gameplay F y certificación móvil.
- Chromium completo segunda ejecución código 0: checkpoint, GUID, disco byte-idéntico y bloqueo de autoría, rechazo sin cámara y regresión anterior. Primera ejecución timeout de reapertura no reproducido; GPU/LocalStorage simulados. 253 sintaxis aprobadas. Ver docs/EDITOR_0944.md y docs/CONTINUITY_0944.md.



# Xactora Engine 0.9.45 — Rigidbody y Character Controller persistentes

- Operador aprobó auditoría nativa 0.9.44: `passed:true`, `validationError:null`, `gameCheckpoint:true`, `guidIdentity:true`, `guidReleased:true`, `released:true`. Evidencia aportada en el traspaso, no reejecutada aquí.
- Rigidbody estático/dinámico y Character Controller authored en Inspector y codec v1/v2. Solo configuración validada; nunca velocidades, sleep, contactos, flags o entradas temporales. Reutiliza Physics, SceneSession, historial, GUIDs, autoguardado y checkpoint existentes. No se agrega sistema, dependencia ni módulo de producción.
- Física durante Play, no Edit ni Pause. El solver admite contenedores authored de transformación mundial identidad, sin antecesores móviles; preflight rechaza jerarquías incompatibles. Corrección de contacto en barrido de AABB: tolerancia espacial en metros, no fracción del desplazamiento. Limpieza de referencias físicas destruidas al reemplazar escena, sin emitir eventos de gameplay en edición.
- 802/802 pruebas Node, 253 controles de sintaxis, Chromium completo código 0 con CPU physics real, HTTP/disco/DOM/GLB/PNG y Web Audio decode reales; GPU/LocalStorage simulados. Gate `gameplayComponents` añadido a auditoría nativa; pendiente de GPU física. No certificación móvil ni medición FPS. START 8918, ZIP sin validation/.
- Siguiente: scripts JS explícitos y su lifecycle/ownership, luego prefabs. Ver `docs/EDITOR_0945.md` y `docs/CONTINUITY_0945.md` para contrato, evidencia y límites.

Cierre parcial de gameplay F: autoría física persistente, no controlador jugable completo. Input de gameplay, scripts explícitos, prefabs, root motion y demás backlog F siguen pendientes; tampoco se cierran A/J (estabilidad y móvil).

---

# Xactora Engine 0.9.46 — Scripts authored: vínculo y lifecycle seguro

- Auditoría nativa 0.9.45 aprobada por operador (`gameplayComponents`, `gameCheckpoint`, `guidIdentity`, `guidReleased`, `released`, `passed` true; `validationError:null`). No repetir etapa física.
- Componente script authored por ID de `.js`, selector virtualizado, codec, manifest, historial, autoguardado y GUIDs existentes. Registro explícito de clases confiables por código y preparación antes de Play. El editor **no ejecuta archivos JS del proyecto**; vínculo no registrado bloquea Play. No sandbox ni ejecución implícita. Un vínculo authored por actante.
- Stop ejecuta destroy/onDisable, libera records y descarta entradas runtime; fallo de reconstrucción bloquea Resume y permite reintentar Stop. A/B Node 1000 registros retenidos→0, 0→1000 callbacks destroy; no medición de RAM/FPS. El script confiable debe limpiar timers/listeners propios.
- 809/809 Node, 253 sintaxis, Chromium completo código 0 (GPU/LocalStorage simulados; CPU/HTTP/disco/DOM reales). Auditoría léxica 253 módulos/906 aristas únicas, sin ciclos/imports ausentes/externos detectados. JS producción +0.596%; sin nuevos módulos JS ni dependencias. Nuevo gate `scriptBindings` pendiente de GPU física; no certificación móvil. START 8918, ZIP sin validation/.
- Próxima decisión: autorización del operador para frontera de ejecución de JS de proyecto (módulos confiables en mismo origen frente a aislamiento explícito); luego prefabs y resto de F/G/H/I/A/J. Ver `docs/EDITOR_0946.md` y `docs/CONTINUITY_0946.md`.

Cierre parcial de F/G/H: persistencia de vínculo y lifecycle, no cargador de scripts authored ni aislamiento, no gameplay completo.
