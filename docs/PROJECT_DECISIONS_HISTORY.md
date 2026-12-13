# Xactora Engine — Decisiones y contratos históricos

Contenido específico trasladado de AGENTS.md por decisión del operador. Las entradas describen contratos de sus respectivas versiones; cuando haya diferencias, prevalece la decisión vigente del operador y la documentación técnica más reciente. Las reglas universales y de autorización permanecen en AGENTS.md.

## 0.9.161 — Estabilización

- Operador confirma visualmente Krampus BC7 4K y autoriza corregir EEXIST, persistencia KTX2, subida incremental, inventario y anomalía de muestreo. No ampliar arquitectura virtual aún. Ver CONTINUITY_09161.md.

## 0.9.160 — Resolución nativa y compresión GPU

- El operador exige mip 0 completo por defecto; no bajar dimensiones por presión de memoria. Autoriza compresor de bloques WGSL, derivados persistentes junto al original, recodificación al reimportar, preparación paginada y CPU de importación en Worker. La nueva decisión reemplaza la admisión adaptativa .159 y la restricción previa de compresión únicamente al exportar. Ver TEXTURES_09160.md.

## 0.9.158 — Inventario GPU y medición de escalabilidad

- El operador autoriza exclusivamente diagnóstico de diferencia GPU en streaming y benchmark 1.000/2.500/5.000 Actantes, variantes estática, física y animada. Reutilizar Unified Update y runtime Worker; conservar recursos y calidad productivos. Presupuestos centrales, estados medidos/omitidos/interrumpidos explícitos. No atribuir sin datos ni modificar producción sin causa. Ver EDITOR_09158.md.

## 0.9.157 — Optimización quirúrgica de física e instancias

- El operador autoriza sólo reutilización de almacenamiento temporal en el solver/pipeline físico y seguimiento de instancias modificadas. Preservar orden y precisión matemática, API, visibilidad, jerarquía, interpolación, ownership, Clock y fences. Mantener el laboratorio único; no introducir SAB, VAT, SoA global ni nuevas dependencias. Ver EDITOR_09157.md.

## 0.9.156 — Pacing de presentación Worker

- Por continuidad del operador, corregir pérdida de cadencia sin tocar Clock, cambiar calidad ni reintroducir gameplay main. El diagnóstico físico .155 y la prueba virtual justifican separar fase rAF del instante de envío. Mantener un solo intercambio, observar y descartar callbacks ocupados sin encolar capturas. Telemetría en el laboratorio único; no declarar recuperación física hasta recibir .156 de Lenovo. Ver EDITOR_09156.md.

## 0.9.155 — Archivos editables y separadores en Play

- El operador solicita edición al seleccionar cualquier formato admitido, MD/TXT, insignia de dependencia para scripts asignados y separadores utilizables durante el juego. Ver EDITOR_09155.md para las protecciones de documentos administrados y validación de autoría.

## 0.9.151 — Limpieza sin pérdida de funcionalidades

- Operador solicita eliminar redundancias y restos obsoletos conservando capacidades. Consolidar estado de Play y comandos; limpiar CSS/i18n probado, sin reescritura ni eliminación de API. Ver EDITOR_09151.md.

## 0.9.150 — Toolbar exclusiva para Play embebido

- Operador solicita retirar el acceso redundante al diagnóstico y selector de resolución de la toolbar, mover resolución a configuración, sustituir la toolbar de autoría por `toolbargame` durante Play, distinguir el viewport por borde y bloquear/atenuar menús y paneles, mantener Stop y maximización. Diagnóstico sigue en Ver; la resolución es preferencia local y default de exportación. En Play embebido se oculta la barra autónoma del iframe; Inspector remoto en pausa se conserva por el canal existente con guard de origen. No modifica gameplay ni datos authored. Ver EDITOR_09150.md.

## 0.9.146 — Integración autorizada de recursos y simulación

- Operador autoriza integración bajo un único planificador, propiedad WebGPU exclusiva main, retirada por fence y transferibles zero-copy cuando se intercambian buffers; auditoría con descarga real `.glb`, cancelación en vuelo y memoria GPU al descargar celdas. Reutilizar turno `Engine.updateStreaming(camera)`, sin geometría en simulación ni duplicar planificador. Se mantiene distinción entre streaming espacial GPU, fuente CPU y descarga de archivo monolítico. Ver EDITOR_09146.md.

## 0.9.145 — Consolidación de la carga diferida

- Segundo informe .144 aprobado. Cancelar preparación pendiente antes de drenar en cierre y transición; no tratar cancelación voluntaria como fallo del asset. Reintento si falla destino antes de sustituir origen. Mensaje de cancelación sólo en pausa y solicitud entregada; preservar serialización, rollback, fence y Clock. Sin cambio de API de gameplay ni modo predeterminado. Dos comparaciones físicas no justifican selección universal. Ver EDITOR_09145.md.

## 0.9.144 — Admisión diferida e Inspector de ejecución

- Conservar modo residente por defecto y permitir carga diferida elegida en el proyecto. Los scripts consultan disponibilidad sin suspender el paso fijo; el propietario prepara y valida, luego registra el documento y las referencias lógicas en ambos lados. Una carga pendiente; cancelar y limpiar al cerrar. No duplicar importador ni enviar geometría. No expulsar automáticamente dentro de la escena. Inspector de Play Worker pausado con TRS/enable de hojas rígidas seguras y lectura para el resto, no persiste en authored. Selección de ejecución explícita porque la comparación física .143 no certifica ventaja universal.

## 0.9.143 — Componentes dinámicos de audio y vista

- Ampliar el layout autorizado para luz y presencia de cámara en Actantes rígidos, conservar prioridad del registro del productor; la cámara activa viaja por el snapshot existente. Mantener audio habilitado con roster inicialmente vacío si se solicitó y detectar reemplazo de componente aunque GUID/clip sean iguales. No duplicar mixer, Clock, renderer ni ECS. Prefabs con referencias locales de controlador de cámara; no modificar modelos nativos internos. Agrupar liberaciones durante render de un layout nuevo con el mecanismo existente. No habilitar selección adaptativa sin medición real.

## 0.9.142 — Consulta autoritativa y comparación de runtimes

- Ampliación acotada del protocolo estructural autorizado: `inspectActant(guid)` es una lectura puntual de la simulación, nunca del espejo visual. Una petición pendiente como máximo, sin consultas automáticas, cancelación al pausar/cerrar y ausencia tras destrucción. No se envía código ni recursos nativos. Conserva los guards y el historial de GUID por sesión. Comparar los bucles reales en el laboratorio único, misma escena, calidad fija, orden ABBA, medir sin inferir FPS de pantalla o decidir automáticamente. No se alteran el Clock ni el modo predeterminado.

## 0.9.141 — Ciclo de vida completo de modelos GLB residentes

- Dentro de la ampliación estructural autorizada, permitir instanciación de modelos nativos completos por el codec v1 de prefabs y retirada completa de raíz, sin modificar jerarquía interna o sustituir sus componentes. Misma revisión de roster, validación de grupos/offsets y presupuesto; no otro ECS o Animator visual. El consumidor clona sólo la representación gráfica compacta del asset residente y mantiene sus buffers de deformación vivos hasta la fence cuando retira el modelo. El catálogo incluye referencias de modelos y dependencias aunque no aparezcan en la escena inicial. No implica carga diferida, streaming ni retirada global persistente de identidades entre sesiones. Main no se elimina ni se fuerza selección automática.

## 0.9.140 — Topología rígida dinámica junto a GLB nativos fijos

- Se admite la combinación de catálogo de prefabs rígidos con modelos GLB authored residentes; ambos usan el mismo World de simulación. Se mantiene identidad y jerarquía de cada modelo nativo y su orden de rig. Revisiones de roster reajustan los offsets del bloque de deformación y descartan muestras incompatibles; no copian geometría ni clips por frame. La retirada de modelos al cerrar/abortar la sesión conserva el contrato de fence. No confundir soporte mixto con altas/bajas de modelos nativos completos. No activar selección automática sin evidencia comparable.

## 0.9.139 — Catálogo explícito de prefabs rígidos de ejecución

- Selección persistente de GUID de archivos prefab para Play y exportación, override explícito al exportar. Empaquetador y recursos existentes, autorización de scripts intacta. Se precarga el conjunto seleccionado y se conserva entre escenas para instanciar por GUID de forma síncrona sin nuevos fetch por instancia; no es streaming. Documentos en init del Worker, no por frame. Catálogo acotado; Worker requiere escena rígida v2. Mantener protección de identidad y retirada GPU, no habilitar GLB dinámico ni eliminar main.

## 0.9.138 — Prefabs rígidos residentes

- Dentro de la autorización estructural existente, instanciación de documentos v1 independientes de prefab en la escena gestionada mediante SceneManager, con el mismo codec y referencias a su registro de assets, sin ownership adicional. Cada instancia recibe nuevos GUID; se preserva el guard de identidades emitidas del Worker. Sólo componentes rígidos dinámicos admitidos; preparación de scripts registrados sin evaluar módulos nuevos. No se amplía el protocolo, no se introduce prefab vinculado ni selección automática de catálogo. Se mantiene la retirada GPU diferida de .136/.137.

## 0.9.137 — Render rígido residente y retirada al crecer lotes

- Dentro de la autorización estructural vigente se admiten altas y cambios de render rígido mediante las operaciones existentes y referencias lógicas de assets authored iniciales residentes. No se transfiere geometría ni se replica ownership. Reconciliación revisada antes de efectos; quitar render no destruye el Actante ni recicla GUID. El crecimiento de lotes también difiere releases efectivas por fence de cola. No se amplía a GLB dinámico ni se redefine identidad authored.

## 0.9.136 — Identidad retirada y lifetime GPU

- Operador autoriza ampliación del protocolo estructural y reconciliación de recursos, exige explícitamente «nunca reutilice un GUID destruido» y que la destrucción en Worker no libere instancias GPU antes de terminar el trabajo WebGPU del frame que las utiliza. Contrato inicial: registro de identidades emitidas por World Worker, validación del consumidor, retiro lógico inmediato y retiro físico por fence de cola (no scanout). Se mantiene memoria pendiente contabilizada y no se bloquea simulación. El registro no redefine identidad authored al restaurar documentos en el editor o en otra sesión. Presupuesto por sesión y rechazo explícito ante agotamiento. No se afirma que exista aún creación visual dinámica o streaming en Worker.

## 0.9.135 — Alcance de reparentado rígido

- Implementación incremental sobre la representación existente: `parent.addChild(actant)` para Actantes rígidos existentes dentro de una escena gestionada. No replica jerarquía authored en renderer ni introduce protocolo estructural, no aumenta layout, no añade API. El espejo plano recibe la matriz global; audio recibe estado exacto. Cortes invalidan interpolación y la topología nativa GLB permanece protegida. No se interpreta como autorización ni certificación de reconciliación estructural general. Los cambios de cardinalidad, componentes, ownership y streaming quedan sujetos a diseño seguro y las reglas del operador.

## 0.9.134 — Contrato autorizado de audio authored

- Operador autoriza ampliar API y protocolo para consolidar multihilo, retirar únicamente código realmente obsoleto. `playClip(actant)`, `stopClip(actant)`, `setClipBusVolume(bus,volume)` son órdenes de gameplay; mismo contrato en main y Worker. Propietario nativo único, sin retorno de nodos ni transferencia PCM. Se mantiene API nativa y guard de topología hasta contar con reemplazo validado. No se interpreta autorización como certificación ni se reactivan ramas aplazadas.

## Reglas específicas de Xactora Engine

- Leer `docs/CODING_RULES.md`, `docs/COORDINATES.md`, `docs/ROADMAP_1_0.md` y los checkpoints `docs/EDITOR_0910.md` y `docs/EDITOR_0911.md` y `docs/EDITOR_0912.md`. Ante conflicto, aplicar las reglas universales de autorización.
- JavaScript ES Modules y WGSL nativo. Núcleo optimizado para móvil de gama baja; conservar calidad escalable, sin optimizaciones exclusivas de demos. Path Tracing Baker pospuesto.
- Mundo mano izquierda Unity: +X derecha, +Y arriba, +Z adelante, metros y ángulos en radianes. Respetar conversiones de formatos externos.
- Escenas/prefabs: reutilizar `serializeScene` / `instantiateScene`, IDs y esquema de `core/scene.js`; no duplicar ECS ni recursos. Editor en `editor/`, gizmos opcionales nativos en `src/renderer/gizmos.js`.
- Editor: inspector dinámico, navegación RMB+WASD, jerarquía ordenable, layers viewport/scripteditor/settings, biblioteca de assets sobre registro real, paneles redimensionables, SVG embebido en CSS y tipografía del sistema escalable. Compatibilidad por capacidades; no prometer WebGPU donde no exista.
- Ejecutar `npm test`, `npm run check` y pruebas pertinentes. Comparar métricas reales, entregar ZIP completo y actualizar roadmap. Bloque F (personajes, animación, gameplay) y certificación móvil siguen abiertos. La auditoría nativa específica del editor 0.9.13 fue aprobada por el operador; repetir al cambiar código pertinente.

- Proyectos: sesión y preferencias exclusivamente en LocalStorage del navegador; todas las claves de Xactora empiezan con `xe`. Nombre y ruta del proyecto válidos son obligatorios antes de habilitar el editor. Datos de autoría en proyectos externos con `<nombre>.xac` (JSON; lectura legacy `project.json`), `assets/` y `scenes/`. API local limitada y validada; no servidores remotos, acceso arbitrario a archivos ni ejecución implícita de scripts. Internacionalización centralizada; nombres authored no traducidos. Reutilizar el codec de escenas, no duplicar el ECS.

- Assets: identidad persistente por ID dentro del proyecto, rutas relativas, ownership de recursos en importadores existentes, validación de disco y ningún script importado se ejecuta por sí solo. No introducir nuevos sistemas de carga GPU en el editor.

- Identidad oficial Xactora Engine, Actant/Actante; conservar compatibilidad de ECS/API/codec, nombres authored y archivos existentes. Assets compacto con iconos, doble clic, parent `...` condicional, categorías virtuales models/materials. Contador total de actantes dentro de Jerarquía. Centralizar auditorías en Ayuda (icono insecto), conservar informes JSON y sumar nuevas pruebas allí.

- Editor 0.9.13: un único logo oficial `editor/xactoraengine.webp` original. Ayuda contiene una entrada Auditar editor que abre diálogo con todas las auditorías; conservar JSON y gates. Iconos de importación hacia dentro, carpeta con flecha arriba para parent, material esfera. Nueva escena debajo del listado y conteo de actantes por escena, sin ID en cabecera Inspector. Cursor de autoría por escena hijo directo de raíz, protegido de renombrar/reparentar/duplicar/eliminar; reutilizar Transform y gizmos, iniciar en origen y colocar nuevos actantes allí. Persistir metadata de editor sin instanciar cursor en runtime. Render elige primitivas o mallas de GLB del proyecto mediante importador existente. Leer `docs/EDITOR_0913.md`.

- Editor 0.9.14: identidad compacta mediante dos regiones CSS del único WebP original, sin imágenes derivadas; favicon desde el mismo archivo. Versión en Ayuda > Acerca de, auditorías de desarrollo concentradas en Auditar editor. Previews explícitas y acotadas reutilizan parser/decodificador/reservas existentes; no introducir recursos GPU de juego para inspección. Leer `docs/EDITOR_0914.md`.

- Editor 0.9.15: importación explícita con selector nativo, guía sin proyecto, lote secuencial por carpeta y drop externo por el mismo flujo. No sobrescribir ni ocultar fallos; conservar límites y diagnóstico `Editor asset import JSON`. Leer `docs/EDITOR_0915.md`.

- Editor 0.9.16: importar en carpeta actual del panel; cada nuevo GLB genera carpeta con nombre del modelo y assets desglosados con IDs persistentes. Reutilizar parser GLB y receta PBR; conservar original, extraer imágenes sin recodificar, referenciar mallas/animaciones/skins/morphs sin duplicar datos binarios. No sobrescribir. Consultar al operador antes de incorporar librerías externas. Leer `docs/EDITOR_0916.md`.

- Editor 0.9.17: materiales nuevos `.mat` (JSON), legado legible y rename explícito conserva ID. Descriptores de malla y referencias PBR por ID son fuente de verdad; el modelo rígido usa el material extraído compartido, no duplica materiales embebidos vinculados. Commit de atributos al confirmar cambio, reemplazo/recarga explícita de imagen conservando ID, actualizaciones transaccionales de materiales cargados y liberación de recursos. Icono de enlace solo para materiales/texturas vinculados a modelos. No hacer polling ni modificar el GLB original. Leer `docs/EDITOR_0917.md`.

- Distribución: no incluir `validation/` en ningún ZIP de entrega; mantener pruebas ejecutables, auditorías del editor y documentación de resultados. Los informes históricos permanecen en versiones anteriores.

- Editor 0.9.19: sustituye el flujo de proyectos de 0.9.18. Sin proyecto válido, diálogo modal obligatorio para crear/abrir, sin cancelar ni acceder al viewport, menús, importación o atajos. Con proyecto, Importar abre directamente el selector nativo y guarda en la carpeta de assets actual. No retener importaciones pendientes ni soportar escenas de sesión sin proyecto. LocalStorage: `xeProjectName`, `xeProjectPath`, `xeProjectScene`, `xePreferences`; no archivo global de configuración. Validar proyecto en el servidor local antes de adoptarlo y persistir la sesión. Mantener el origen de START fijo en http://127.0.0.1:8918; no cambiar el puerto automáticamente (LocalStorage es por origen). Leer `docs/EDITOR_0919.md` y `docs/CONTINUITY_0919.md`.

- Editor 0.9.20: transporte normal binario File/Blob para importar/reemplazar y leer assets; no Base64 en el flujo normal. Límite acotado de 256 MiB por archivo y total extraído por GLB, separado de los presupuestos de ResourcePolicy para viewport. No elevar presupuestos del runtime ni prometer streaming de memoria constante. Mantener parser, rutas, IDs y rollback; leer `docs/EDITOR_0920.md`.

- Editor 0.9.21: en iconos mantener tamaño visual y filas intrínsecas sin compresión, reflow por ancho y scroll vertical sin horizontal. Detalle con columnas redimensionables y scroll de ambos ejes. Miniaturas raster visibles bajo demanda, sin duplicar decoder o renderer; caché acotada, invalidación por cambio de asset/proyecto y conservación de badge de vínculo. Leer `docs/EDITOR_0921.md`.

- Editor 0.9.22 (histórico): preview 3D de autoría explícito y acotado con el mismo renderer PBR/ECS/ProjectResources, salida offscreen, liberar imports exclusivos y restaurar escena/viewport. Miniatura 64 px en caché existente. No segundo renderer ni generación automática de modelos por scroll hasta medir coste. Leer docs/EDITOR_0922.md.

- Editor 0.9.23: sustituye el preview explícito de GLB/mallas por preview automático al seleccionar; también .mat. Sin botones Mover o renombrar/Inspeccionar modelo/Previsualizar 3D en GLB/malla. Cancelar la selección anterior, no publicar trabajo obsoleto, serializar captura y limpieza con renderer existente. Caché acotada de resultados en directorio temporal del OS, invalidación por dependencias; no escribir previews en el proyecto. Mantener thumbnails raster y no renderizar 3D indiscriminadamente por scroll. Auditoría nativa 0.9.22 aprobada por operador; repetir la ampliación de malla. Leer docs/EDITOR_0923.md.

- Editor 0.9.24: sustituye latest-wins de 0.9.23 por precálculo automático de GLB rígido/malla/.mat al entrar en carpeta o importar paquete. Prioridad de última selección, visibles, fondo; deduplicar trabajos por ID, no cancelar una captura válida por clic en el mismo asset. Un renderer y una captura activa, sin segundo sistema; drenar para mutaciones, no publicar Inspector obsoleto, pausar trabajo cuando no procede. Mantener cache OS acotada y proteger miniaturas visibles. Auditoría nativa 0.9.23 aprobada por operador; nueva orquestación aún pendiente de GPU física. Leer docs/EDITOR_0924.md y docs/CONTINUITY_0924.md.

- Editor 0.9.25: Inspector ajustado al ancho del panel para todos los tipos, propiedades/valores arriba a la izquierda, nombres largos con wrap y altura dinámica. .mat muestra preview automático primero y propiedades PBR directas, sin botones Editar/Guardar material, Mover o renombrar, Aplicar a actante (ni drop implícito equivalente) o Actualizar texturas. Lectura JSON y catálogo de texturas sin carga GPU al mostrar campos; commit al confirmar cambio con autoguardado y actualización de recursos compartidos existentes. Preservar formato, Render y resto de assets. Operador aprobó dos auditorías nativas 0.9.24. Leer docs/EDITOR_0925.md y docs/CONTINUITY_0925.md.

- Editor 0.9.26: los previews de GLB animados y clips reutilizan el importador, AnimationSystem y renderer existentes, con identidad de clip por índice original, ownership temporal y caché acotada. No serializar personajes mediante el codec rígido ni descartar componentes para que parezca válido. Mantener inserción de personajes bloqueada hasta contrato de escena y lifecycle probados. Leer docs/EDITOR_0926.md y docs/CONTINUITY_0926.md.

- Editor 0.9.27: propiedad de instancias GLB ligada a destrucción del root mediante notificación síncrona de Entity, incluso al destruir un ancestro; `model.destroy()` usa la misma ruta. Liberar import compartido solo al destruir la última instancia. Materiales prestados actualizan la receta nativa y roots vivos antes de liberar material anterior; no copiar ownership. Mantener `previewOnly` hasta completar codec animado, validación y rollback. Operador aprobó auditoría nativa 0.9.26; nuevo gate de lifecycle pendiente. Leer docs/EDITOR_0927.md y docs/CONTINUITY_0927.md.

- Editor 0.9.28: codec existente v1/v2 admite referencia opcional `model:{asset,clip?}` con clip por índice original GLB; instancia nativa compartida y raíz authored editable. No aplanar skin/morph/animator ni serializar pose viva. Proteger internos en editor y aplicar límites al árbol expandido. Registro de import con `forScene`, validar antes del commit y rollback por ownership. Mantener formatos antiguos y no degradar documentos nuevos a codec anterior. Operador aprobó auditoría nativa 0.9.27; gate `sceneRoundtrip` pendiente. Leer docs/EDITOR_0928.md y docs/CONTINUITY_0928.md.

- Editor 0.9.29: `auditTextureVisual` y `auditPreview3D` conservan responsabilidades y fixtures separados. El gate sceneRoundtrip pertenece únicamente a preview3D. Ejecutar regresión directa de la ruta de auditoría de texturas en Node; sintaxis y pruebas DOM no sustituyen la ejecución de auditorías. Operador 0.9.28 reportó ReferenceError; confirmación nativa 0.9.29 pendiente. Leer docs/EDITOR_0929.md y docs/CONTINUITY_0929.md.

- Editor 0.9.30: clip authored por sourceIndex, validación compartida por codec e Inspector; transporte play/pause/restart/stop transitorio mediante instancia GLB y animator existentes. No persistir tiempo ni pausa, no nuevo reloj/polling ni sistema de animación. Mantener protección de nodos internos e historial de edición del clip. Operador aprobó 0.9.29 (sceneRoundtrip incluido); gate clipControls de 0.9.30 pendiente en GPU física. Leer docs/EDITOR_0930.md y docs/CONTINUITY_0930.md.

- Editor 0.9.31: seek transitorio por tiempo en segundos validado en codec; reutilizar playAnimation, pausa y loop nativos, conservar último fotograma y reanudar loop. No guardar tiempo/pose/pausa ni introducir reloj/polling. Slider confirma cambio, no playhead en vivo; conservar historial y schema. Operador aprobó 0.9.30, gate seekControls pendiente. Leer docs/EDITOR_0931.md y docs/CONTINUITY_0931.md.

- Editor 0.9.32: vista de assets por órbita/elevación/zoom al confirmar cambio, captura serializada por la cola existente y publicación solo para selección/revisión vigente. Vista manual no modifica la caché canónica, miniaturas, escena ni assets; reutilizar el renderer y liberar recursos temporales. No render continuo ni segundo renderer. Operador aprobó 0.9.31 (seekControls incluido); gate viewControls pendiente de ejecución física. Leer docs/EDITOR_0932.md y docs/CONTINUITY_0932.md.

- Editor 0.9.33: reimportación GLB compatible conserva IDs, registro, subassets authored y escenas guardadas; reemplazo de una fuente mediante atomicFile tras validación estructural y preflight con importador existente. Preparar nueva escena residente antes de commit, liberar recursos anteriores después; confirmar reinicio de historial/playback. No reordenar/reconciliar índices ambiguos ni sobreescribir materiales/texturas extraídos. No prometer RAM física acotada o atomicidad multiarchivo. Operador aprobó 0.9.32 (viewControls); reimportación nativa pendiente. Leer docs/EDITOR_0933.md y docs/CONTINUITY_0933.md.

- Editor 0.9.34: podar recursos tras commit de cambio de escena/reimportación y reinicio del historial, conservando referencias authored y materiales prestados de plantillas GLB retenidas; reutilizar releaseExcept y TextureManager. No podar durante edición sin preservar Undo/Redo, no borrar disco, no prometer picos de memoria física. Operador aprobó auditoría 0.9.33, nuevo gate sceneResidency pendiente. Leer docs/EDITOR_0934.md y docs/CONTINUITY_0934.md.

- Editor 0.9.35: conservar referencias de escena y de todos los snapshots Undo/Redo vigentes, con IDs derivados al capturar JSON; podar solo al expirar historia por los límites existentes o descartar una rama tras un cambio confirmado. Reutilizar releaseUnused/releaseExcept, respetar materiales prestados y no modificar disco, formato de escena ni runtime por frame. Operador aprobó 0.9.34 (sceneResidency); nuevo gate historyResidency pendiente de GPU física. Leer docs/EDITOR_0935.md y docs/CONTINUITY_0935.md.

- Editor 0.9.36: conservar una sola cola de previews, margen inicial y cooldown tras captura/error; no imponer cooldown nuevo tras hit de caché confirmado. Medir cacheReadMs/captureMs/loadMs/cacheWriteMs sin sumar tramos anidados. No cambiar claves/caché/ownership ni confundir tiempo de cola con tiempo GPU. Operador aprobó 0.9.35 (historyResidency). Leer docs/EDITOR_0936.md y docs/CONTINUITY_0936.md.
- Editor 0.9.37: `assets` de escena es un manifiesto derivado de referencias reales, con copia de valores `.mat` pero sin duplicar binarios ni convertirlo en otra autoridad. Sincronizar escena activa al guardar `.mat`; reconciliar las demás al abrir/guardar. Todas las ediciones authored confirmadas, incluidos Undo/Redo, encolan guardado de snapshot y destino; una sola cola cliente y la cola servidor existente, atomic rename con reintentos acotados, no trabajo por frame. Disquete de footbar mientras haya escrituras, error visible y aviso al salir si pendiente/fallido. No merge de sesiones ni watcher externo sin diseño explícito. Ver docs/EDITOR_0937.md y docs/CONTINUITY_0937.md.

- Editor 0.9.38: cada actante obtiene `guid` UUID v4 criptográfico inmutable en World al crear; persistirlo directamente como identidad de escena v2, jerarquía y selección/historial. Conservar IDs históricos válidos al recuperar; nunca copiar GUIDs en duplicados ni nuevas escenas. Staging de reemplazo/reimportación conserva identidad lógica con rollback; el ID numérico interno queda para runtime. Liberar índice GUID al destruir. Jerarquía y Assets (grid/detalle) reutilizan `VirtualRows` con clusters acotados según viewport; no montar listas completas en DOM ni introducir dependencias. Mantener cache acotada, medir DOM y RAM separadamente; límites de persistencia deben validarse por separado. Ver docs/EDITOR_0938.md y docs/CONTINUITY_0938.md.

- Editor 0.9.39: operador aprobó auditoría nativa 0.9.38, GUIDs incluidos. Presupuesto de escena 8 MiB UTF-8 separado de JSON ordinario 2 MiB; ampliar HTTP únicamente para create/sceneCreate/sceneSave, rechazar exceso y cerrar conexión. Compactar escenas grandes sin cambiar schema/GUID/manifest; conservar FIFO, atomicFile, maxEntities 10000 y límite del historial. Medir almacenamiento, DOM, RAM y GPU por separado. No elevar otros límites ni introducir guardado incremental sin evidencia. Leer docs/EDITOR_0939.md y docs/CONTINUITY_0939.md.

- Editor 0.9.40: operador aprobó auditoría nativa 0.9.39. Catálogo de materiales Render por metadatos e ID, reutilizar recorrido de modelos, registro de assets y VirtualRows; cargar solo al confirmar, validar con codec, persistir con edit/autosave y liberar cargas nuevas al cancelar/fallar. No duplicar gestor de recursos ni modificar núcleo/renderer. Mantener límite de catálogo existente y no confundir DOM con VRAM. Ver docs/EDITOR_0940.md y docs/CONTINUITY_0940.md.

- Editor 0.9.41: construir nuevos actantes con descriptor mínimo del codec, sin serializar el árbol existente para desecharlo. Autosave puede transferir ownership de documentos detached al FIFO, sin mutaciones posteriores; API save por defecto conserva copia defensiva. No descartar escrituras ni omitir validación/presupuestos. Historial incremental sigue pendiente. Ver docs/EDITOR_0941.md y docs/CONTINUITY_0941.md.

- Editor 0.9.42: operador aprobó auditoría nativa 0.9.41. Escritura de preview RGBA por Blob con transporte binario existente, límite exacto de PREVIEW_SIZE²×4 bytes, claves y comprobación de dependencias conservadas. Mantener compatibilidad JSON anterior, cola, resolución y caché acotada; no introducir segundo servicio ni prometer zero-copy. Medir transporte por separado de captura GPU y tiempos físicos. Ver docs/EDITOR_0942.md y docs/CONTINUITY_0942.md.

- Editor 0.9.43: operador aprobó auditoría nativa 0.9.42. AudioSource/AudioListener authored en codec existente; clip por ID registrado, manifiesto derivado y catálogo virtualizado compartido. Leer/decodificar únicamente al reproducir desde gesto de usuario, con AudioSystem existente y límites de fuente/PCM por clip. No autoplay, cache PCM, segundo grafo de audio ni serializar buffers o voces. Liberar voces por el lifecycle existente; presupuesto acumulado/streaming y modo juego siguen pendientes. Leer docs/EDITOR_0943.md y docs/CONTINUITY_0943.md.

- Editor 0.9.44: Play/Pause/Stop inicial reutiliza codec v2, Engine/World/renderer/Clock; checkpoint detached y GUIDs, bloquear autoría/autosave/previews durante juego o pausa, esperar FIFO previo, no guardar mutaciones runtime. `simulationEnabled:false` en editor impide scripts y fixed systems/física; conservar presentación, frameSystems de autoría y animación. Cámara authored activa obligatoria. Stop restaura subtree, sin garantizar aislamiento de código arbitrario, assets globales o entidades externas. No vincular/ejecutar scripts importados implícitamente. Ver docs/EDITOR_0944.md y docs/CONTINUITY_0944.md.

- Editor 0.9.45: operador aprobó auditoría nativa 0.9.44. Rigidbody/Character Controller authored reutilizan Physics y codec v1/v2; persistir configuración validada, nunca estado temporal. Mantener GUIDs, FIFO, historial y Stop; no simular en edición. Solver local TRS admite solo contenedores identidad sin antecesores móviles, preflight de Play rechaza jerarquía no soportada. Limpiar referencias físicas destruidas al reemplazar escena sin eventos runtime. No introducir otro sistema ni ejecutar scripts implícitamente. Gate gameplayComponents pendiente de GPU física. Leer docs/EDITOR_0945.md y docs/CONTINUITY_0945.md.

- Editor 0.9.46: operador aprobó 0.9.45. Vínculo script authored `{enabled,asset}` por ID de JS registrado, sin serializar clases/instancias/entradas runtime. Catálogo/manifest/codec/FIFO/VirtualRows existentes; preparar solo clases de confianza registradas explícitamente por código, nunca evaluar assets importados. Stop limpia callbacks y entradas runtime, conserva checkpoint si falla y no reanuda sesión desmontada. Reset de registros por cambio de proyecto. Timers/listeners propios requieren cleanup explícito. No sandbox ni ejecución de JS de proyecto sin autorización de frontera de confianza. Gate scriptBindings pendiente nativo. Leer docs/EDITOR_0946.md y docs/CONTINUITY_0946.md.

- Editor 0.9.47: operador aprobó auditoría nativa 0.9.46. Sin leyenda de navegación en viewport (conservar controles y Ayuda), proyecto después del menú; fuente nativa responsive y labels arriba/izquierda, cursor default. HUD cuadrado reutiliza métricas reales existentes, no inventar valores ni introducir otro profiler. VirtualRows debe acotar scroll lógico al filtrar. Preview RGBA: lectura y escritura binarias, mantener compatibilidad JSON, claves, tamaño e invalidación. Sin cambios de núcleo, sin ejecución de scripts externos sin autorización específica; 0.9.47 nativa pendiente. Leer docs/EDITOR_0947.md y docs/CONTINUITY_0947.md.

- Editor 0.9.48: auditoría nativa 0.9.47 aprobada. START abre `/editor/` en 8918; conservar examples y npm start 8080. Fuente nativa responsive +10%, glow CSS sutil por tema, sin postprocesado adicional. Cursor ocultable desde Inspector y configuración mediante xePreferences, sin moverlo ni cambiar documento. Grilla XZ de celdas 1 m, AABB de mundo de selección siempre visible, sin volúmenes esféricos/frustum de selección; marcador pequeño para actantes sin malla, bounds conservadores de skin. Reutilizar math y geometría para límites. Auditar selección, manijas y cursor oculto por separado. Leer docs/EDITOR_0948.md y docs/CONTINUITY_0948.md. GPU 0.9.48 pendiente; no autorizar ejecución de JS externo por inferencia.

- Editor 0.9.49: auditoría nativa 0.9.48 aprobada (incluida caja de selección y ocultación de cursor). Viewport maximizado de 0.9.49 conservaba menú y footer; contrato sustituido por 0.9.50. HUD de estadísticas ocultable desde X/Ver/Configuración con preferencia única `stats`; opacidad en reposo .45, completa al hover/foco o táctil sin hover, usar `engine.frameTimeMs` en vez de Despachos, no agregar reloj ni profiler. Glow perceptible en texto y bordes mediante tokens CSS de cada tema, sin bloom de escena ni filtros globales. Leer docs/EDITOR_0949.md y docs/CONTINUITY_0949.md. GPU nativa 0.9.49 aprobada por el operador; JS externo sigue sujeto a autorización.

- Editor 0.9.50: maximización oculta menú y footer, toolbar accesible para restaurar. HUD compacto con X al lado del FPS, misma preferencia y reloj; footer legible sin métricas técnicas, diagnóstico permanece en auditoría. LOD automático de GLB rígidos authored con presupuesto existente, compartido por malla, no previews aislados ni animados; no reducir sombras por defecto. Auditoría `scenePerformance` bajo demanda, sin segundo profiler. Ver docs/EDITOR_0950.md y docs/CONTINUITY_0950.md; GPU nativa 0.9.50 pendiente.

- Editor 0.9.51: auditoría nativa 0.9.50 aprobada. HUD solicita timestamp-query cada 600 ms si visible y soportado, no interpretar null como cero. Auditoría de escena exige muestra GPU del frame de geometría, distingue errores y soporte, restaura ajustes; sólo bajo demanda detalla 10 lotes de mayor carga. Mantener un único profiler y algoritmo LOD, no alterar calidad sin medir. Ver docs/EDITOR_0951.md y docs/CONTINUITY_0951.md. GPU física 0.9.51 pendiente; scripts externos sin autorización, prefabs pendientes.

- Editor 0.9.52: auditoría nativa 0.9.51 aprobada. Prefabs iniciales independientes, `.prefab.json` codec nodos v1 sin GUIDs ni manifest propio, límite JSON 2 MiB, registry y transporte existentes; validar referencias al importar y codec completo al colocar, GUIDs nuevos, cursor, FIFO/Undo/Redo, no ejecutar scripts. No prometer enlace vivo ni propagación, no duplicar recursos, no agregar trabajo por frame. No cambiar LOD/sombras sin comparativa real de copias. Gate prefabTemplates pendiente nativo. Ver docs/EDITOR_0952.md y docs/CONTINUITY_0952.md.

- Editor 0.9.53: auditoría nativa 0.9.52 aprobada. Actualizar prefab explícitamente mediante actante authored, catálogo VirtualRows compartido, confirmación y FIFO de ProjectSession; escritura atómica de la plantilla existente por ID, 2 MiB, validar referencias, no cambiar escenas/registro/GUIDs/historial ni ejecutar scripts. No escribir si contenido idéntico. Instancias anteriores independientes. No mapear nodos por índice o nombre para actualizaciones vinculadas; diseñar IDs estables y política de overrides, autorización previa para cambios significativos del codec. Ver docs/EDITOR_0953.md y docs/CONTINUITY_0953.md. GPU nativa 0.9.53 pendiente.

- Editor/runtime 0.9.54: operador aprobó auditoría nativa 0.9.53 y **rechazó por ahora** ampliar codec para prefabs vinculados/overrides; dejar ese bloque hasta nueva autorización expresa. Conservar prefabs independientes, codec y ejecución de JS externo deshabilitada. AudioSystem controla PCM activo acumulado por identidad de AudioBuffer, usando presupuesto existente de ResourcePolicy, admisión antes de crear nodos y reemplazo seguro; no cache ni contador duplicado, no trabajo por frame. No confundir PCM lógico con RAM física/pico de decode. Ver docs/EDITOR_0954.md y docs/CONTINUITY_0954.md. GPU nativa 0.9.54 pendiente. START 8918, ZIP sin validation/.

- Editor/runtime 0.9.55: operador aprobó auditoría WebGPU nativa 0.9.54; audio específico del operador aún pendiente. Character Controller permite `playerInput` opcional, desactivado por defecto. Reutilizar Input/Physics/Clock y codec de gameplay, muestrear sólo en simulación fija y una vez por paso si hay opt-in activo; no añadir otro controlador/gestor/reloj ni procesar input de juego en edición. Ejes mundo LH; preservar API manual y estado transitorio excluido de escenas, limpiar teclas/solicitudes al perder foco/Stop. Gamepad estándar índice 0, teclado prioritario, salto por flanco. Prefabs vinculados/overrides siguen pospuestos sin autorización y JS externo no autorizado. Ver docs/EDITOR_0955.md y docs/CONTINUITY_0955.md. GPU física 0.9.55 pendiente. START 8918, ZIP sin validation/.

- Editor/runtime 0.9.56: auditoría nativa 0.9.55 aprobada dos veces. `character.cameraRelative` opcional requiere `playerInput:true`; usa cámara activa y ejes LH, conserva magnitud y API manual. Una conversión por paso fijo sólo si hay consumidor; sin nuevo controlador/manager ni cambios de renderer. Reutilizar codec y restauración de Stop. No retomar prefabs vinculados/overrides ni ejecutar JS externo sin autorización. Gate `cameraRelativeControls` aprobado por el operador en 0.9.56. Ver docs/EDITOR_0956.md y docs/CONTINUITY_0956.md. START 8918; ZIP sin validation/.

- Editor/runtime 0.9.57 (histórico; sustituido para cámaras nuevas por 0.9.58): auditoría nativa 0.9.56 aprobada. Cámara activa opt-in `followPlayer` y `followOffset` mundial desde el centro de la cápsula; un único personaje activo con `playerInput:true`. No elegir candidato por orden ni mover ancestros del jugador, cámaras físicas o matrices locales authored. Sin seguimiento en edición/pausa; Stop restaura configuración, target, TRS y GUID mediante checkpoint. Reutilizar `parentLocalDelta` en math (gizmos/autoría/cámara) y un solo loop. Sin referencias persistentes entre actantes, nuevos managers o GPU passes. Sin suavizado, obstáculos ni órbita por ahora. No retomar prefabs vinculados/overrides ni JS externo sin autorización. Ver docs/EDITOR_0957.md y docs/CONTINUITY_0957.md. Gate `cameraFollow` pendiente GPU nativa. START 8918, ZIP sin validation/.

- Editor/runtime 0.9.58: separar permanentemente Character Controller (`character`, movimiento IA/jugador) y Camera Controller (`cameraController`, posición/orientación de cámara). Target explícito por GUID de cualquier actante; no inferir jugador en cámaras nuevas. Conservar rama legacy sólo para cámaras anteriores sin Camera Controller. Reutilizar Input, Transform, Physics, codec, loop y renderer; preservar GUID y remapear referencias internas al copiar, sin resolver referencias externas por nombre ni añadir sistemas de prefabs vinculados. Cámara sólo en Play, estado runtime transitorio, Stop restaura. No retomar prefabs vinculados/overrides ni ejecución de JS externo sin autorización. Ver docs/EDITOR_0958.md y docs/CONTINUITY_0958.md. 838 Node, 254 sintaxis, DOM/virtual/assets código 0, gate cameraControllers pendiente GPU física. START 8918; ZIP sin validation/.

- Documentación de producto: README.md describe alcance real, capacidades por subsistema, arquitectura, requisitos, arranque, API, límites y objetivos; no se convierte en un historial de releases. CHANGELOG.md conserva modificaciones, resultados de auditoría y detalles históricos (sin duplicación literal innecesaria); ROADMAP_1_0.md expresa entregables pendientes y los checkpoints conservan contratos técnicos.
- Cámara en mundo abierto: consultar colliders físicos actuales (incluidos movimiento/disable/destrucción y tiles residentes), independientemente del LOD y frustum. Third Person/Orbit con colisión opcional: un SphereCast acotado, descartar candidatos lejanos y colliders de las jerarquías target/cámara antes del narrow phase. No cachear impactos obsoletos ni tratar tiles desconocidos como vacíos; retracción inmediata y recuperación gradual dentro de límites confirmados. Anclas de streaming físico conservan su propietario y política; no cargarlas desde otra caché de cámara. No prometer resolución de toda penetración inicial o CCD de la trayectoria. 0.9.58 validada nativamente por operador; 0.9.59 gate cameraCollision aprobado por operador. Ver docs/EDITOR_0959.md. No modificar prefabs vinculados/overrides ni ejecutar JS externo sin autorización.

- API pública: clase real `xactoraengine` en minúsculas. `new xactoraengine()` + `await init(canvas, options)` o `await xactoraengine.create(canvas, options)`; alias `Engine` sólo para compatibilidad. Entrada clásica opcional `src/xactoraengine.global.js` con `xactoraengineReady`, mismos ES Modules, sin otra implementación ni bundle. README con logo oficial existente y ejemplos de ambos métodos, sin historial de cambios. 0.9.60 pendiente de auditoría nativa; mantener START 8918, prefabs vinculados/overrides y ejecución de scripts externos pospuestos.

- 0.9.61: Input táctil opt-in `setTouchControls`; editor habilita en Play, limpia en Pause/Stop. Roles persistentes sólo durante el gesto, nunca se serializan. Cámara y personaje independientes, no duplicar Input/Physics ni bloquear gestos de la página fuera del canvas. Ver docs/EDITOR_0961.md. Próximo locomoción/animación; no retomar prefabs vinculados ni JS authored.

- Decisión del operador 0.9.62: posponer animaciones automáticas Idle/Walk/Run/Jump, Root Motion, IK, navegación/avoidance y prefabs vinculados/overrides. NPC (`npc`) es sólo marcador habilitable, no navegación ni cerebro IA; el movimiento manual del Character Controller se conserva y el input humano se excluye cuando NPC está activo. Camera Controller sigue independiente. Tags persistentes opcionales y consultas explícitas sin trabajo por frame. Scene Manager de runtime controla exclusivamente raíces cargadas mediante el codec existente; assets compartidos siguen bajo ownership del consumidor; sin evaluación de scripts authored. Pointer Lock requiere gesto explícito, se libera en Pause/Stop/dispose. Nuevo proyecto `<nombre>.xac` JSON en raíz; proyectos antiguos siguen con `project.json` hasta conversión explícita; no escribir dos manifiestos. Inspector de proyecto y menú contextual reutilizan acciones existentes. Diagnósticos en `editor/audits/`, rutas HTTP legacy redirigidas; conservar cobertura y atribuciones. Distribución monofichero minificada solicitada; no añadir herramienta de build externa hasta autorización explícita; no concatenar módulos ni dejar workers externos simulando un bundle autónomo. Ver docs/EDITOR_0962.md y docs/CONTINUITY_0962.md. Auditoría nativa 0.9.61 aprobada; 0.9.62 pendiente.

- Editor: las propiedades editables del proyecto se confirman al cambiar el campo y se autoguardan mediante la cola FIFO de `ProjectSession` y el mismo indicador de disco del resto de la autoría. No botones Guardar propiedades o Convertir en el Inspector; mantener lectura/escritura de manifiesto legacy sin migración automática. Menú contextual de actantes en cascada, con acciones reales, iconos de tema, teclado, posición acotada al viewport y protecciones de raíz/cursor/modelos. Copia/pega interna del proyecto mediante el codec existente, sin clipboard de sistema ni nuevos recursos duplicados. Ver docs/EDITOR_0963.md.

- Editor 0.9.64: botón + y rama Nuevo actante del menú contextual comparten una única definición de creación en cascada. No incluir Añadir componente ni Prefab en el menú contextual de jerarquía; conservar sus comandos existentes fuera de ese menú. Barra de Jerarquía: +, entrada de texto, lupa con opciones al extremo derecho; búsqueda configurable por nombre, tipo de componente, nombre de script authored (catálogo del proyecto), tags y GUID. Smart Search combina palabras sin exigir orden, ignora diacríticos; sin Smart Search usa subcadena literal sin distinguir mayúsculas. Preservar árbol virtualizado, ancestros, contador total, no escribir escenas o ejecutar scripts ni añadir trabajo de runtime por buscar. Ver docs/EDITOR_0964.md.


- Editor: los filtros de Jerarquía se presentan como overlay sobre el árbol sin alterar su tamaño ni su scroll; + y menú contextual comparten creación, expandir/contraer aplica recursivamente a la rama authored seleccionada sin modificar escena ni historial; el filtro abre ramas temporalmente y no cambia su estado de colapso. Todos los checkbox de autoría y diagnósticos reutilizan `editor/switch.css`, conservan semántica nativa, teclado, disabled y alto contraste. No introducir otra implementación. Revisar contratos de autoría, código eliminado y grafo de imports antes de cada incremento. Ver docs/EDITOR_0965.md.


## Prioridad vigente del operador — materiales 0.9.66

- Networking, servidor headless/autoritativo y Pixel Streaming quedan en standby; no iniciar cambios de arquitectura de red.
- Al importar GLB conservar GUID/UUID/ID authored de material en `.mat` JSON; glTF 2.0 no exige GUID. Reutilizar ID de registro si es un UUID válido y libre, si no mantener el identificador fuente y asignar registro único; no fusionar silenciosamente materiales distintos. Si falta, usar el ID persistente del registro. Mantener el material compartido y los descriptores indexados.
- Conservar propiedades glTF, defaults, mapas ausentes, extensiones y extras, UV, sampler, canales y espacio de color como datos de procedencia; PBR activo separado y editable con autoguardado existente. No confundir metadatos conservados con efectos de shader soportados ni duplicarlos en el manifest derivado de escena. No descartar metadatos al editar. Importaciones anteriores no se migran automáticamente. Ver docs/EDITOR_0966.md.

## Contrato materiales 0.9.67
- `.mat` JSON es única autoridad de material; `.xac` identidad/ruta y escena manifest derivado. Leer .mat por ID al abrir, escribir sólo si difiere, actualizar recurso residente; no reescribir escenas cerradas por cada edición. Reimportar GLB explícitamente restablece valores conservando identidad compatible. Texturas y mallas con ID persistente.
- Nuevos efectos limitados a Specular y Specular Glossiness; preservar metadata de otras extensiones. No construir otro sistema de materiales ni otro renderer. Build de juego, unificación/minificación de scene.json y networking/servidores/Pixel Streaming en standby.

## Inspector de materiales 0.9.73
- Mostrar la imagen del asset asignado a cada slot y el color de los factores base, especular y emisivo. Reutilizar la ruta raster y caché existente de Assets, sin persistir miniaturas adicionales ni crear una textura WebGPU para el control. No modificar valores HDR/lineales al representarlos en SDR. Mantener selección virtualizada, autoguardado y KTX2 sin preview raster mientras no exista decoder autorizado. Ver EDITOR_0973.md.

- Editor 0.9.78: guardar posición y rotación de la cámara de autoría por escena en `editorViewport` (metros y radianes Euler XYZ LH). Es metadata, no actante, checkpoint de gameplay ni historial. Mantener una cola de escritura FIFO y escritor atómico; no serializar escena en cliente ni resolver recetas/recursos para un cambio exclusivamente de vista. Persistir al terminar gesto o tras 250 ms de rueda, y conservar vista al cambiar/abrir escenas. Escenas legacy sin campo usan vista inicial. Ver `docs/EDITOR_0978.md`.

- Editor 0.9.114: operador solicita centralizar las pruebas temporales de Unified Update, GPU y Worker en el laboratorio existente, una acción principal, progreso y un informe descargable. Pruebas especializadas solo avanzadas; no duplicar algoritmos ni cambiar núcleo por organizar diagnósticos. Ver EDITOR_09114.md.

- Evidencia 0.9.115 (no nueva autorización): rueda de autoría no depende de preview activo, conserva metadata-only y cámara temporal separada; no modificar mecanismos de guardado ni de captura. Auditoría de dependencias encuentra movimiento relativo a cámara ligado a presentación; P1–P2 detenidos ante anomalía, propuesta de ownership fijo de cámara de gameplay pendiente de autorización. Ver EDITOR_09115.md. No activar Worker general ni exigir repetir informes físicos de 0.9.114.

## 0.9.116 — cámara de gameplay

- Operador confirmó auditorías nativas 0.9.115 y autorizó al agente a ejecutar la corrección propuesta si la evidencia era suficiente. La cámara de gameplay pasa al final del paso fijo; la presentación no modifica Transform autoritativo, estado de controles ni input. Movimiento relativo lee la última vista completa; un paso fijo de latencia causal, no otro reloj ni otro controlador. El vuelo usa la interpolación TRS existente cuando está habilitada. El seguimiento visual de un target interpolado usa el mismo solver de pose en modo no mutante; las comprobaciones de colisión visual pueden añadir trabajo. La escala temporal de simulación rige el controlador de gameplay. La cámara de autoría permanece independiente. Ver EDITOR_09116.md; no constituye autorización de integración Worker completa ni cambios de formato.

## 0.9.117 — escena authored en Worker (experimental)

- Operador confirmó la 0.9.116 y autorizó continuar la integración progresiva, exclusivamente en núcleo. P2 inicia con una escena v2 acotada sin recursos gráficos, mediante el codec y SceneManager existentes; scripts sólo de confianza registrados explícitamente, no sandbox. No modificar formato de proyecto ni activar multihilo general. Decisión técnica de esta candidata: rechazar escenas incompatibles en vez de simular parcialmente, restringir estructura fija y mantener snapshots pull. Cierre ordenado optativo, disposición inmediata para errores. Una cuarta etapa en Unified Update, no nueva interfaz. Ver EDITOR_09117.md; no constituye autorización general de cambios de arquitectura/tecnología.

- 0.9.118: proyección visual rígida experimental por GUID con recursos del renderer, reutilización del codec y World visual existente; autoridad del Worker conserva gameplay, no recursos GPU ni otro Clock. Ver `EDITOR_09118.md`; no implica aprobación de Play/export multihilo general.


- 0.9.119 confirmada por operador con informe completo de Unified Update, incluida reconstrucción GLB en Worker real del navegador (61 capturas, error de pose/accesorio/tiempo 0). 0.9.120 extiende experimentalmente el mismo snapshot para paletas y reutiliza SkinningManager sin segundo Animator. No constituye autorización de Play/export automático ni cambio de formato de escena. Ver EDITOR_09120.md.

- 0.9.121 confirmada por operador en navegador mediante Unified Update completo (identidad 2/2, error 0, skinning físico PASS); la suite Editor DOM aislada se completó después sin cambios en la base. 0.9.122 reutiliza receta de instanciación y reproducción de clips para cargar GLB nativos authored en Worker sin plantilla gráfica. Un descriptor lógico explícito por asset, raíz GUID y claves de procedencia; no modifica formato persistente ni activa multihilo por defecto. Decisión técnica conservadora: rechazar manifest gráfico, morph, streaming y clips retargeted en esa modalidad; binding remoto authored e interpolación pendientes. Ver EDITOR_09122.md. No constituye autorización de nuevas dependencias o reescrituras.

- 0.9.122 confirmada por operador con Unified Update completo: authored tres modelos, 37 Actantes, 61 capturas, error de matrices y poses cero. 0.9.123 añade proyección compacta GLB mediante recursos existentes y protocolo optativo de matrices locales de descendientes, evitando invertir matrices singulares. No altera formato persistente, Clock ni autorización de Play/export general. Ver EDITOR_09123.md.

- 0.9.123 confirmada por operador (Unified Update completo, diez readbacks WebGPU de GLB authored, error de vértice máximo 2,3841858e-7). Operador autorizó agrupar cambios compatibles y auditorías internas en una única entrega. 0.9.124 añade opt-in para MorphState remoto, input procesado e interpolación rígida en el productor, no otro Clock. Decisión conservadora: preservar snapshots exactos y rechazar interpolación de rigs hasta disponer de contrato coherente de poses y discontinuidades. No habilitar automáticamente ni alterar formato persistente. Ver EDITOR_09124.md.

- 0.9.128 aprobada por operador; autorización explícita de Play en viewport o pestaña con un único motor y separación de permisos. 0.9.129 reutiliza empaquetador/runtime de exportación con origen temporal de sólo lectura, mantiene depuración registrada y añade Worker optativo para paquetes sin scripts authored; no autoriza reescritura de JS, dependencias o retirada automática de ejecución convencional. Ver EDITOR_09129.md.

- 0.9.129: operador informó fallo de Play multihilo `Scene: headless scene requires v2 identities and no resource manifest`. 0.9.130 separa manifiesto derivado en el runtime del paquete tras cargar los recursos; no relaja validación headless, no cambia escenas persistentes ni permisos. Foco explícito condicionado a activación de usuario. Ver EDITOR_09130.md.

- 0.9.130: operador confirmó funcionamiento de Play convencional y Worker y solicitó eliminar técnicas obsoletas, completar multihilo y medir rendimiento. 0.9.131 retira prohibición general de scripts Worker; reutiliza registro de módulos de confianza y adapta sólo cabecera estándar en copia de exportación, sin modificar fuentes. Conserva aislamiento, validación de topología y ejecución convencional necesaria para capacidades aún no soportadas. Ver EDITOR_09131.md. No constituye certificación de paridad universal, autorización de parser/compilador general o retirada destructiva de funcionalidades.

- 0.9.132: conflicto de creación de proyecto no sobrescribe carpeta ni abre automáticamente. El formulario propone Abrir con ruta devuelta por el servidor; el manifiesto sigue sujeto a validación. La ruta relativa se rechaza antes del envío según convención del servidor.

- 0.9.133 (candidata, no aprobación física): transporte optativo de estado audio authored exacto por GUID separado de imágenes; AudioSystem/ProjectResources existentes, invalidación de voz, cancelación de playback del consumidor y liberación. No cambia contrato público de Script ni se quita guard topológico. Ver EDITOR_09133.md.


## 0.9.147 — consolidación del multihilo

Operador aprobó continuar desde .146, pidió destacar multihilo en README y eliminar técnicas obsoletas sin conservar código por eventual rollback. Se retira el protocolo authored fijo y variantes redundantes de matrices/audio; no se retiran funcionalidades activas, formatos persistentes ni ejecución local útil. Un solo layout revisionado y retirada GPU segura; sin cambios de Clock o planificador. Candidata, pendiente aceptación física; ver EDITOR_09147.md.


## 0.9.148 — Único runtime de juego

El operador autoriza expresamente erradicar el modo convencional en motor, editor y exportación: multihilo es el nuevo estándar, no una opción. No mantener fallback local ni selección adaptativa Main/Worker. Preservar autoría, recursos GPU exclusivos de main y pruebas diferenciales aisladas; no confundirlas con gameplay. Paquetes anteriores requieren reexportación. Ver EDITOR_09148.md.


## 0.9.149 — mejoras de viewport

El operador solicita que iconos gobiernen cursor, que estadísticas incluyan memoria GPU/heap, se puedan mover y reducir con doble clic, que Play agrupe sus controles y selector de destino con tilde y que el diagnóstico sea flotante no modal. Se eliminan los controles manuales de cola del diagnóstico, no sus métricas ni las pruebas centralizadas. Ver EDITOR_09149.md.


## 0.9.152 — Espacio Scripts

El operador pide un IDE similar a VS Code, árbol del proyecto, asistencia inteligente sobre funciones/propiedades/parámetros del motor, autocorrección y concentración de la implementación específica en un único archivo dentro de editor. Escena, Scripts y Configuración deben desactivarse mutuamente. Se implementa asistencia léxica nativa y comprobación sintáctica Node, sin dependencia ni ejecución de código para analizarlo. Se conserva el estado authored del proyecto al suspenderlo; no constituye paridad con un servidor de lenguaje completo. Ver EDITOR_09152.md.

## 0.9.153 — Legibilidad y menú por espacio

El operador solicita código con colores de sintaxis, sin glow ni bloom en texto del editor de scripts y explorador, iconos de archivo y autocompletado, y menú principal adaptado al espacio activo. Retirar toolbar duplicada de Scripts, conservar acciones desde el menú y atajos. Los estilos globales de Escena se preservan. Ver EDITOR_09153.md.

## 0.9.154 — Editor multilenguaje y delimitadores

El operador solicita resaltar llaves como VS Code y permitir edición de JSON, HTML y CSS con errores señalados en el código. Se amplía el mismo editor y servicio de archivos; análisis automático acotado sin ejecutar contenido. Los manifiestos y documentos managed siguen protegidos. Ver EDITOR_09154.md.


## 0.9.159 — Native Texture Pipeline

Operador autoriza fase 1: fuentes nativas intactas; residencia limitada por hardware y restaurable, generación GPU, miniaturas directas, límite efectivo WebGPU. Prohíbe codificación Basis CPU/WASM en importación en vivo. Evaluación BC1/BC4/BC7 nativa sólo como diseño, sin codec ni dependencia nueva. Fase paginada/virtual posterior. Ver TEXTURES_09159.md.

## 0.9.257 — Destino de Play

El operador solicita pestaña del mismo navegador, no ventana popup. Se conserva una instancia independiente de juego, origen de solo lectura y empaquetado compartido con exportación. Vista rápida en mismo motor sigue pospuesta.
