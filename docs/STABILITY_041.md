# 0.4.1 — Política de visibilidad estable

Candidata de estabilización, no release estable ni certificación móvil. Basada en el ZIP 0.4.0 y tres informes nativos distintos, preservados en validation/. Path Tracing Baker pospuesto.

## Resultados 0.4.0 en RTX 5060 Laptop

| Escena | OK | Bloqueantes | Experimentales | Omitidas | GPU post P50/P95 ms |
|---|---:|---:|---:|---:|---|
| City | 78 | 0 | 1 | 7 | 2.293760 / 2.621440 |
| Mountain | 77 | 1 | 1 | 7 | 1.900544 / 2.949120 |
| Lighting | 77 | 0 | 1 | 8 | .524288 / 1.376256 |

Ciclo de vida: las tres auditorías liberaron 6664 B y 18 recursos lógicos, rechazaron restart, una notificación y cierre compartido. 2653 callbacks, 1563 en movimiento (todos City), máximo gap 20.89 ms, ninguno >25 ms. No mide presentación física. UV2 variable conserva 1554 canales diferentes, máximo 15 códigos half, atlas constante y restauración exactos; la auditoría estricta y clasificación experimental no cambian. AutoLOD UV2 sigue opt-in.

Mountain rápido reprodujo 3 canales diferentes en un píxel en las repeticiones/restore, máximo 508 códigos half en restore. Deshabilitar LOD no elimina la divergencia; orderedGPU y orderedAll exactos en este diagnóstico. El fixture ordenado de 129/2049 instancias también pasó en las tres escenas. Evidencia compatible con empates de profundidad y orden atómico, no garantía universal.

## Decisión de release

El núcleo conserva orden de origen por defecto (`xactoraengine.create(canvas, {stableVisibility:true})`, opción omitible). No es un ajuste específico de demos. Reutiliza `prepareOrderedVisibility()` en init, antes de renderizar: cuatro variantes de pipeline ya existentes, sin nuevo WGSL, buffers/texturas persistentes, pases, managers ni readback. Singleton conserva ruta rápida. Si la preparación falla, xactoraengine.create rechaza y limpia, no se afirma que hubo visibilidad estable. `stableVisibility:false` permite la ruta atómica rápida para escenas que acepten su posible variabilidad; no prepara las variantes ordenadas al inicio. Para activar orden después de ese opt-out, esperar `renderer.prepareOrderedVisibility()` antes de asignar `renderer.stableVisibility=true`. En demo `&stableVisibility=0` es el opt-out; `=1` sigue admitido. No se suaviza Weather, ni se clasifica su fallo como experimental: si ocurre en cualquier modo, se informa como bloqueante. El A/B existente sigue probando ambos caminos y restaura configuración previa. Weather exitoso registra el modo.

## Coste nativo previo: A/B dentro de cada sesión .4.0

12 muestras calientes por modo, misma cámara pausada, sin nuevos impostores. Valores GPU total, no FPS. No extrapolar a móvil ni confundir con post benchmark separado.

| Escena | GPU P50 rápido → ordenado ms | Delta | GPU P95 rápido → ordenado ms | Delta |
|---|---|---:|---|---:|
| City | 2.392064 → 3.112960 | +30.14% | 2.883584 → 3.801088 | +31.82% |
| Mountain | 1.638400 → 1.736704 | +6.00% | 1.769472 → 1.835008 | +3.70% |
| Lighting | .589824 → .524288 | −11.11% | .851968 → .851968 | 0% |

Draws/dispatches idénticos en el A/B (City 14/6; Mountain 111/103; Lighting 10/7). Coste de compilación, driver y tiempo GPU móvil no medidos. City presenta sobrecoste importante, que se acepta provisionalmente para la candidata de corrección, no como optimización. No seleccionar fast automáticamente por presión de rendimiento sin un criterio que conserve corrección. Priorizar pruebas representativas antes de nuevos algoritmos.

## Pruebas locales 0.4.1

605/605 Node, 215 checks JS. Núcleo 83 archivos, 667833 → 667969 B (+136 B, +0.0204%), gzip suma individual nivel 9 mtime=0 230784 → 230809 (+25 B, +0.0108%). Dos archivos src modificados; shaders idénticos. Los mocks verifican default y opt-out, no ejecución WGSL. No hubo nueva validación GPU nativa en este entorno; Chromium bloqueó localhost en el ciclo anterior. Los resultados nativos son de .4.0.

## Siguiente gate

START.bat puerto 8401. Run All City, Mountain, Lighting por defecto, giro 20 s en cada una antes de auditorías; repetir Mountain varias veces y registrar A/B. Fast opt-out es opcional para reproducir diagnóstico; no confundir con configuración estable. Descargar informes completos, no truncados. Después, sesión larga (10–15 minutos de recorrido, cambios de chunks y vuelta, monitorear memoria, frame P50/P95/P99) y juego mínimo, auditoría de ownership/cachés, congelar API, móvil WebGPU real. Si ordenado falla o su coste no es aceptable, no certificar. UV2 experimental excluido del alcance estable automático, sigue visible en informe. Estimación de planificación: 2–4 ciclos adicionales para cerrar candidato desktop si resultados favorables; no garantía ni estimación para 1.0, que requiere B–J. No extender esta etapa con features especulativas.
