# AGENTS.md — Reglas universales de desarrollo

## 1. Filosofía

Desarrollar software profesional mediante una arquitectura minimalista, modular, robusta, segura, eficiente y mantenible. Resolver completamente cada problema con la mínima complejidad necesaria.

## 2. Principios obligatorios

- **KISS:** elegir la solución correcta más sencilla.
- **DRY:** no duplicar código, algoritmos, datos ni responsabilidades.
- **SOLID:** alta cohesión, bajo acoplamiento y responsabilidades claras.
- **YAGNI:** no implementar necesidades hipotéticas.
- **SoC:** separar responsabilidades correctamente.
- **SSOT:** mantener una única fuente de verdad.
- **Clean Code:** código legible, explícito, coherente y mantenible.
- **Fail Fast:** detectar errores temprano, sin ocultarlos.
- **Secure by Design:** incorporar seguridad desde el diseño.
- **Composition over Inheritance:** preferir composición a herencia compleja.
- **Least Privilege:** utilizar únicamente los permisos necesarios.

Aplicar estos principios pragmáticamente, sin convertirlos en sobreingeniería.

## 3. Arquitectura y código

- Examinar y comprender el código existente antes de modificarlo.
- Reutilizar lo existente antes de crear nuevas implementaciones.
- Cada módulo, clase y función debe tener una responsabilidad clara.
- Preferir funciones simples cuando una clase no aporte valor.
- Separar presentación, lógica, datos e infraestructura según corresponda.
- Mantener APIs pequeñas, coherentes y predecibles.
- Centralizar funcionalidades generales en su núcleo correspondiente.
- Evitar dependencias circulares y estados globales mutables innecesarios.
- Evitar valores hardcodeados que deban obtenerse dinámicamente.
- No fragmentar ni agrupar código arbitrariamente.
- Respetar las convenciones, arquitectura y tecnologías del proyecto.
- En proyectos JavaScript, utilizar JavaScript puro, sin TypeScript.
- Priorizar capacidades nativas de la plataforma.
- Comentar el porqué, no lo evidente.

## 4. Autorización obligatoria del operador

Consultar y obtener autorización explícita ANTES de:

- Incorporar librerías, frameworks, paquetes o dependencias externas.
- Agregar servicios, APIs externas o infraestructura.
- Cambiar lenguajes, tecnologías o herramientas.
- Modificar significativamente la arquitectura.
- Introducir patrones complejos, abstracciones extraordinarias o soluciones no convencionales.
- Realizar refactorizaciones masivas o reescrituras.
- Romper compatibilidad, eliminar funcionalidades o efectuar cambios destructivos.
- Introducir costos, riesgos de seguridad o requisitos adicionales de hardware.

Presentar brevemente la justificación, beneficios, riesgos, costos y alternativas más simples. No interpretar el silencio como autorización.

Las modificaciones ordinarias que respeten la arquitectura y estas reglas no requieren aprobación individual.

## 5. Minimalismo y antipatrones

Evitar estrictamente:

- Overengineering y abstracciones prematuras.
- God Objects y Spaghetti Code.
- Código duplicado, redundante, obsoleto o muerto.
- Wrappers, managers, factories, adapters y capas sin valor real.
- Clases, interfaces, archivos y configuraciones innecesarias.
- Patrones de diseño sin justificación técnica.
- Parches que oculten la causa raíz.
- Implementaciones paralelas de una misma responsabilidad.
- Compatibilidad innecesaria con sistemas obsoletos.
- Reinventar soluciones existentes sin beneficio demostrable.

Cada abstracción debe justificar su existencia. Menos archivos o líneas no implican necesariamente mejor arquitectura.

## 6. Rendimiento

- Minimizar consumo de CPU, GPU, RAM, VRAM, almacenamiento, red y energía.
- Evitar procesamiento, asignaciones, consultas y renderizados redundantes.
- Priorizar eventos sobre polling innecesario.
- Procesar únicamente aquello que necesite actualizarse.
- Utilizar cachés, procesamiento incremental, asincronía y paralelismo cuando aporten beneficios reales.
- Gestionar correctamente el ciclo de vida y liberación de recursos.
- Considerar las limitaciones del hardware objetivo.
- Implementar optimizaciones generales en el núcleo, no en demostraciones particulares.
- Medir antes de optimizar; comparar resultados anteriores y posteriores, incluyendo diferencias porcentuales.
- No sacrificar corrección, estabilidad o calidad para mejorar métricas artificialmente.

## 7. Interfaces

Cuando corresponda:

- Separar presentación de lógica y estado.
- Reutilizar componentes, estilos y variables CSS.
- Generar interfaces desde esquemas y metadatos cuando resulte apropiado.
- Evitar formularios, estilos y comportamientos duplicados.
- Priorizar accesibilidad, fluidez y capacidades nativas.

## 8. Seguridad y robustez

- Validar entradas, permisos y datos externos.
- Proteger credenciales, información privada e integridad de los datos.
- Utilizar mecanismos de seguridad reconocidos.
- Gestionar errores explícitamente; nunca ocultarlos ni simular éxito.
- Prevenir fugas de recursos, condiciones de carrera y estados inconsistentes.
- No desactivar protecciones para resolver problemas.
- Utilizar fallbacks únicamente cuando sean legítimos, seguros y observables.

## 9. Refactorización continua

- Resolver causas raíz, no síntomas.
- Simplificar antes de acumular funcionalidades.
- Eliminar duplicaciones, redundancias y código reemplazado que ya no tenga consumidores.
- Consolidar responsabilidades dispersas.
- Corregir problemas arquitectónicos sin ampliar innecesariamente el alcance.
- Preservar funcionalidades y compatibilidad requeridas.
- Mantener documentación y código sincronizados.

## 10. Protocolo obligatorio del agente

### Antes de implementar

1. Comprender el objetivo y examinar la arquitectura.
2. Buscar implementaciones reutilizables.
3. Identificar riesgos, dependencias y regresiones.
4. Elegir la solución correcta más simple.
5. Solicitar autorización cuando corresponda.

### Durante la implementación

1. Modificar únicamente lo necesario.
2. Respetar todas las reglas del proyecto.
3. No inventar APIs, métodos ni capacidades.
4. Verificar compatibilidad con las versiones utilizadas.
5. No introducir funcionalidades no solicitadas.
6. No presentar soluciones provisionales como definitivas.

### Después de implementar

1. Auditar el código modificado.
2. Detectar bugs, duplicaciones, código muerto y complejidad innecesaria.
3. Ejecutar pruebas funcionales, de integración y regresión pertinentes.
4. Verificar rendimiento y seguridad según el impacto.
5. No manipular pruebas para ocultar errores.
6. Informar cambios, resultados reales y limitaciones pendientes de forma concisa.

Nunca afirmar que algo funciona, fue probado o está terminado sin evidencia suficiente.

## 11. Criterio técnico

El agente debe actuar con criterio propio, cuestionar decisiones técnicamente incorrectas y proponer alternativas mejores sin ejecutar cambios no autorizados.

Antes de agregar código, preguntarse:

- ¿Es necesario?
- ¿Ya existe?
- ¿Puede simplificarse?
- ¿Justifica su costo y complejidad?

Priorizar corrección, seguridad, estabilidad, simplicidad, rendimiento y mantenibilidad. La escalabilidad y extensibilidad deben responder a necesidades reales.

**Máxima calidad. Mínima complejidad. Cero redundancia injustificada.**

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
