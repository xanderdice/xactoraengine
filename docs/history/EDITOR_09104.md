# 0.9.104 — Material Property Reset (candidata)

Base 0.9.103 SHA-256 `c214c33f58e16004fb82d6df0bd391d9a23d873f5959f86effc3b5bfedfa3ae3`. Auditoría física del operador 0.9.103: passed true, validationError null, 799858 triángulos, 23 draws, 1061×464, CPU .525 ms, GPU 1.048576 ms, frame 16.625 ms, heap final 34714068 B, GPU contabilizada final 35782756 B, reservas de importación 0. Es muestra puntual; no incluye captura explícita del profiler ni validación móvil sostenida.

## Contrato

- Reutilizar menú contextual de propiedades para actantes y `.mat`. Guardias de sesión ocupada, juego, control desconectado/deshabilitado y bloqueo de autoría de actantes antes de abrir y ejecutar. Los materiales siguen siendo recursos compartidos y su edición no pasa por el historial de escena, igual que antes.
- Receta de creación de material compartida entre servidor y sugerencias del inspector: blanco RGBA, roughness .65, metallic 0. Sugerencias opcionales PBR coherentes con las mostradas anteriormente; glossiness 1 en flujo SG (roughness 0). Son valores sugeridos, no restauración del material importado original. No cambiar workflow, GUID, procedencia, mapas ni otras propiedades. No definir defaults arbitrarios para referencias/propiedades sin contrato; conservar botones de quitar textura/referencia existentes. No reset masivo ni cambio de formatos.
- Reset utiliza los eventos input/change del formulario para actualizar swatch y validar/guardar por el mismo flujo. Repetir reset idéntico no escribe. No procesamiento por frame, nuevos módulos productivos, dependencias ni shaders. Mantener vistas ortográficas y timeline/keyframes/curvas pospuestos; continuar integración de gameplay y consolidación, gates físicos/móviles.

## Evidencia

914/914 Node, 266/266 sintaxis, Chromium DOM completo, Assets Layout y Virtual Layout código 0. Prueba de receta independiente y válida; prueba DOM real de menú contextual con escritura de una propiedad, resto de documento idéntico y repetición con mtime y bytes idénticos. Prueba de formulario aislada: canal individual, swatch sRGB, roughness, metallic, alpha, canal HDR, glossiness SG, checkbox, siete escrituras de cambios reales y cero para repetición; validación real del documento, preservación de mapa. Primera prueba aislada usó un ID sintético no válido y fue corregida a GUID válido; no se debilitaron aserciones. Primera regresión DOM interrumpida por timeout del entorno (EPIPE), nueva corrida completa código 0. Layout/DOM usan GPU simulada. No benchmark A/B de latencia de reset ni estrés prolongado de historial en esta entrega. Pendiente auditoría física de 0.9.104.

JS productivo src 835955 B idéntico (gzip9 por archivo 283612 B), editor sin auditorías 292822→294022 B (+1200 B), tools 116755→116741 B (-14 B). Total 1245532→1246718 B (+1186 B, +0.095%). AGENTS.md preservado byte por byte.
