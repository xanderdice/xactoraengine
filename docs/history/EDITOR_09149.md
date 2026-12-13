# Checkpoint 0.9.149 — mejoras de viewport y diagnóstico (candidata)

Base: 0.9.148. El operador solicita ocho mejoras de interfaz. Worker sigue siendo el único runtime de juego; no se cambia el protocolo multihilo, el Clock, el codec de escena ni los recursos de GPU.

## Contrato de editor

- `icons` es el control maestro de iconos y del cursor de autoría. La preferencia `cursorVisible` conserva su valor independiente; queda deshabilitada en Inspector y Configuración mientras `icons=false`. En el núcleo `Gizmos` no dibuja el cursor, sus handles ni permite seleccionar el cursor oculto mediante objetivos gráficos obsoletos. La grilla y los handles de otras selecciones siguen independientes. La auditoría de gizmos comprueba también cero píxeles de cursor con iconos desactivados.
- HUD de estadísticas: añade `VRAM (cont.)` (`renderer.resources.bytes`, incluyendo recursos compartidos, auxiliares y pendientes de retirada) y `Heap JS` (`performance.memory.usedJSHeapSize`, cuando el navegador lo ofrece). No es una medición exacta de VRAM física ni de toda la RAM de una pestaña, no suma heaps de Workers. Usa la cadencia de actualización existente de 250 ms mientras las estadísticas están visibles. Ausencia de valor: `—`. El HUD pertenece al viewport de autoría, no al iframe del juego.
- Play/Pause/Step/Stop forman un grupo en la toolbar. Play tiene un desplegable nativo contiguo con selección exclusiva y tilde; cambiar el destino no ejecuta el juego. Predeterminado: viewport. La selección se mantiene durante la sesión de editor y no se persiste en el archivo de escena. Los dos destinos utilizan el mismo paquete aislado Worker.
- Arrastrar las estadísticas con el puntero dentro del viewport, con límites y ajuste al tamaño mediante ResizeObserver/resize. Doble clic alterna entre todos los valores y FPS con cierre. El arrastre y modo compacto son estados transitorios de UI, no de escena; no se guardan en disco.
- Diagnóstico de rendimiento mediante `dialog.show()` no modal, título arrastrable con cursor normal, botón cerrar, cuerpo desplazable y actualización explícita. No impide interactuar con el editor; se cierra cuando comienza Play embebido. Conserva el registro CPU acotado. Se retiran los controles manuales de tamaño/comparación de cola GPU del editor; se conservan métricas de saturación, descartes, fences y la prueba comparativa técnica dentro del laboratorio unificado. Las colas WebGPU no dependen de que exista más de un modo de gameplay.

## Validación

- `npm test`: 1002/1002 PASS. Incluye independencia de preferencia del cursor, iconos apagados/encendidos, retirada de handles y picking; la prueba que exigía cursor visible sin iconos se actualizó al nuevo contrato explícito.
- `npm run check`: 300 archivos JavaScript.
- `XE_VIEWPORT_UI_ONLY=1 python tests/editor-dom.py`: PASS en Chromium con renderer simulado; cursor y ambos formularios, memoria contabilizada y heap inyectado/no disponible, arrastre y límites, doble clic, resize y expansión, selector con tilde, diagnóstico no modal con drag y refresco, escena byte-idéntica. Se volvió a probar después del ajuste de altura del diálogo.
- `XE_PACKAGED_PLAY_ONLY=1 python tests/editor-dom.py`: PASS, RPC del paquete real con navegación simulada, ambos destinos y retorno a autoría sin alterar escena.
- `python tests/runtime-entry.py`: PASS, entradas runtime, controles táctiles, controles/descarga de Unified Update e Inspector remoto (dobles de GPU/sesión según prueba).
- No se ejecutó toda la prueba DOM extensa ni la nueva auditoría de píxeles sobre WebGPU físico. No se atribuye mejora de FPS o VRAM real a esta interfaz. La última aceptación física registrada sigue siendo .146; .147/.148/.149 requieren validación física. Sin dependencias nuevas; única modificación en `src/`: `renderer/gizmos.js` (+175 B). AGENTS y Clock preservados byte por byte.
