# Checkpoint 0.9.148 — Worker-only Gameplay (candidata)

> Registro histórico, no contrato actual. Reglas vigentes: únicamente `../AGENTS.md`; `CODING_RULES.md` fue retirado. Desde .255 Play es exclusivamente independiente; ver `CONTINUITY_09255.md`.


Base .147 SHA-256 `e814b9ce51a2554bf19dfef3ae3c0c479a9948e5da8e6a8fda6a223706c8b1a4`; último checkpoint físico aprobado .146. Autorización explícita del operador: eliminar ejecución convencional de juegos, incluido editor, Play, exportación y API, y adoptar multihilo como único estándar. No rollback ni fallback local.

## Contrato de producción

- `Engine.start()` necesita una `WorkerSceneSession` abierta; reanuda la simulación remota. `start({singleFrame:true})` usa el paso manual remoto. No se ejecuta un loop fijo de gameplay en main. `startPreview()` sólo autoría/previsualización, animaciones de inspección, streaming visual, audio y presentación. No ejecuta scripts, física ni controladores de gameplay. Ambas entradas no pueden coexistir con una sesión activa.
- `openProjectGame()` siempre abre una sesión Worker; elimina bifurcación local, registro de scripts en main, preparación de prefabs local y operaciones de transición locales. Prevalida codec y cámara activa antes de cerrar el Worker anterior. El packager crea siempre manifest v2 sin `execution` y registro de scripts para Worker cuando corresponda. Reexportar paquetes v1; se conservan escenas persistentes y prefabs, sin migración destructiva de proyectos. Guardar escenas antiguas como v2 en el editor antes de exportar.
- Editor: sin selector convencional/multihilo ni destino de scripts registrados locales. Play viewport y pestaña crean el mismo paquete aislado. Pause, Step y Stop usan mensajes del paquete; Stop no reconstruye la escena authored. HUD y entrada pertenecen al paquete. Sin evaluación de código de proyecto en el origen del editor. Inspector de ejecución disponible en preview. Los controles de edición y recursos de GPU permanecen en main.
- Crystal Run: el ejemplo generado registra `CrystalRun` como Script del Worker. HUD sólo observa el roster publicado; no ejecuta lógica de física en main. La victoria, recolección y reset se prueban con Worker real.
- `editor/audits/reference-loop.js` es una referencia diferencial de pruebas, excluida de los paquetes y no importada por `src/`. Conserva el antiguo bucle exclusivamente para mediciones y regresiones de referencia, no como modo de juego, fallback o rollback. Los laboratorios interactivos de diagnóstico pueden usar esta referencia; su ejecución no es Play. No se elimina el código de algoritmos compartidos de simulación porque el Worker lo utiliza.
- Sin selección adaptativa Main/Worker: retirada por decisión del operador. Si una escena o navegador no admite Worker, falla explícitamente. Las capacidades complejas aún no compatibles deben resolverse en el Worker, no con otro runtime.

## Validación

1002/1002 Node, 300/300 sintaxis JS. Pruebas de paquete con hilo real de Node: 100 cambios de escena, destino inválido sin destruir el anterior, scripts de confianza, Crystal Run con física real y reset, catálogo residente/diferido, cancelación y errores. Se reemplazaron pruebas específicas del modo eliminado por pruebas Worker y controles de autoría. Prueba del editor: `XE_PACKAGED_PLAY_ONLY=1 python tests/editor-dom.py` PASS; servicio de proyecto real y Chromium con renderer simulado, navegación del hijo simulada; manifest v2 sin selector, mensajes de estado, Stop y byte-identidad de escena, pestaña separada. `python tests/runtime-entry.py` PASS con GPU simulada y formulario Inspector con doble de sesión. No se ejecutó toda la suite DOM larga después de su adaptación, ni WebGPU física .147/.148. No se afirma paridad universal, mejora de FPS, certificación móvil ni audio audible.

## Integridad

AGENTS.md `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`; Clock `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3`, intactos. Núcleo 1.058.056→1.051.039 B (-7.017 B); pruebas -13.579 B; editor +3.438 B por traslado de referencia de auditoría, no nuevo runtime productivo. Sin dependencias, sin módulos nuevos en src, sin validation/.
