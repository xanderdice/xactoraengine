# Reglas obligatorias de desarrollo del motor

Consultar también [decisiones y contratos históricos del proyecto](PROJECT_DECISIONS_HISTORY.md) y los checkpoints vigentes; los contratos históricos no sustituyen decisiones posteriores del operador. AGENTS.md es de edición exclusiva del usuario.

`../AGENTS.md` es la norma universal principal, incluyendo autorización previa explícita del operador. Este archivo complementa esas reglas con contratos específicos del motor; no las sustituye. Se aplica a TODO el repositorio: núcleo, editor, JavaScript, WGSL, HTML, CSS, herramientas offline, demos, pruebas y contribuciones de agentes de IA. La versión no indica porcentaje de avance. El objetivo es un motor JavaScript/WebGPU de alta calidad visual, mantenible, simple y con buen rendimiento real en móviles de gama baja; escalable a gama media, alta y escritorio.

## 0. Filosofía obligatoria: KISS + DRY + SOLID pragmático + YAGNI + Performance First

- KISS: la solución más simple que cumple el contrato, con nombres claros y código legible. No minificar manualmente.
- DRY: una fuente de verdad por responsabilidad, algoritmo, esquema y límite; compartir mediante funciones existentes. No unificar contratos que solo se parecen.
- SOLID pragmático y separación de responsabilidades: clases cohesivas, composición antes que herencia, dependencias explícitas. Evitar God Objects; no crear clases, managers, capas o wrappers sin necesidad demostrada.
- YAGNI: no anticipar funcionalidades, extensiones o abstracciones especulativas. Simplificar antes de ampliar; no introducir frameworks por comodidad.
- Performance First: presupuestos y costes reales, sin trabajo o memoria por frame para funciones inactivas. No confundir legibilidad con tamaño minificado ni tamaño con rendimiento.
- Editor: UI consume World/Transform/recursos/gizmos/codecs del motor, sin segundo ECS ni renderer. Inspector generado por contrato y tipos; menús/toolbar/atajos comparten comandos. HTML semántico, estilos en una hoja con tokens/temas acotados y sin capas visuales costosas. Preferencias locales versionadas independientes de escena. `settings`, `viewport`, `scripteditor` como capas; pausar viewport cuando no se usa. Auditar antes de ampliar.
- En cada entrega revisar redundancias, ownership, código muerto, dependencias, complejidad y costes; documentar problemas no resueltos y pruebas. Una auditoría estática no certifica toda la arquitectura.

## 1. Arquitectura y simplicidad

- JavaScript ES Modules y WGSL nativo. Sin TypeScript, runtime de otro motor ni dependencias nuevas sin autorización explícita del operador, necesidad demostrada y licencia revisada.
- Antes de programar, localizar el propietario de la responsabilidad, su API, pruebas, invalidación, presupuesto y ciclo de vida. Extender o reutilizar el sistema existente antes de crear otro.
- Una responsabilidad por sistema, una fuente de verdad por dato; composición sobre herencia. No crear wrappers pasantes, managers vacíos, cadenas de adaptadores, frameworks especulativos ni variantes duplicadas del mismo algoritmo. Se permiten managers, módulos y shaders nuevos cuando su responsabilidad real, coste y pruebas los justifican.
- No fusionar contratos diferentes solo porque su código se parece. Física y visibilidad tienen calendarios, anclas y condiciones de seguridad diferentes. No sacrificar precisión, determinismo, cancelación o ownership para reducir líneas.
- Toda optimización general vive en `src/`. Mountain, City, Lighting y Character son consumidores y fixtures, nunca el lugar de la solución. Los assets arbitrarios deben beneficiarse del mismo núcleo. Las herramientas de autoría, el editor, los diagnósticos de prueba y los ejemplos quedan fuera del camino caliente.
- Código legible: nombres representativos, funciones con propósito concreto, bloques claros, comentarios del porqué y contratos, no narración obvia. No comprimir funciones en una línea para presumir menor tamaño. No reformatear todo el repositorio si dificulta revisar cambios reales.
- No duplicar flags, estados o cachés de manera incoherente. Las modificaciones usan setters e invalidación existentes. Cambios de layout CPU/WGSL deben documentar campos, unidades, alineación, valores válidos, consumidores y compatibilidad.
- Preservar API pública y comportamiento validado. Documentar correcciones incompatibles puntuales y migración si corresponde. No eliminar código por una búsqueda textual sin considerar exportaciones, workers, callbacks, reflexión y herramientas.

## 2. Rendimiento desde el núcleo

- `.mat` es autoridad; el manifest de escena y la receta residente excluyen procedencia GLB voluminosa. Leer procedencia al inspeccionarla y preservarla en disco durante edición. No replicar documentos completos en caches ni leer disco por frame. Compactar backing de textura sin pérdida sólo cuando la política y el formato lo permitan; retener datos CPU requeridos por física, LOD, streaming o restauración. Diagnósticos de memoria bajo demanda, sin sumar categorías solapadas ni prometer un límite de heap físico.

- Priorizar el cuello de botella medido: CPU, GPU, ancho de banda, RAM, VRAM, carga/IO y temperatura. No trasladar un problema de GPU a CPU o viceversa sin medir el coste total.
- Hot paths: evitar asignaciones por entidad/píxel/frame, recorrer datos contiguos, TypedArrays y pools cuando aporten valor. No introducir caches sin límites, dueños e invalidación explícita.
- GPU: batching e instancing, LOD/HLOD e impostores conservadores, culling, uploads parciales y reutilización de recursos. Nada de lectura bloqueante GPU en el loop. Efectos inactivos omiten trabajo y no retienen recursos exclusivos sin motivo. Las sombras, GI, física y animación lógica no dependen exclusivamente de la visibilidad de cámara.
- No hardcodear distancias o presupuesto según una demo. Usar el tamaño proyectado, bounds, farClip, shadowDistance, capacidad del adaptador y los presupuestos centrales cuando corresponda. Histeresis y transiciones graduales evitan thrashing. Los límites de seguridad explícitos y escalables son válidos.
- `ResourcePolicy` decide presupuestos; `Resources` contabiliza y libera asignaciones GPU propias; `TextureManager` gestiona identidad, propietarios, mips, backing y reemplazos de texturas. No implementar otra caché de texturas en cada importador. Preparar y validar antes de publicar recursos; rollback y cancelación al fallar o destruir.
- Reusar el reloj del motor; separar presentación, simulación fija y trabajo cooperativo. No añadir procesamiento por frame para una tarea de carga o autoría. Toda reserva de entrada concurrente debe tener propietario, límite central y liberación en finally; no confundir bytes fuente con memoria decodificada o física. La admisión decodificada cuenta asignaciones explícitas acumuladas y tiene su propio presupuesto central; no es un límite de RAM física. Documentar qué ocurre en dispositivo perdido, pausa, cancelación y disposición.

- Audio: una voz activa por entidad, límites de voces decididos por ResourcePolicy; buses y conexiones propiedad de AudioSystem, creados al usarse y desconectados al liberar. La admisión de PCM activo cuenta buffers únicos, no voces, deriva el total de las voces existentes y utiliza el presupuesto central; no duplicar validación en el editor. No confundir PCM activo con memoria física o pico de decode. No añadir un segundo mixer ni medir coste Web Audio con mocks.

- Entrada: un propietario de estado crudo, perezoso y basado en eventos; polling de gamepad solo solicitado por el consumidor. No duplicar estado en nuevos juegos, no introducir procesamiento por frame ni interceptar interfaz externa. Limpiar captura, teclas y escuchas al perder foco/disponer según contrato.

## 3. Calidad visual escalable (no promesa de FPS)

- Gama baja: aspirar a 30 FPS sostenidos en una escena representativa (33,33 ms por frame), priorizar resolución y efectos acordes al presupuesto, evitar overdraw y picos. Mantener silueta, materiales, iluminación, animación y legibilidad; no sustituir calidad por artefactos visibles.
- Gama media: aspirar a 60 FPS si el dispositivo lo permite (16,67 ms); aumentar resolución, detalle y sombras mediante los mecanismos adaptativos existentes.
- Gama alta/escritorio: 60 FPS o más según carga; usar recursos disponibles para calidad. Evitar que el perfil alto cree un segundo motor paralelo. El mismo contrato PBR/HDR, materiales, luces, simulación y gameplay en todos los perfiles.
- `navigator.deviceMemory` es una pista aproximada, no VRAM disponible; no asumir soporte WebGPU o formatos comprimidos. Detectar capacidades reales, respetar device.limits y fallbacks. Validar BC/ETC2/ASTC según adaptador; no anunciar Basis listo si no existe transcodificador funcional.
- La calidad adaptativa debe ser estable, reversible y observable. Los efectos costosos opcionales necesitan comparación visual y de rendimiento, y fallback digno en gama baja. Medir coste cuando se activan y cuando se desactivan.
- La RTX 5060 Laptop no sustituye un móvil real. Para certificar móvil: registrar dispositivo, browser, resolución, perfil, escena, calentamiento, duración, cadencia/P95/P99, memoria propia y temperatura/thermal throttling cuando esté disponible. No garantizar FPS en todos los dispositivos.

## 4. Puertas de aceptación por cambio

1. Identificar el problema, la responsabilidad existente y las alternativas; preferir el cambio mínimo correcto. Si no hay beneficio o necesidad real, no agregar código.
2. Revisar diff por duplicación semántica, código muerto, rutas alternativas, errores, ownership, cancelación y trabajo por frame. No inventar abstracciones preventivas. Mantener ABI y contratos o justificar cambios.
3. Ejecutar `npm test` y `npm run check`. Añadir pruebas de regresión para el problema real, incluyendo casos de error, límites, liberación y repetición cuando correspondan. No modificar tolerancias para aprobar. Un mock no valida WGSL ni rendimiento GPU.
4. Ejecutar en GPU nativa las auditorías relevantes y Run All con cámara/escena/estado comparables; verificar HDR o referencia visual, draws, dispatches, uploads, bytes, recursos y restauración. Un fallo conocido experimental se reporta separado, jamás se oculta; cualquier fallo nuevo bloquea promoción.
   Las pruebas físicas solicitadas al operador, incluida la comparación A/B, se ejecutan desde Unified Update Lab con una sola acción y un único JSON. Las herramientas CLI quedan sólo para verificación interna; no exigir comandos ni informes físicos separados.
5. Medir antes/después con calentamiento, igual hardware, resolución, escena, cámara, configuración y carga; reportar unidades, muestras y P50/P95/P99 cuando existan. Distinguir pruebas aisladas de sesiones independientes; no atribuir a código variaciones entre sesiones. Informar porcentaje de mejora/coste solo con base explícita. Memoria lógica GPU no equivale a VRAM física, reducción de código no equivale a FPS y cero bytes/draws adicionales no significa cero coste shader.
6. Medir tamaño de `src/**/*.js` y suma de gzip9 por archivo separados de docs, tests y assets. Reportar archivos/manager/pipeline nuevos y por qué son necesarios. No imponer un límite artificial de bytes que incentive ofuscación.
7. Mantener README, CHANGELOG, roadmap vigente y registro de auditoría. Entregar ZIP completo, pruebas, métricas verificadas, límites y pasos de reproducción. No declarar estable lo no validado en el hardware objetivo.

## 5. Política de cierre

La estabilización (A) es transversal y tiene prioridad ante deuda técnica o regresiones. No ampliar alcance visual mientras se resuelve un bloqueante. Congelar API básica tras los gates y resolver o aislar explícitamente experimentos. La prueba sostenida de escritorio y móvil, la memoria bajo presión y el juego mínimo son condiciones de publicación, no pendientes decorativos. Las siguientes funcionalidades deben cubrir el mínimo útil de 1.0, sin perseguir indefinidamente efectos avanzados. Path Tracing Baker permanece pospuesto. Ver `ROADMAP_1_0.md` y `RUNTIME_091.md` para alcance y evidencia actual.

## 6. Contrato espacial obligatorio

Seguir `COORDINATES.md`: mundo LH, +X derecha, +Y arriba, +Z frente, metros. Fronteras GLB y Web Audio explícitas; vista GPU privada -Z. No añadir conversiones redundantes, duplicar matrices ni crear una segunda convención seleccionable. Mantener las pruebas de orientación y versionar formatos espaciales incompatibles.

## 7. Escenas y prefabs

`SCENES_093.md`: formato de autoría versionado LH, registro de assets provisto por consumidor, validación de propietario en Renderer, sin copias de buffers. No guardar estado interno de sistemas ni inventar codecs implícitos; componentes nuevos requieren contrato, roundtrip, error y liberación comprobados. No crear otro World para editar o cargar ni añadir trabajo al loop.

## 8. Autoría visual

El editor reside en `editor/` y es consumidor del núcleo. Selección y estado UI son de autoría; el árbol real permanece en World. Reutilizar Entity/Transform y el formato de escenas; no hacer un segundo árbol editable ni un renderer de juego alternativo. Guardar/cargar valida antes de destruir, limita entradas y conserva assets compartidos. No convertir optimizaciones de autoría en trabajo del loop. Ver `EDITOR_094.md`.

## 9. Gizmos y editor profesional

Seguir `EDITOR_095.md`. Native gizmos deben ser herramientas opcionales reutilizables del motor, no entidades auxiliares o un renderer duplicado. Cero pipeline/buffer/scan de gizmos por defecto; una pasada explícita al habilitarlos, presupuestos acotados, restauración y ownership. Editor en `editor/`, jerarquía real de World, `viewport` con panelentity/panelvieport/panelatributes redimensionables y `scripteditor` como capa independiente. Estética Unity, RMB+WASD estilo Unreal, escena v2 por IDs similar a PlayCanvas sin incompatibilidad silenciosa. Inspector obtiene esquema/enum/tipo real del núcleo, no lista rígida duplicada; cambios de componente se validan por el codec. Nuevos tipos deben registrar contrato de autoría antes de guardar. No ejecutar texto de scripts importados automáticamente. Bloque F sigue pendiente; no desplazarlo indefinidamente por nuevas herramientas.

- Servidor de desarrollo: conservar URL canónica con barra final para directorios y query string; comprobar CSS, módulos y tipos MIME con HTTP real, no duplicar rutas de assets ni fijar el puerto en el HTML.

## Proyectos locales (0.9.9)

Usar `EditorProjects` en el servidor y `ProjectSession` en el editor. No exponer filesystem general, rutas fuera de assets/scenes, ni ejecutar scripts automáticamente. Configuración global separada de proyecto y runtime. No agregar lógica de autoría al loop del motor; reutilizar el codec ECS y los recursos existentes. Ver `EDITOR_099.md`.

## Assets de autoría (0.9.10)

El proyecto posee las referencias persistentes; el renderer y sus importadores poseen los recursos GPU. `ProjectResources` adapta el codec existente y respeta el ciclo de vida. No duplicar el loader GLB, ni registrar rutas absolutas en escenas, ni asumir que importar un archivo lo convierte en recurso válido. Ver `EDITOR_0910.md` para contratos y limitaciones.

## Entrada pública del runtime

La clase canónica es `xactoraengine`; las aplicaciones pueden usar ES Modules o la entrada clásica opcional `src/xactoraengine.global.js`. Ambas deben compartir identidad de clase, código, workers e inicialización asíncrona; conservar `Engine` sólo como alias de importación compatible. No generar otro motor ni cargar JS authored desde el editor.
