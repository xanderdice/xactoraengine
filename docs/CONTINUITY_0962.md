# Continuidad Xactora 0.9.62

Base de continuación: ZIP 0.9.62. Leer AGENTS, README de producto, CHANGELOG, ROADMAP_1_0, CODING_RULES, COORDINATES y EDITOR_0962. Usuario aprobó la auditoría física 0.9.61. Nueva auditoría 0.9.62 pendiente; comprobar gates sceneManager, npcTags y pointerLockInput, además de todos los anteriores. Validar Pointer Lock mediante gesto real.

Pedido actual: Scene Manager, NPCComponent marcador, tags, Pointer Lock, proyecto .xac padre/Inspector, menú contextual, traslado de examples y build monofichero. Todo menos build fue implementado; build requiere aprobación explícita de herramienta externa. Propuesta esbuild como herramienta sólo de desarrollo; generar un único JS minificado en src/build con todos los workers y código de shaders, verificar que no dependa de imports de archivos externos y conservar entradas existentes. No agregar dependencia ni instalar sin autorización. No usar concatenación ni minificador casero. No prometer que el archivo contiene assets de juegos.

Mantener pospuestos Idle/Walk/Run/Jump automáticos, Root Motion, IK, navegación/avoidance, prefabs vinculados y overrides. No evaluar scripts authored. No iniciar otra tarea de backlog hasta verificar prioridad del operador. No migrar automáticamente proyectos legacy. El runtime SceneManager no sustituye SceneSession del editor y no es un cargador de .xac. Mantener README de alcance, historia en CHANGELOG. Auditorías ahora editor/audits, rutas antiguas redirigidas. Puerto START 8918; sin validation/ en ZIP.

Pruebas 854/854 Node, 257 sintaxis, DOM/Assets/Virtual código 0. Primera regresión DOM falló por versión del diálogo de Ayuda; corregida. GPU/LocalStorage simulados; físico pendiente. No comparar FPS de muestra aislada como benchmark.
