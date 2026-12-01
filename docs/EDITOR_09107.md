# 0.9.107 — Managed Scene Lifecycle (candidata)

## Evidencia del operador

Consola 0.9.106: passed true, validationError null, 799858 triángulos, 23 draws, 1061×464, CPU submit 0.580 ms, GPU instrumentada 1.048576 ms, frame 16.675 ms, heap final 32383541 B, GPU contabilizada final 35782756 B; dos assets residentes, reservas y escrituras pendientes cero. No es prueba de rendimiento móvil, FPS sin límite ni comparación con Orillusion.

## Causa y cambio

`SceneManager.loaded` filtraba raíces destruidas pero `#roots` y `#current` podían seguir reteniéndolas al destruir directamente un actante raíz. El callback existente `Entity.onDestroy` elimina la raíz gestionada y actualiza current; si la cámara activa quedó destruida durante una destrucción externa, selecciona cámara activa de la última raíz superviviente o null. El recorrido normal load/unload/clear conserva su selección de cámara y limpieza de física/audio/scripts, incluso si un callback de destrucción lanza error. No se cambia el contrato de ownership de los assets, la serialización, los shaders, las dependencias ni el loop. Una raíz ya destruida deja de estar gestionada: `unload(root)` devuelve false en ese caso (antes podía devolver true para una raíz muerta retenida). `loaded` descarta también raíces ya muertas si un callback anterior impidió notificar al gestor; `current` recupera una raíz viva al consultarse. No se pretende resolver todos los posibles fallos de callbacks arbitrarios: si un callback de destrucción anterior lanza, la notificación directa puede no ocurrir hasta consultar el gestor; la limpieza de subsistemas tras destrucción externa mantiene el ciclo de vida normal, no se ejecuta arbitrariamente código de gameplay de forma reentrante desde el callback. No se cambia Entity.destroy.

## Benchmark reproducible

`node --expose-gc tests/scene-manager-lifecycle-benchmark.mjs /ruta/xactora-engine-0.9.106`. Node 22.16.0, ECS/codec/SceneManager reales, documento de una raíz vacía, sin renderer GPU ni física/audio/scripts en fixture. 8 calentamientos + 24 muestras por variante/escenario, orden alternado. Se comprueba World y GUID al terminar; refs débiles consultadas tras ceder al event loop y solicitar GC, manteniendo SceneManager vivo y antes de consultar/limpiar sus raíces. Tiempo medido excluye GC posterior. No es medida de RAM física o memoria GPU ni prueba determinista de ausencia de fugas. Serie 1 concurrente con pruebas DOM; serie 2 después de terminarlas:

| Recorrido | Raíces | P50/P95/P99 antes (ms) | P50/P95/P99 después (ms) | Raíces accesibles después de GC antes → después |
|---|---:|---|---|---|
| direct destroy | 100 | 1.215/1.693/2.276 | 0.988/1.278/1.298 | 100 → 0–1 |
| direct destroy | 1000 | 11.191/17.727/18.392 | 7.623/12.659/12.822 | 1000 → 0–3 |
| unload | 100 | 0.912/1.183/2.375 | 1.135/1.424/4.505 | 0–1 → 0–1 |
| unload | 1000 | 6.285/8.976/9.623 | 8.078/10.029/10.098 | 0–1 → 0–2 |

P50 directo −18.7%/−31.9%; normal +24.4%/+28.5%, aproximadamente +1.79 µs por ciclo a 1000. Serie 1 direct 1000 P50 19.152→9.944 ms, retención 1000→0–1; unload 1000 9.168→12.109 ms. Se conserva corrección sobre mejora artificial de tiempo. El callback añade una asignación por escena, no por frame.

## Regresión y tamaño

917/917 Node, 6/6 focalizadas SceneManager, 266/266 sintaxis JS y benchmark MJS comprobado. Chromium DOM completo, Assets Layout y Virtual Layout código 0 (GPU simulada). Nuevo test: destrucción directa de 102 raíces, fallback de cámara, manager sin raíces muertas, World/GUID final sólo raíz global, unload false para raíces ya destruidas. Pendiente GPU física, estrés prolongado de historial y pruebas sostenidas de móviles. No se afirma que toda la integración de gameplay esté concluida.

JS productivo src 835955→836311 B (+356 B; gzip9 por archivo 283612→283678 B), editor 294022 B idéntico, tools 116879 B idéntico. Total 1246856→1247212 B (+0.0286%). Sin módulos productivos nuevos. AGENTS.md SHA-256 original verificado. Vistas ortográficas, timeline y Path Tracing Baker pospuestos.

## Comparación externa

No hay benchmark Xactora vs Orillusion equivalente. No instalar dependencias ni incorporar el competidor al motor. Para una comparación externa: fijar versiones, hardware, browser, escena GLB, cámara, resolución interna, sombras, materiales, iluminación y calidad visual; medir P50/P95/P99 de frame, CPU submit y GPU por separado, memoria propia, draws y triángulos con y sin LOD/oclusión y carga prolongada; incluir instancing, animación, streaming, transiciones y dispositivos móviles reales. Comparar también coste de carga y estabilidad térmica. No inferir victoria por lenguaje fuente ni por una escena en escritorio.
