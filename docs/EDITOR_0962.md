# Contrato 0.9.62 — Runtime y proyecto

## Scene Manager

`xactora.scenes.load(document,{assets,additive:false,activateCamera:true,prepareScripts:false})` retorna actante raíz. `loadURL(url,options)` retorna Promise, admite `cancelLoad()`; lectura máxima 8 MiB. `loaded` copia lista de raíces vivas, `current` raíz última activa, `unload(root)` y `clear()` destruyen únicamente contenido gestionado; `dispose()` cancela e invalida. Una operación a la vez. Aditiva conserva cámara activa por defecto. Cambio no aditivo mantiene identidades del reemplazo cuando corresponde; evita colisión de GUIDs con otros actantes. El registro de recursos es del llamador: no destruye mallas/materiales compartidos que no son propiedad de la raíz, no interpreta manifiestos XAC ni resuelve assets por sí mismo. Scripts sólo registrados explícitamente. Si cleanup de código propio falla después de commit, se informa error; no es transacción global de código arbitrario. Escenas authored siguen usando SceneSession.

## Tags y NPC

`actant.tags.add/remove/clear/set/list/has`, `size`, `actant.findByTag` (subárbol incluye raíz), `world.findByTag` (registrados). `has('enemy','friend')` OR; `has(['enemy','patrol'])` AND. Sensible a mayúsculas, 128 tags y 128 caracteres máximo por tag, sin comas, controles ni espacios extremos. Sin índice paralelo, búsqueda bajo demanda. `npc` componente habilitable, sin parámetros propios, identifica personaje de IA; no consume input humano, admite movimiento manual y no requiere cámara. No implementa IA, rutas ni avoidance. Codec v1/v2 opcional, copia independiente y búsqueda por tags en jerarquía.

## Pointer Lock

`input.requestPointerLock()` se invoca en gesto explícito; Promise de adquisición o error. `pointerLocked()` consulta el documento, `exitPointerLock()` libera y cancela solicitud pendiente. Mouse relativo desde documento; se limpia al perder foco/ocultar/salir/Stop/dispose. No se pide automáticamente ni se intenta durante auditoría. Cámara usa deltas relativos existentes; editor botón de Play y limpieza Pause/Stop. Captura física pendiente.

## Proyectos y editor

Nuevo formato de nombre `<nombre>.xac`, JSON versión 1, mismo registro `assets` y `startScene` más `description` opcional. Exactamente un manifiesto en raíz; se abre ruta carpeta o archivo. `project.json` legacy sigue operativo hasta conversión explícita, que requiere hardlinks y no sobrescribe archivos. Si falla, reportar sin crear un segundo registro permanente. Padre en pestaña Escenas, escenas hijas; seleccionar padre muestra metadatos, descripción (máximo 4096 caracteres) y escena inicial existente editables mediante cola ProjectSession. El nombre y la ruta se muestran sólo lectura. Menú contextual usa acciones existentes, protege raíz/cursor/modelos generados. No modificar codec de prefabs vinculados ni ejecutar JS externo.

Auditorías técnicas antes en examples se encuentran en editor/audits, acceso desde Ayuda; redirección HTTP legacy. Fixtures conservados. Build monofichero aún no disponible: pendiente autorización de herramienta externa, embebido de workers, prueba de carga y minificación.

## Evidencia

854 Node / 257 sintaxis, editor-dom (segunda ejecución), assets-layout y virtual-layout código 0; navegador con GPU/LocalStorage simulados. La primera regresión falló por versión HTML estática, corregida. Nuevos gates de auditoría nativa pendientes: `sceneManager`, `npcTags`, `pointerLockInput`. No certificación física de GPU ni Pointer Lock en esta entrega.
