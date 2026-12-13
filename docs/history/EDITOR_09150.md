# Checkpoint 0.9.150 — Dedicated Game Toolbar (candidata)

Base: 0.9.149. Cinco mejoras de editor solicitadas por el operador. Worker sigue siendo el único estándar para gameplay; no cambia `src/`.

## Contrato de interfaz

- Retirar `gameProfiler` de la toolbar; el diagnóstico flotante sigue accesible por Ver → Diagnóstico de rendimiento. Retirar `gameAspect` de la toolbar. La resolución de prueba se configura en Configuración → Juego como `gameResolution`, validada y guardada en `xePreferences`; Libre por defecto. El exportador conserva su selector y toma la preferencia como valor inicial. La escena no guarda ese dato.
- `toolbarEdit` de autoría (incluye Play y su destino) y `toolbargame` de ejecución son mutuamente excluyentes. La barra de juego usa los estilos e iconos de la toolbar existente: Reanudar, Pausa, Paso, Inspector de ejecución en pausa, Stop, estado de juego y Maximizar/Restaurar. Stop está disponible incluso al cargar o ante error; las operaciones que requieren Worker listo se deshabilitan hasta el estado correspondiente. El único retorno de Play embebido a autoría es Stop; la edición persistente no está disponible durante Play ni pausa.
- El `iframe` embebido oculta la barra autónoma de controles y el estado normal; reporta errores en su propio contenido. Reutiliza el canal de mensajes existente y su validación de origen/ventana para el Inspector remoto; no incorpora RPC de autoría ni un runtime adicional. Los comandos autónomos de reiniciar, elegir escena y bloquear puntero no se muestran en el viewport embebido (se conserva la entrada del gameplay, incluyendo navegación compatible RMB); siguen disponibles en el paquete autónomo y en nueva pestaña. El Inspector sigue siendo transitorio y protegido en pausa.
- Borde de 3 px con acento del tema, título Modo juego, menú principal y paneles de jerarquía/Inspector/assets y divisores `inert` y atenuados en gris durante la sesión embebida. No se modifica el estado persistente de selección o edición. El teclado de autoría conserva su guard existente. Stop restaura los paneles y foco a Play. Nueva pestaña mantiene su sesión separada, no bloquea el editor.
- La expansión de viewport reutiliza `toggleExpand()` y sincroniza ambos botones; no destruye/recrea iframe ni Worker. Stop desde maximizado restaura la toolbar de autoría, conservando el tamaño maximizado elegido (restaurable con el mismo botón).

## Validación

- `npm test`: 1002/1002 PASS; `npm run check`: 300 JavaScript.
- `XE_PACKAGED_PLAY_ONLY=1 python tests/editor-dom.py`: PASS; RPC real de paquete, resolución 360x640 en manifest, toolbar exclusiva, bloqueo inert y filtro gris, borde, maximización y Stop desde expansión, mensajes de estado permitidos/rechazados, destino de nueva pestaña, archivo authored byte-idéntico. Navegación del iframe simulada, renderer simulado.
- `XE_VIEWPORT_UI_ONLY=1 python tests/editor-dom.py`: PASS; cursor, memoria, drag, colapso, destino, diagnóstico desde Ver y ausencia de escritura de escena.
- `python tests/runtime-entry.py`: PASS; módulos, entrada táctil, laboratorio y nuevo caso en iframe de prueba: nav/estado ocultos, comandos de pausa/reanudación/Inspector y rechazo de origen incorrecto. Sesión de juego simulada en este caso, no certifica transporte cross-origin real ni GPU física.
- No se ejecutó toda la auditoría DOM extensa ni WebGPU físico. No se atribuye mejora de FPS a cambios de interfaz. Sin nuevas dependencias ni módulos; núcleo, AGENTS.md y Clock idénticos byte por byte.
