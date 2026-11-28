# 0.4.3 — Candidata de cierre del runtime

Native 0.4.2: 233 aprobadas, 0 bloqueantes, 3 experimentales UV2 y 22 omitidas (City, Mountain, Lighting Lab). Weather ordenado exacto y cierre GPU con 0 B en las tres. Streaming nativo: 425 mallas verificadas por escena, 8 viajes completos por escena, 25 regiones máximo, 21000 B geometría pico, 0 B residual de fixture, independencia física y sin solicitudes redundantes al asentarse. No mide VRAM del driver ni toda la RAM. Cadencia: 1273 callbacks, 391 con movimiento (solo City); máximo gap 17.75 ms, ninguno >25 ms. Sin prueba de 10 minutos todavía.

| Escena | Post GPU P50/P95 ms 0.4.2 | Delta P95 vs 0.4.1 (sesiones distintas) | Streaming CPU P95 ms |
|---|---:|---:|---:|
| City | 2.293760 / 2.752512 | +7.69% | .025 |
| Mountain | 1.835008 / 2.228224 | +21.43% | .035 |
| Lighting Lab | .524288 / .524288 | -63.64% | .035 |

Núcleo idéntico byte a byte, por lo que las variaciones entre sesiones no indican regresión/optimización del código. No se declara mejora de FPS ni coste de móvil. 607/607 pruebas Node, 215/215 checks. 83 archivos src, 667969 B, gzip por archivo 230809 B (0% cambios). Sin nuevos managers, shaders ni dependencias.

## Prueba integrada

`auditRuntimeSmoke` en `examples/frame-timing-audit.js` usa el Engine real (no segundo reloj), un personaje, suelo/pared, trigger, script y render compartido; verifica contexto de tiempo, movimiento, colisión, eventos enter/stay/exit, pausa/reanudación, jerarquía, deshabilitar/reactivar y destruir script/entidad hija. En Node el dispositivo y los envíos de render son simulados: 74 renders contabilizados, 69 ticks, x 2.0000007 y 2.4299998 al detenerse ante pared, initialize 1, enable 2, disable 2, destroy 1. En navegador se ejecuta sobre el mismo dispositivo aislado que `deviceLifecycleAudit`, espera la cola, comprueba errores, después prueba pérdida y liberación. No altera la escena activa, ni añade un dispositivo adicional respecto de .42. No es una muestra jugable completa ni validación visual (canvas aislado pequeño). Validación nativa .43 pendiente.

## Sesión prolongada

Reutiliza el giro existente: botón `Giro prolongado (10 min)` (20 vueltas, 600 segundos de tiempo activo), captura de memoria de recursos contabilizados y entidades al inicio/fin, máximo muestreado ~1 Hz, muestra CPU de últimas 1200 frames, cadencia de vida de la demo. El muestreo no mide heap ni memoria del driver y no puede detectar picos entre muestras. El botón no mueve el centro de la cámara: para recorrer regiones, usar WASD durante el giro o `mouseSweep(600)` y recorrer con WASD. Mantener pestaña visible; esperar mensaje de finalización antes de Run All, que cancela un giro en curso. Descargar el informe completo JSON. No repetir las tres escenas para una sesión larga si el núcleo no cambió; Mountain primero. `START.bat` 8403.

## Contrato de compatibilidad propuesto 0.4.x

Se conserva `xactoraengine.create(canvas, options)`, `createEntity`, `root`, `camera`, `start`, `stop`, `dispose` (Promise compartida), `setFPS`, `setTimeScale`, `time`, `fixedSystems`, `frameSystems`, `loadGLB`, `setQuality` y `audit`. Entidades: `addChild`, `setEnabled`, `addComponent`, `getComponent`, `updateComponent`, `setComponentEnabled`, `removeComponent`, `destroy`; cambios de transform por setters. Scripts: `engine.scripts.add/remove`, lifecycle initialize/onEnable/update/fixedUpdate/onDisable/destroy, un reloj global, contexto `engine.time` válido durante la llamada (objeto reutilizado). Física y streaming independientes del LOD. Los detalles internos de renderer, buffers, managers y mapas no son API congelada. No se promete aún compatibilidad 1.0 ni reconstrucción transparente de dispositivo. Mantener pruebas de estos contratos antes de cambios. Serialización/prefabs/editor y API completa quedan en G–I.

## Cierre

0.4.3 sigue siendo candidata. Gate desktop restante: juego mínimo nativo y sesión prolongada con recorrido real y memoria/cadencia aceptables, sin nuevas fallas bloqueantes; confirmar contrato público limitado. Móvil real sigue pendiente; no bloquear trabajo B solo por falta de dispositivo, pero no declarar estabilidad móvil. UV2 sigue experimental, estricto y opt-in, sin cambio de tolerancias. Mantener visibilidad ordenada default y coste conocido; no reabrir microoptimizaciones sin evidencia. Si se supera el gate desktop, congelar alcance 0.4 y avanzar a 0.5 (materiales de transporte textured, bake GLB integrado y cobertura de sombras/GI), conservando B–J. Path Tracing Baker pospuesto.
