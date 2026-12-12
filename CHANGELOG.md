# Xactora Engine 0.9.232 — Configuration Architecture Refactor (candidata)

- Composición de contratos de escena y proyecto desde Clock, política de recursos, calidad adaptativa, entorno, niebla, viento, sombras, postprocesamiento, volumétricas, física y lightmapping. Descriptores inmutables compartidos.
- Elimina `src/core/runtime-settings.js`; `src/assets/project-settings.js` consolida configuración y validación. `gameSettings` conserva su export público en `project-game.js`. El editor y la exportación consumen el mismo contrato; se mantienen separadas las preferencias del viewport y los valores del proyecto.
- Corrige acceso a módulos gráficos opcionales no inicializados durante la adaptación. No cambia el Clock ni los algoritmos de física, IBL, GI, sombras o volumétricas.
- Producto 340/340, regresión 1204/1205 (fallo intermitente Worker, posterior prueba individual PASS; sin alterar el criterio), sintaxis 383/383, Inspector Chromium PASS. Sin certificación física WebGPU. [Continuidad](docs/CONTINUITY_09232.md).

# Xactora Engine 0.9.231 — Play Focus Delegation (candidata)

- Elimina el intento de foco autónomo del canvas durante Play integrado. El editor conserva la delegación explícita tras recibir playing; el hijo verifica foco del documento y el mensaje del host. No se amplían permisos ni se modifica Input.
- Prueba de navegador del controlador exportado ampliada para arranque, pausa, reanudación, foco delegado y origen incorrecto. Chromium 144, fixture de mismo origen; política cross-origin de Chromium reciente pendiente de prueba física. [Continuidad](docs/CONTINUITY_09231.md).

# Xactora Engine 0.9.230 — Project Settings, Shadows & Volumetric Lighting (candidata)

- Configuración del proyecto persistente en .xac: FPS, física/scripts, perfil, resolución, escala mínima, adaptación por sistema. Play y exportación comparten contrato; preferencias Viewport independientes.
- Inspector de escena reorganizado con lighting, sombras y volumétricas; se conservan los efectos post. Sombras con seis presets, límites de atlas y vistas, filtrado, caché y culling existentes. Se normaliza el antiguo booleano rendering.shadows.
- Iluminación volumétrica experimental a resolución reducida, profundidad y shadow atlas compartidos, 8/16/32 pasos, participación por light, liberación de recursos al desactivar. In-scattering aditivo, no un medio volumétrico físico completo. Desactivada por defecto.
- Calidad solicitada y resolución efectiva visibles; sin nuevas dependencias. Producto 338/338, focalizadas 83/83 y verificación posterior 50/50 (suites solapadas), sintaxis 382 JS, Inspector Chromium PASS. Regresión integral y WGSL/WebGPU físico pendientes. [Continuidad](docs/CONTINUITY_09230.md).

# Xactora Engine 0.9.229 — GI Diagnostics & Post Effects (candidata)

- Inspector rendering: streak, flare, vignette, autoExposure, grading, lut, aa, sharpen; activación, presets, parámetros manuales y persistencia desde el contrato existente. Bloom manual admite modo classic/physical. LUT permite looks nativos, intensidad y resolución; importación .cube como asset de escena pendiente.
- GI SSGI: atenuación lineal, filtrado bilateral con normalización acotada, intensidad 0–4 (default nuevo 1), diagnóstico del aporte aislado en espacio lineal convertido para pantalla. Preserva intensidad explícita de escenas anteriores. Sin pases, muestras ni targets GI nuevos.
- [Continuidad](docs/CONTINUITY_09229.md).

# Xactora Engine 0.9.228 — Lighting Profiles & Experimental GI (candidata)

- IBL HDR: presets comunes, cubemap especular 32/64/128, prefiltrado GGX cooperativo con kernel por nivel y selección de derivados preservando la escala de rugosidad. No se modifica el HDR original.
- Horizon AO: selector horizon/ssao, perfiles low/medium/high, direcciones uniformes, eliminación de taps repetidos y reconstrucción de normales compartida. La composición aún aplica AO al HDR total.
- GI difusa experimental de espacio de pantalla: un rebote aproximado a partir de HDR y profundidad actuales; 4/8/16 muestras, cuarto/cuarto/mitad de resolución lineal, sin realimentación temporal ni geometría extra. Desactivada por defecto; presupuesto y liberación de target, diagnóstico de errores, render graph integrado.
- Inspector de escena con los seis perfiles y parámetros manuales, icono globalIllumination. Contratos persistentes, versión de auditoría y manifiesto candidato sincronizados.
- 69/69 pruebas focalizadas, producto 335/335, Inspector Chromium PASS. No se realizó regresión integral ni ejecución WebGPU física; navegación de compilación WGSL bloqueada por política del entorno. [Continuidad](docs/CONTINUITY_09228.md).

# Xactora Engine 0.9.227 — Unified Quality Profiles (candidata)

- Perfiles canónicos con herencia global y auto en postprocesamiento y clima; selector de perfil general en preferencias y Play/export.
- Calidad meteorológica independiente: presupuesto de precipitación y detalle de nubes; controles manuales persistentes.
- Iconos CSS en las nueve secciones de escena; AO y bloom con perfiles y controles manuales.
- Producto 334/334, sintaxis 380 JS, pruebas específicas y Chromium PASS. Regresión integral incompleta con fallo temporal Worker observado. Sin certificación física. [Continuidad](docs/CONTINUITY_09227.md).

# Xactora Engine 0.9.226 — Environment Fixes (candidata)

- Selección HDR atómica en el Inspector de escena: seleccionar el modo no persiste una escena inválida; la elección de asset confirma el cambio.
- Lectura HTTP incremental de HDR de proyecto en editor y juego; comparte parser RGBE existente y prepara cubemap/SH desde una rejilla angular temporal acotada de hasta 512×256. Se conserva el original, el límite de archivo de 256 MiB y los presupuestos de memoria existentes. No se incorpora todavía un skybox de alta resolución.
- Campos de color declarados en el esquema y control sRGB compartido con componentes; valores persistidos lineales, preservación de HDR/alfa no modificados.
- Producto 333/333, sintaxis 380 JS, pruebas específicas de HDR y Chromium PASS. Regresión integral 1190/1191; prueba temporal de Worker PASS aislada sin cambiar tolerancias. Sin WebGPU físico. [Continuidad](docs/CONTINUITY_09226.md).

# Xactora Engine 0.9.225 — FUI Motion (candidata)

- Microinteracciones CSS con tokens de duración y curva, realimentación de hover/foco/selección y pulsación, giro del indicador de componentes, desplazamiento del switch y aparición breve de menús/diálogos. Se conserva el layout y los temas; sin animación de viewport, glow, filtros, tamaños ni bucles adicionales. Respeta `prefers-reduced-motion` y forced colors.
- Chromium: comparación geométrica .224/.225 en tres temas, cero animaciones en reposo en fixture, accesibilidad, layout de assets y virtualización 10.000/10.000 PASS. Node focalizado 151/151, producto 331/331 y sintaxis 380 JS. Sin repetir suite Node integral ni certificación física WebGPU. [Continuidad](docs/CONTINUITY_09225.md).

# Xactora Engine 0.9.224 — Scene Environment Architecture (candidata)

- Configuración global de escena con esquema, defaults, validación, Inspector, historial, guardado y exportación. Ambient deja de ser tipo de light. Fondo e IBL independientes; importación HDR registrada por GUID, presupuesto de decodificación y recurso derivado compartido.
- Gravedad autoritativa en Worker; cambios explícitos de settings enviados en el intercambio existente sólo por revisión. API `SceneManager.settings` y `configureSettings`; no incorpora carga HDR dinámica en Worker.
- Ajusta fixtures y dependencias de baking al nuevo contrato. Actualiza inventario de API y manifiesto candidato A/B; referencia histórica intacta. No se modifican gates temporales.
- Node 1188/1189, fallo temporal de sesión Worker PASS aislado; producto 331/331; seis pruebas nuevas PASS; sintaxis 380 JS. Prueba DOM bloqueada por política del navegador del entorno; sin certificación física. [Continuidad](docs/CONTINUITY_09224.md).

# Xactora Engine 0.9.223 — Independent Selection Contexts (candidata)

- Actualización documental del 11/12/2026: AGENTS.md aportado por el operador incorporado byte por byte; retirada de docs/CODING_RULES.md por obsoleto. Sin cambios de código, versión de runtime ni criterios de certificación.

- Desacopla selección de escena, assets y contexto del Inspector. Conserva selección múltiple, resaltado, gizmos y navegación a referencias; limpiar un panel no borra el otro. Protege atajos de mutación de Actantes en Assets. Sin cambios en núcleo ni formatos.
- DOM focalizado, referencias y virtualización PASS; producto 325/325, sintaxis 377 JS; regresión general 1182/1183 con prueba temporal Worker aprobada en ejecución aislada. [Continuidad](docs/CONTINUITY_09223.md).

# Xactora Engine 0.9.222 — Play Focus & Asset Navigation (candidata)

- Play y Resume transfieren el foco al iframe y al canvas del juego al confirmar el estado playing, sin listeners globales ni cambios en Input; la activación de audio conserva la política del navegador. El Inspector muestra defaults heredados sin materializarlos en escena y conserva reset, validación, selección múltiple y Undo/Redo. Clic en miniatura/nombre de mesh/material inspecciona el recurso; carpeta independiente selecciona GLB, mallas residentes o materiales. Los recursos internos siguen de sólo lectura. Sin modificaciones en `src/`, formatos, dependencias ni gates.
- Pruebas Node 1183/1183, producto 325/325, sintaxis 377 JS; pruebas DOM focalizadas y controlador de juego con Input real y runtime simulado. [Continuidad](docs/CONTINUITY_09222.md).

# Xactora Engine 0.9.221 — Schema-Driven Inspector (candidata)

- Carpetas de mesh/material separadas y alineadas arriba; selector color y vector numérico en una misma fila. Conserva caché, picker y representación de referencias del editor.
- Cabecera con enabled, copiar, pegar compatible y papelera. Portapapeles existente por proyecto, selección múltiple para pegar, validación e historial, icono alternativo en Añadir componente cuando falta el tipo.
- Elimina alias de propiedades y modos; campos de componentes consumen claves del codec. Materiales generados desde el contrato `materialFieldSchema` compartido con validación y persistencia; conserva mapas, HDR, workflow, procedencia y GUID. Sólo se guardan los campos modificados. [Continuidad](docs/CONTINUITY_09221.md).

# Xactora Engine 0.9.220 — Inspector & Component Consistency (candidata)

- Unifica la alineación de etiquetas/controles de Inspector y ajustes; centra verticalmente las carpetas respecto a las miniaturas, conserva el flujo de referencia y adapta vectores y referencias al ancho disponible. Actante y Añadir componente son secciones permanentes adyacentes; selector inerte cuando no quedan componentes disponibles.
- Habilita interruptor en la cabecera de los once tipos de autoría, incluso plegados; utiliza `setComponentEnabled` con validación del codec, selección común, historial y guardado existente. No crea un flag paralelo. Mantiene restricciones físicas y protección de internals nativos.
- Elimina `componentLabel` y muestra claves canónicas en Inspector, selector, búsqueda y creación de componentes. Conserva `character` como identidad vigente y elimina consulta redundante `characterController` de movilidad. Ajusta diagnóstico físico a nombres canónicos; sin cambios de esquema, solver, protocolo Worker, dependencias o WGSL. [Continuidad](docs/CONTINUITY_09220.md).

# Xactora Engine 0.9.219 — Compact Render Inspector (candidata)

- Mueve Quitar componente a la cabecera con papelera SVG existente, acción accesible, incluso plegado; conserva el commit de historial y bloqueo.
- Mesh y Material muestran miniatura/nombre y accesos compactos a pickers existentes. Mesh conserva selector de mallas residentes y carpeta para GLB. Material usa carpeta integrada. Selección múltiple distingue valores y muestra sus referencias; grupos de un mismo GLB muestran resumen de materiales registrados sin editar hijos nativos.
- Reutiliza cache de biblioteca, cola y renderer de preview: petición visible por IntersectionObserver, descriptor de una sola primitiva cuando coincide exactamente, captura de recurso residente para primitivas múltiples y builtins; no se almacena binario adicional. Consulta acotada de nombres por ID en servicio local. `src/`, formatos, puertas y presupuestos intactos. [Continuidad](docs/CONTINUITY_09219.md).

# Xactora Engine 0.9.218 — Editor Inline Properties (candidata)

- Reemplaza el botón de creación de valores opcionales por controles directos. Estados sin fijar, fijado y bloqueado, con reset visible sólo al fijar, validación, borrado real de campos opcionales y conservación de referencias vacías. Las propiedades de Camera Controller no aplicables quedan visibles y bloqueadas con motivo. Se conserva el menú contextual de valor sugerido para no confundir sugerencia con ausencia.
- Centraliza la presentación en `editor/fields.js` y tokens de `style.css`, conserva el codec y las transacciones, añade cobertura de DOM, selección múltiple, ausencia en disco y Undo/Redo. Los selectores de assets obligatorios y acciones de creación conservan su contrato.
- Núcleo y referencia .184 intactos; manifest A/B candidato .218 con inventario idéntico. Corrección de la expectativa de versión del test de descarga product-only a partir de `package.json`. Sin cambios de gates ni certificación física nueva. [Continuidad](docs/CONTINUITY_09218.md).

# Xactora Engine 0.9.217 — Code Quality & Clean Refactor (candidata)

- Base .216 física Low-End 15/16 y 16/16, una aprobación consecutiva; no certificación heredada. Refactorización de constantes, hints, calidad, preparación y upload BC7, sleeping y paso de personajes. Los contratos OR/AND y límites de admisión conservan exactamente valores. No cambia solver ni gate; no nuevos módulos/Workers/dependencias.
- A/B de estado exacto con .216 en dos órdenes; 40320 ticks de Clock, 16000 frames de calidad, 240 pasos con sleeping; evaluación de ambos JSON físicos idéntica. Tiempos mixtos, GPU física pendiente. 1178/1178 regresión, 320/320 producto, 377 JS. Objetivo de longitud/anidamiento no cumplido globalmente; no lint formal. [Continuidad](docs/CONTINUITY_09217.md).

# Xactora Engine 0.9.216 — Low-End Import Latency (candidata)

- .215 Low-End 15/16, único fallo importTiming; rAF frío 266.59 ms, slice 36.49 ms, RGBA 33.325 ms. Subida BC7 directa y paridad de GPU residente PASS.
- Límite RGBA por llamada 128 KiB en equipo limitado; scratch/cola, resolución y persistencia intactos. Muestreo frío 250 ms; correlación fuera de callback rAF; cesiones de tarea antes de apertura y primera banda, telemetría de apertura separada. No decode progresivo nativo ni promesa de latencia.
- A/B de bytes exactos, 36→64 llamadas, 32 fences iguales. 1177/1177, 320/320 producto, 45/45 focalizadas, 377 JS. Sin nuevos Workers, dependencias, gates ni presupuestos; GPU física pendiente. [Continuidad](docs/CONTINUITY_09216.md).

# Xactora Engine 0.9.215 — BC7 Cold Import (candidata)

- .214 física Low-End 15/16, best-effort 39.60 envíos/s, soak y functional PASS; rAF frío 283.32 ms y espera GPU textureDiskFence 259.565 ms; slice 5.35 ms. No causa única demostrada.
- Subida BC7 desde la misma banda mapeada del encoder y persistencia incremental <=128 KiB con cesión normal entre fragmentos. Evita relecturas/fences en frío si hay margen GPU; fallback previo, commit e índice validados antes de publicar. Sin nueva cola/Workers/dependencias, límites, formato, shaders o física. Pico temporal puede aumentar una textura BC7, dentro de cap existente.
- Oráculo no uniforme 353136 B exactos: 0 vs 10 relecturas/fences directo vs fallback; cancelación y fallos liberan recursos. Auditoría nativa conserva bytes KTX2 y compara residentes; pendiente hardware. 1174/1174, producto 320/320, 99/99 focalizadas, 377 JS. [Continuidad](docs/CONTINUITY_09215.md).

# Xactora Engine 0.9.214 — Low-End Certification Alignment (candidata)

- Base .213 Low-End: best effort PASS (36.80 envíos/s, 16.63 ms deuda observada, cero recovery skips; 3.179 s descartados en ventana optimizada); checkpoint 12/16, producto 320/320. Selección del gate de simulación por política explícita y revalidación de dos ventanas; continuidad estricta separada.
- Soak: restaurar tamaño real de render targets a escala authored antes de inventario inicial y fence; no filtrar recursos ni relajar igualdad. Diferencia previa 6,981,696 B de render targets por .55→1.
- LoAF: capturar buffer nativo después del tramo medido, mantener rAF y umbrales. Sin cambios de física, Clock, calidad, dependencias, Workers ni texturas. GPU física pendiente. [Continuidad](docs/CONTINUITY_09214.md).

# Xactora Engine 0.9.213 — Ceiling-Only / Best-Effort Runtime (candidata)

- Nuevo contrato de runtime por defecto en Engine y exportación, mismo Clock con fixedHz independiente. Hasta dos pasos por tick, descarte explícito de exceso, sólo fase fraccional; no saltos visuales para perseguir deuda. Conserva modo continuity para referencia histórica.
- Admisión auxiliar desde seis hilos, sin nuevas dependencias ni Workers. Sleeping implícito conservador sobre soporte estático único, opt-out y reactivación. Dirty matrices y codec lossless existentes se conservan; sin dt*2 por distancia ni migración de almacenamiento de Transform.
- Metadatos CPU mean/P95 del Worker, calidad gráfica adaptativa relativa 1/.75/.55, distancia de sombras, LOD y 180 frames de margen para mejorar calidad. No es una garantía de FPS.
- Auditoría independiente best-effort (5000 Actantes activos y elegibles para sleep, 10 s cada uno), con deuda, descarte, cadencia GPU y telemetría; los 16 gates históricos no se rebajan. Evidencia CPU real local de sleeping y límite de deuda, latencia P95 mixta; GPU nativa pendiente. [Continuidad](docs/CONTINUITY_09213.md).

# Xactora Engine 0.9.212 — Physics Debt Recovery (candidata)

- .211 baja 15/16, alta 16/16; única puerta fallida simulationContinuity en baja. Importación aprobada.
- Reducir temporalmente capturas visuales bajo deuda, conservar intercambio de control y recuperar cadencia normal; tarea de catch-up en mismo Worker con cancelación, sin segundo Clock ni cambio de solver.
- Liberar antes auxiliar de movimiento rechazado sin consumidor de contactos. Diagnóstico de deuda, presupuesto y skips en JSON único. Sin modificar gates.
- A/B CPU real Worker con afinidad a una CPU lógica: menor deuda de calentamiento en ambos órdenes, ambas versiones recuperan ~60 Hz; no prueba física N5030. Experimento de integración descartado por P95 mixto.
- 1166/1166 en una ejecución, producto 320/320, focalizadas 69/69, 376 JS. AGENTS y .184 intactos. Validación física .212 pendiente. [Continuidad](docs/CONTINUITY_09212.md).

# Xactora Engine 0.9.211 — Certification Integrity (candidata)

- .210 física gama alta 16/16, producto 320/320, soak 300.010345 s, frame abandonado y recreación aislada HDR exactos.
- Corregir agregación funcional: recuperación nativa obligatoria, estados auxiliares explícitos, publicar resultado sólo después de restaurar el laboratorio; errores conservados. Seis falsos positivos reproducidos, PASS original preservado; GLB ausente sigue incompleto para checkpoint.
- 1163/1163 en cinco lotes disjuntos, producto 320/320, focalizadas 27/27, sintaxis 376 JS. Núcleo, AGENTS y referencia .184 idénticos. No cambios de rendimiento, gates numéricos ni presupuesto.
- Medir misma candidata en tres gamas; .205 Low-End 14/16, media no certificada, .206–.210 alta 16/16. [Continuidad](docs/CONTINUITY_09211.md).

# Xactora Engine 0.9.210 — Render Cache Submission Safety (candidata)

- .209 física gama alta 16/16, luces locales HDR exactas, producto 320/320, recreación de dispositivo aislado PASS.
- Invalidar resultados de sombras, Hi-Z y clusters antes de codificar cambios; confirmar validez sólo tras retorno de queue.submit. Un frame descartado obliga a regeneración, sin nuevas esperas ni buffers persistentes.
- Regresión reproducida .209 30/33 → .210 33/33; nueva comprobación nativa de abandono y reintento HDR en renderWork. Pendiente física .210. 1161/1161 en cuatro lotes, producto 320/320, sintaxis 376 JS. AGENTS y .184 intactos.
- Tras PASS de la candidata en gama alta, priorizar medición de misma versión en gama baja y media; no confundir diagnóstico de presupuesto con certificación real. [Continuidad](docs/CONTINUITY_09210.md).

# Xactora Engine 0.9.209 — Local Light Upload Reuse (candidata)

- .208 física gama alta 16/16, sombras y recreación nativa de fixture con HDR exacto; RAM global medida sin atribución. Última referencia .205 sigue 14/16.
- Omitir carga repetida de la lista de luces locales si el prefijo Float32 es exacto y válido; forzar cuando cambia el contenido/capacidad o tras error. No nueva lista, ni cambio de layout, shaders, calidad, Clock, física o gates.
- A/B Node con GPU simulada: 12/12 comparaciones exactas al final; 100→1 escrituras en cada caso estático, 99% de bytes de transferencia evitados; P95 CPU mixto. Paridad HDR de luz visible nueva en renderWork, pendiente GPU física.
- 1161/1161 en cuatro lotes disjuntos, producto 320/320, sintaxis 376 JS. AGENTS y .184 intactos. Ruta de cierre por hardware explícita en [continuidad](docs/CONTINUITY_09209.md).

# Xactora Engine 0.9.208 — Low-End Performance & Recovery (candidata)

- Evitar writeBuffer de uniforme de sombras sólo cuando payload completo bit idéntico; contadores y paridad HDR nativa en renderWork.
- Conservar feedback de bandas de geometría entre buffers del mismo import; prueba de bytes exactos.
- Device loss: detener productores, cancelar jobs/LOD terminal, conservar autoría, registrar fallos de limpieza; caso nativo aislado de destrucción/recreación en Unified Update. RAM global host agregada y no atribuible, fuera de ventanas medidas; no cambiar gates.
- Dos experimentos de física revertidos tras 8/8 paridades y P95 mixto. .207 gama alta 16/16, .205 Low-End 14/16; aún no certificada .208 físicamente.
- 1160 casos distintos aprobados en dos lotes (primer intento interrumpido), 320/320 producto, 376 sintaxis. [Continuidad](docs/CONTINUITY_09208.md).

# Xactora Engine 0.9.207 — Low-End Consolidation (candidata)

- .206 gama alta 16/16, .205 Low-End 14/16; no confundir perfil presupuestario con emulación física.
- Delta lossless: copia contigua de grupos completos, mismas puertas, wire format y paridad; mejora P50 apply ~88% en caso aislado 75% contiguo, P95 mixto en otras fases.
- Escrituras de geometría adaptativas alineadas, reutilizar feedback de texturas, métricas de banda y latencia, contabilización residente en una sola pasada; mismos formatos, tamaños y presupuestos.
- Evidencia Low-End separada en Unified Update; prueba interna con afinidad a una CPU lógica, no emulación de UHD605/N5030. Experimentos físicos revertidos por P95 mixto. Física, Clock y .184 íntegros.
- Suite 1157/1157, producto 320/320, sintaxis 376 JS; sin nueva certificación física. [Continuidad](docs/CONTINUITY_09207.md).

# Xactora Engine 0.9.206 — Low-End Efficiency (candidata)

- .205 física PASS funcional, producto 320/320, soak 300 s, checkpoint 14/16. 2500/5000 físicos 35.471/15.454 Hz, descarte .249228/.951358 s. rAF frío 449.965 ms, slice 47.800 ms. Rechazo del auxiliar por latencia tras un paso paralelo en las dos cargas masivas.
- Reutilizar vistas predeterminadas idénticas de textura sólo dentro de la construcción síncrona de los grupos de material o reemplazo de textura. Sin caché persistente ni cambios de formatos, texturas, shaders o política de recursos. Pruebas de identidad de vistas, slots y rollback.
- A/B de conteo con GPU simulada: material básico 7→2 vistas, mask 8→2, lightmap 15→3, reemplazo seis materiales mask 48→3. No son tiempos GPU.
- Experimentos CPU de proyección y elegibilidad de integración, exactos 12/12 y 6/6, P95 mixto: revertidos íntegramente. Sólo se conservan benchmarks de desarrollo. No se altera física, Clock, gates ni referencia .184.
- Suite completa 1154/1154, producto 320/320, sintaxis 376 JS y dos MJS; Node 22.16.0 Linux. Sin certificación GPU física.
- [Continuidad vigente](docs/CONTINUITY_09206.md). Desarrollo diario en equipo potente; checkpoint Low-End pendiente.

# Xactora Engine 0.9.205 — Adaptive Latency Guard (candidata)

- .204 física PASS funcional, 320/320 producto, 300 s soak, checkpoint 14/16; 2500/5000 físicos 31.991/10.464 Hz pared y descarte .372413/1.064762 s. rAF frío 216.660 ms, slice 37.720 ms.
- Mantener control de regresión después de las ocho muestras iniciales; ventana rodante de ocho, mismos límites de mediana y máximo, fallback conservador existente. Sin cambios al solver, Clock, importador, presupuestos, ABI, texturas ni criterios.
- Node Linux 22.16.0: A/B real serial/adaptativo 24/24 exacto, P95 mixto, no acelerar por decreto; cuarta corrida reintentada tras interrupción. Suite 1152/1152 en cuatro lotes disjuntos, producto 320/320, 375 JS sintaxis. No solicitar repetición en N5030 sin mejora integral demostrada. [Continuidad vigente](docs/CONTINUITY_09205.md).

# Xactora Engine 0.9.204 — Authoritative Physics Data Path (prototipo / diagnóstico)

- .203 físico: PASS funcional, 320/320 producto, 300 s, checkpoint 14/16; 5000 físicos 27.986 Hz, descarte .478160 s; rAF frío 199.965 ms, slice 13.425 ms.
- Dos prototipos de backing contiguo antes del primer paso, únicamente en tests. 24/24 A/B exactos, 960 pares de pasos; P95 mixto, no se migra almacenamiento ni se modifica la API. Misma física, reloj y referencia .184.
- Diagnóstico existente: duración pack, snapshot round trip y ciclo completo en prueba adaptativa; distinción de timestamps rAF/entrada y layout nativo LoAF. Mismo trabajo, criterios y presupuesto.
- Linux Node 22.16.0: 1104 resultados aprobados antes de interrupción de herramienta, restantes 47/47 por separado; 1151 casos cubiertos. Producto 320/320; sintaxis 375 JS y dos MJS nuevos. Pendiente certificación física; no pedir repetición en N5030 sin mejora medida. [Continuidad vigente](docs/CONTINUITY_09204.md).

# Xactora Engine 0.9.203 — Import Scheduling & Evidence (candidata)

- .202 físico: PASS funcional, 320/320 producto, 300 s soak, checkpoint 14/16. Persisten `simulationContinuity` e `importTiming`. 2.500/5.000 físicos: 39,99/27,96 Hz; descarte 0,062315/0,477530 s. rAF frío 283,345 ms; slice máximo 134,445 ms.
- Arranque del Worker de geometría dentro del lease y reservas vigentes, antes de copia de entrada, con cesión cooperativa normal si agota el presupuesto. Contabilización de construcción separada de despacho; ambos siguen dentro de la importación fría. Se conserva el Worker existente y su retiro, transferencia, cancelación y presupuestos. No cambiar bandas RGBA, BC7, texturas, Clock ni gates.
- Experimento de consultas espaciales exacto pero A/B integral mixto entre órdenes; descartado por completo. Física, snapshot delta, referencia A/B .184 y solver intactos.
- Linux Node 22.16.0: 1124 pruebas aprobadas en ejecución general interrumpida tras 1125 resultados (una expectativa de cesión corregida), 30/30 focalizadas tras corrección, 23/23 restantes del Worker, 320/320 auditoría producto, 374 JS de sintaxis. Cobertura de 1148 casos en lotes, no una ejecución única final completa. Sin GPU física local. [Continuidad vigente](docs/CONTINUITY_09203.md).

# Xactora Engine 0.9.202 — Consolidation (candidata)

- Base .201: PASS funcional, 320/320 producto Windows/Node 26.14, estabilidad real 300 s, checkpoint 14/16. No afirmar 16/16. .196 conserva 15/16, .184 referencia congelada.
- Evitar recorrer/validar todos los cuerpos en pasos de calibración serial o mientras el auxiliar no está listo; revalidar campos vivos al despachar. Rechazo temprano si una muestra supera el máximo permitido del baseline serial: matemáticamente imposible cumplir el criterio original de ocho muestras. No cambiar el límite ni los gates.
- A/B local en procesos separados .201/.202 y .202/.201: 12/12 escenarios comparados exactos (6 por orden), validación acumulada 152.711→44.363 ms y 150.430→47.568 ms; pasos auxiliares completados 48→11 y 32→7; 0 fallbacks en candidata, dos en el segundo orden de la referencia. No prueba aceleración sostenida ni equivalencia de carga física del host entre procesos.
- Linux Node 22.16.0: 1146/1146 suite, 320/320 producto, sintaxis 374 JS, 9/9 focalizadas. Sin cambio en Clock, solver, importador, shaders, texturas, presupuestos, arquitectura ni referencia A/B. Pendiente validar en hardware físico. [Continuidad vigente](docs/CONTINUITY_09202.md).

# Xactora Engine 0.9.201 — Stability Recovery (candidata)

- .200 FAIL físico de continuidad: 1,423 s descartados, 5.914 pasos en 100 s, 997 cuerpos dinámicos, cero pasos del auxiliar. No hay prueba causal de una regresión concreta del solver. .200 producto 319/319, checkpoint 4/16, nueve incompletos.
- Tres ventanas de 100 s con resultado individual y motivos exactos. No retornar prematuramente por una pérdida de continuidad; conservar FAIL y ejecutar pruebas independientes de snapshots, escalabilidad, A/B, render, texturas, GLB y producto tras restaurar fixtures. No ejecutar GPU sobre dispositivo inválido o fixtures no restaurados. Mantener gates.
- Preflight de carga antes de acceso atómico y creación de closure; omitir actualización redundante de admisión cuando entradas iguales. Contadores de causas de invalidación de islas. Sin nuevo Worker ni modificación de Clock/solver, ABI, texturas, bandas, shaders o presupuestos.
- A/B serial .196/.199/.200 y .200/.201 exacto en ambas direcciones; latencias mixtas. Se conserva el caché exacto y no se revierte código sin evidencia reproducible. Prototipo Node de almacenamiento compartido directo: 19–23% menos P50 de un kernel lineal aislado, no equivale a integración de autoridad de producción.
- Linux Node 22.16.0: suite 1144/1144, producto 320/320, sintaxis 374 JS. Ensayo adaptativo real 6/6, 240 pasos exactos, 48 paralelos, sin fallos de barrera; P95 regresivo, política de protección intacta. Regresión del FAIL inyectado y mapeo BC7 lento/error de sink con doubles. Recuperación física de 300 s y BC7 real pendientes. [Continuidad vigente](docs/CONTINUITY_09201.md).

# Xactora Engine 0.9.200 — Shared Physics Optimization (candidata)

- Dirty tracking bit-exacto de campos compartidos, caché de aristas ordenadas y extremos de articulaciones, consolidación sólo del roster remoto y sin escrituras iguales; reutilización de extremos de contactos y collider estático del auxiliar.
- Scratch contabilizado dentro del presupuesto existente de 4 MiB; invalidación conservadora. Sin nuevo Worker, cambio de solver, Clock o protocolo de snapshots.
- Fases de física y lectura BC7 desglosadas en el informe único; sin modificar bandas, compresión, shaders ni gates. Eliminar segundo recorrido de comprobación de cámaras en reconciliación.
- A/B local .196/.198/.199 en ambos órdenes, paridad exacta, tiempos mixtos. En suelo 5.000 cuerpos, 2.221.048 de 3.001.200 bytes de escrituras de campos evitados. No equivale a ahorro de RAM ni aceleración sostenida. 480 pasos comparados en runtime, 88 paralelos y un fallback exacto.
- Linux Node 22.16.0: 1140/1140, producto 319/319, sintaxis 374/374. Pendiente validación física. [Continuidad vigente](docs/CONTINUITY_09200.md).

# Xactora Engine 0.9.198 — Import Handoff & Physics Islands (candidata)

- Base .197 física PASS funcional, 318/318 producto, checkpoint 14/16; .196 conserva 15/16. A/B local directo .196/.197 en ambos órdenes y paridad exacta; rendimiento mixto.
- Ruta binaria directa con comprobación de backing y límites; medir máximos de recepción/postMessage. Cesión de tareas normal después de roundtrip raster lento y guard de slice también con motor detenido. Reutilizar vista de scratch; conservar memoria, bytes y fences.
- Reusar validación de meshes/materiales compartidos en cada publicación síncrona, sin caché entre snapshots ni alterar ABI.
- Ensayo adicional automático Unified Update de 1.004 cuerpos con contactos y articulaciones, dos órdenes, Workers reales, paridad binaria. Admisión adaptativa explícita y P95 mixto/regresivo: no activar segundo Worker en gameplay. Diseñar descubrimiento/migración segura sin duplicar autoridad. No modificar gates, Clock, texturas, shaders, solver ni presupuestos. [Continuidad vigente](docs/CONTINUITY_09198.md).

# Xactora Engine 0.9.197 — Mass Physics Recovery (candidata)

- Base .196 física PASS funcional, producto 318/318, checkpoint 15/16; importación y recargas aprobadas, continuidad física pendiente. No se certifica .197 aún.
- Índices GLB unsigned compactos alineados: préstamo de lectura y escritura del índice final con winding y validación, sin array intermedio; fallback intacto. A/B sintético exacto de 530.808 vértices y 800.000 triángulos: 87,18→28,40 ms, inverso 88,06→28,33 ms, asignaciones iguales; fixture de índices 16 bits evita 9,6 MB explícitos.
- Reutilización de matrices propias en reconciliación packed, padres limpios, registros de captura estables y agrupación de padres consecutivos durante empaquetado. Paridad exacta; empaquetado Worker real 5.000 cuerpos P50 0,854→0,615 ms, inverso 0,767→0,670 ms. Integración integral resultados mixtos; variantes espaciales descartadas.
- Experimento Node con 1/2 Workers para grupos independientes sin contactos entre ellos: mediana mejora, P95 mixto; no cambia arquitectura ni incorpora Workers al runtime. Requiere autorización y diseño de fronteras, articulaciones, ownership y memoria antes de implementación general.
- Linux Node 22.16.0: 1128/1128 suite completa, 318/318 producto, 122/122 focalizadas, 369 JS. AGENTS.md, Clock, texturas, shaders, presupuestos, gates y referencia .184 intactos. Validación física pendiente. [Continuidad vigente](docs/CONTINUITY_09197.md).

# Xactora Engine 0.9.196 — Diagnostic & Memory Recovery (candidata)

- Base .195 física PASS funcional, 318/318 producto, checkpoint 14/16. Importación 11.187 ms; máximo rAF 283,395 ms, mayor slice 13,265 ms; LoAF atribuye 181,73 ms a un callback del observador, sin prueba causal exclusiva.
- Captura LoAF acotada, extracción de scripts diferida al informe, contadores del callback; mismas entradas, mediciones y puertas. Sin reducción de cobertura.
- Geometría Float32 intercalada alineada: lectura prestada de posiciones/normales/UV, sin arrays densificados; fallback general intacto. A/B local 300.000 vértices P50 98,23→29,08 ms, inverso 88,64→26,84 ms; 20,4→10,8 MB de asignaciones explícitas, paridad exacta. No atribuir ahorro a Krampus hasta medir.
- Reutilización de vistas de scratch BC7 completas, copia bit-exacta delta sin subarrays por bloque y comparación directa del mismo frame/época. Sin cambios de ABI, presupuesto o gates. Variantes físicas descartadas por falta de mejora consistente.
- Linux Node 22.16.0: 1125/1125 suite completa, 318/318 producto, 130/130 focalizadas, 369 JS. Sin WebGPU físico ni certificación de navegador Windows. AGENTS.md y referencia .184 intactos. [Continuidad vigente](docs/CONTINUITY_09196.md).

# Xactora Engine 0.9.195 — Geometry Import Optimization (candidata)

- Base .194 PASS funcional, producto 318/318, checkpoint 14/16. Importación fría 15.87 s, slice 21.02 ms, rAF máximo 199.98 ms durante preparación de geometría. No se demuestra causa única.
- Atributos Float32 densos y alineados de posición/normal/UV se leen sin asignación intermedia; no modificar el original ni retener vistas en geometría de salida. Fallback general para stride, sparse, desalineación, backing compartido o endian distinto. Índices y UV2 conservan propiedad.
- Empaqueta la unión de rangos válidos por primitiva, reutiliza Worker serializado, admite copia y reserva decodificada al adquirir turno; bandas adaptativas 32–256 KiB, cesión por tarea normal, contadores de bytes y coste nativo de despacho sin duplicar medición. No cambia límites, texturas, shaders ni Clock.
- Captura del roster físico propio reutiliza únicamente elegibilidad del padre anterior durante la misma captura, sin estado persistente ni omitir revalidación durante integración. Paridad exacta; A/B de ciclo integral mixto.
- Benchmark CPU denso 300.000 vértices: P50 89.32→26.63 ms y 91.65→27.36 ms; asignaciones explícitas 20.4→10.8 MB. No es tiempo GLB completo ni memoria física. Linux Node 22.16.0: 1122/1122, producto 318/318, focalizadas 63/63, 369 JS. Validación WebGPU física pendiente. Ver [continuidad](docs/CONTINUITY_09195.md).

# Xactora Engine 0.9.194 — Bounded Raster Overlap (candidata)

- Base .193 PASS funcional, producto 318/318, checkpoint 14/16. SHA-256 Worker confirmado; tres recargas aprobadas. Pendientes importTiming y simulationContinuity.
- Solapa lectura raster y drenaje GPU sin incrementar scratch, Workers o límite de bytes pendientes. Conserva la adaptación de escrituras, fence antes de exceder el límite y antes de mipmaps; limpieza con fence en cancelación. Las bandas completas conservan el número de fences; bandas pequeñas pueden compartir uno dentro del mismo límite.
- Comparación determinista de 256 bandas con GPU simulada: 1796→1537 ms virtuales; 256 fences, 260 escrituras, 67,108,864 bytes y pico pendiente 262,144 bytes en ambas rutas. No es tiempo físico.
- Linux Node 22.16.0: 1116/1116 pruebas en dos lotes disjuntos, 318/318 producto, 30/30 focalizadas, 369 JS. Worker real Node con decoder/GPU dobles, identidad exacta de bytes y liberación. Navegación a origen seguro bloqueada; WebGPU físico pendiente. Sin cambios físicos, Clock, dimensiones, shaders, dependencias ni gates. [Continuidad vigente](docs/CONTINUITY_09194.md).

# Xactora Engine 0.9.193 — Non-Blocking Import (candidata)

- Base .192 PASS funcional, 318/318 producto, checkpoint 14/16. repeatedTiming recuperado; importTiming y simulationContinuity pendientes.
- SHA-256 nativo BC7 en el Worker de recursos existente, admisión serializada, copia de entrada cooperativa de hasta 256 KiB por tramo y transferencia de su buffer propio. Identidad de caché intacta. Fallback directo observable si no hay Worker o no cabe la copia; no ampliar presupuesto. Reutilización dentro del GLB y liberación en finally.
- Copias raster existentes también cooperativas. Medir creación/envío de Worker en Main; diagnóstico RGBA más lenta con bytes, filas y posición. No modificar política de tamaños ni fences; sin cambios físicos, Clock, shaders, dimensiones ni criterios.
- Linux Node 22.16.0: 1112/1112 pruebas en dos lotes disjuntos, 318/318 producto, 23/23 focalizadas, 369 JS; paridad PNG/JPEG directa Chromium. Benchmark aislado hash con Worker caliente: 8 MiB P50 operación máxima 12.06→0.33 ms; 20 MiB 49.72→0.98 ms. Arranque frío y copia temporal tienen coste; no equivale a GPU física. [Continuidad vigente](docs/CONTINUITY_09193.md).

# Xactora Engine 0.9.192 — Physics & Import Recovery (candidata)

- Base .191 PASS funcional, 318/318 producto en Windows/Node 26, checkpoint 13/16; nuevo fallo repeatedTiming, además de simulationContinuity e importTiming.
- Comparación exacta de umbral de norma para barridos de integración y aplicación de impulsos de fricción; fallback al cálculo anterior en casos ambiguos. Paridad exacta, A/B de ciclo completo mixto.
- Escrituras BC7 de rango persistente adaptativas, inicial 512 KiB y máximo anterior 1 MiB, alineadas a filas de bloques; mismo rango, reserva, fence y rollback. KTX2 inicial 128 KiB, máximo anterior 256 KiB. No modifica mips, resolución, bytes residentes ni compresión. Diagnósticos de bandas en el informe existente.
- Linux Node 22.16.0: 1107/1107 pruebas, 318/318 producto, 44/44 focalizadas, 369 JS; Chromium Workers con puente de prueba, ambos órdenes y paridad PASS. No se certifica GPU física ni cierre de los tres gates. [Continuidad vigente](docs/CONTINUITY_09192.md).

# Xactora Engine 0.9.191 — Physics Regression Recovery (candidata)

- Base .190 PASS funcional, 318/318 producto en Windows/Node 26, checkpoint 14/16.
- Corrige identidad de referencia/candidata en A/B inverso: roles explícitos y métricas orientadas por versión, sin modificar resultados, fixtures ni gates. La regresión consistente atribuida anteriormente a .190 no está demostrada.
- Elimina consultas redundantes de mapa de tasas vacío y del controlador de personajes para un rigidbody dinámico habilitado; conserva cancelación y alternativa Character. A/B local de ciclo total mixto, paridad exacta. Solver, grid, Clock, importador, calidad y referencia .184 intactos.
- Linux Node 22.16.0: 1105/1105 suite completa con concurrencia 2, 318/318 producto, 24/24 focalizadas, 369 JS comprobados; Chromium Workers (puente de prueba), ambos órdenes y cancelación PASS. Pendientes validación física, simulationContinuity, importTiming y certificación integral. [Continuidad vigente](docs/CONTINUITY_09191.md).

# Xactora Engine 0.9.190 — Diagnostic Efficiency (candidata)

- Base .189: PASS funcional, producto 318/318 en Windows/Node 26.14.0, checkpoint 14/16.
- Consulta de memoria de texturas sin histogramas, cálculo de niveles completos ni diagnósticos ajenos a memoria; misma fuente de verdad y paridad de contadores. Informe detallado por defecto intacto en contenido.
- Muestreo de memoria conserva cadencia 100 ms y picos; observador rAF omite operaciones finalizadas antes del intervalo, preservando orden y criterios de evaluación.
- A/B CPU local sintético: P50 de consulta de 3 texturas 1.192→0.108 µs y 256 texturas 55.205→11.975 µs. Orden inverso confirma mejora; no demuestra reducción equivalente de stalls físicos.
- Solver experimental descartado por resultados mixtos pese a paridad exacta. Física .189, Clock, importador, shaders, referencia .184 y puertas intactos.
- Linux Node 22.16.0: 1103/1103 pruebas, 318/318 producto, 20/20 focalizadas, 369 JS verificados. Pendiente validación física .190. [Continuidad vigente](docs/CONTINUITY_09190.md).

# Xactora Engine 0.9.189 — Physics Hot Path (candidata)

- Base .188 física PASS funcional, 318/318 producto, checkpoint 14/16; continuidad física e importación pendientes.
- Comprobación explícita de 16 componentes de matriz identidad y acceso directo a los nueve endpoints TRS; conserva validación, jerarquías, interpolación y orden de simulación. Sin nuevas cachés ni dependencias.
- Linux Node 22.16.0: 1102/1102 pruebas, 318/318 producto, 369 archivos JS comprobados; paridad A/B CPU experimental exacta. Medición aislada de captura P50 15–27% mejor; rendimiento integral no demostrado. Gates y referencia .184 intactos.
- [Continuidad vigente](docs/CONTINUITY_09189.md).

# Xactora Engine 0.9.188 — Import Scheduling (candidata)

- Base .187 física PASS funcional, 318/318 producto, checkpoint 14/16. Persistencia HTTP confirmada en Windows Node 26.
- Reducir cesiones redundantes entre bandas raster del Worker, mantener guard temporal y ruta directa; diagnóstico opcional de transporte en el informe existente.
- Linux Node 22.16.0: 1101/1101 pruebas, 369 archivos JS; paridad regional Chromium directa aprobada. Sin nueva dependencia, cambios de Clock, física, WGSL, presupuesto ni gates. Pendiente validar GPU y rendimiento físico.
- [Continuidad vigente](docs/CONTINUITY_09188.md).

# Xactora Engine 0.9.187 — Product Reliability (candidata)

- Rechazo HTTP de JSON sobredimensionado con descarte acotado y plazo finito. No se aumenta el presupuesto de admisión ni se procesa contenido rechazado.
- Regresión de JSON chunked sobredimensionado; prueba existente de 10.000 Actantes intacta.
- Linux Node 22.16.0: 1100/1100 pruebas, 318/318 producto, 369 archivos JS comprobados.
- Núcleo y AGENTS.md idénticos a .186. Sin nuevas dependencias. Windows/Node 26, importTiming, simulationContinuity y certificación integral pendientes.
- [Continuidad vigente](docs/CONTINUITY_09187.md).

# Xactora Engine 0.9.186 — Product Completion (validación parcial)

- Reporter nativo de Node: eventos de fallo completos, errores anidados, ubicación, stack y resumen, sin recortar TAP; opción Solo producto en Unified Update.
- Contexto de errores de constructor y lifecycle de scripts authored, conservando la causa en el Worker.
- Importar WGLM v2, seleccionar GLB original, persistir referencia de modelo nativo, restaurar y exportar ambos assets; conservar charts, presupuestos, checksum, hash de fuente y guardas de lighting existentes. No es un baker general de escenas authored.
- Única referencia A/B .184; núcleo de física, renderizador, Clock, shaders y presupuestos congelado. Validación Windows/Node 26 pendiente, fallo .185 sin identidad recuperable.
- [Continuidad vigente](docs/CONTINUITY_09186.md).

# Xactora Engine 0.9.185 — Product Integration

- Preservar `src/` de .184 byte por byte, AGENTS.md y gates originales.
- Capturar destino de guardado al encolar; publicación atómica de nueva escena.
- Preflight de scripts exportados con parser/linker nativo Node sin evaluación; adaptación de imports estáticos de xactora; dependencias ausentes y exports inválidos rechazan el build. Orden determinista de derivados de texturas.
- Mostrar detalle de errores terminales del preview en el editor, sin ejecutar código authored en Main.
- Integrar 15 suites de producto en Unified Update con operación local fija, sin comandos ni rutas suministrados por el cliente. Referencia A/B única .184.
- Certificación integral pendiente: bake authored y persistencia WGLM, diagnóstico contextual completo de scripts, interacción y juego autónomo WebGPU real. Ver [continuidad](docs/CONTINUITY_09185.md).

# Xactora Engine 0.9.184 — Stable Core Low-End (candidata)

- Consolidar documentación vigente y archivar 175 documentos de continuidad históricos (conservar 0.9.70), README, CHANGELOG y ROADMAP originales sin pérdida en el ZIP histórico separado.
- Mejorar legibilidad de siete módulos mediante cambios de espacios y saltos de línea con AST idéntico. Compartir selección de matrices locales de descendientes GLB en el Worker, sin nueva capa ni estado.
- Mantener pruebas y referencia .183 exacta única; A/B CPU y concurrente dentro del mismo Unified Update. Sin modificar precisión, formato, calidad, Clock o puertas.
- Base física .183 PASS funcional, 14/16; estabilidad sostenida aprobada. No declarar 16/16 ni 1.0 estable. Ver [continuidad](docs/CONTINUITY_09184.md) y [archivo histórico](docs/HISTORY.md).

## 0.9.199 — Adaptive Parallel Physics

- Núcleo: un helper opcional del Worker autoritativo, partición dinámica de contactos con enlaces de articulaciones, orden determinista local/remoto y fallback acotado.
- Integración paralela restringida a cuerpos primitivos independientes y hasta un estático compatible. Articulaciones seriales en la autoridad; sin migración de propiedad.
- Admisión por capacidades y presupuesto, revocación por importación, SAB reutilizado sin transferir payload binario, calentamiento no bloqueante y rechazo de regresión de latencia.
- Unified Update: `adaptivePhysics` con 1.000/2.500/5.000 cuerpos en suelo e islas, comparación serial/adaptativa y paridad binaria; puertas originales intactas.
- Importación: cesión real de CPU también en editor visible detenido, sin alterar el Clock ni texturas.
- Candidata: paridad local aprobada; P95 paralelo regresivo. Pendiente validación física y cierre del checkpoint.

## 0.9.183 — Última base física


- Auditoría periódica de memoria usa los mismos totales e invariantes sin inventario agrupado; evita claves JSON, descriptores y ordenamiento, conserva verificaciones completas y muestras de 100 ms. Contexto rAF usa última muestra heap y una pasada de imports; añade costos diagnósticos, no cambia puertas.
- Recuperar deduplicación de AABB en grid y lecturas directas de coordenadas, sin modificar solver, transformaciones, Clock, importador, shaders, compresión, presupuestos ni retiro de recursos. A/B local mixto; no afirmar recuperación física en N5030 hasta comprobarla.
- Una referencia exacta .182 para A/B aislado y concurrente dentro de Unified Update, reemplaza .181. Documentar límites reales, evidencia y siguiente puerta en [Historial .183](docs/HISTORY.md). Cierre de etapa propuesto, validada posteriormente: PASS funcional, checkpoint 14/16.


Historial íntegro anterior: [archivo separado](docs/HISTORY.md).
