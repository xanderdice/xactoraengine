# Continuidad 0.9.201 — Stability Recovery

## Base y diagnóstico

ZIP .200 y su informe físico real. `passed:false`, producto 319/319, checkpoint 4/16 pass, 3 fail, 9 incomplete. La segunda ventana (física) dura 100,001105 s; 5914 pasos, 1,422696666667852 s descartados, 367 ticks limitados por presupuesto. 997 cuerpos dinámicos y tres actantes de soporte. Ningún paso admitido del auxiliar. .199 y .196 no perdieron tiempo en sus ventanas. Cadencia gráfica también inferior en .200, por lo que no se demuestra la causa exclusiva. El laboratorio retornaba al primer FAIL y omitía la tercera ventana y las auditorías gráficas. .196 queda como referencia de estabilidad (15/16); .184 continúa congelada. AGENTS.md idéntico SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

## Cambios

- `auditWorkerSoak`: mantener exactamente tres ventanas de 100 s, warmup 1 s cada una, conservar errores y comprobaciones de duración, continuidad, presupuesto, avance, memoria y liberación. Fallo de una ventana no impide las siguientes si el dispositivo sigue utilizable. Prueba inyectada reproduce pérdida de 1,423 s y exige FAIL con las tres ventanas registradas. No es una ejecución física de 300 s.
- `recordAudit` separa los fallos independientes y conserva stack; `runAll` desacopla los bloques de snapshot, escala, soak, A/B, render, packing, texturas y GLB local. Reutilizar fixtures y restaurar sus estados. Dependencias fallidas, pestaña oculta, dispositivo perdido o limpieza insegura pueden impedir evidencia dependiente; no fabricar PASS. Producto se intenta independientemente de fallos ordinarios. Función assessCheckpoint intacta.
- `ParallelContacts`: carga mínima y flags antes del acceso atómico; sin closure de preparación de movimiento si no admitido. Admisión con entradas idénticas se reutiliza y no escribe señal si no cambia. Sigue verificando campos mutables y seguridad; no eliminar validaciones necesarias.
- `partitionMisses`: causas mutuamente excluyentes (prioridad: capacidad, caché frío, tamaño de roster, número de pares, aristas, número total de extremos). Caché conserva equivalencia exacta ordenada. El fixture de islas modifica conexiones cada tres pasos. En 3 escenarios locales, 30 reconstrucciones = 3 capacity + 21 pairCount + 6 jointEdges, 0 hits. Test de aristas estables comprueba reutilización; cambio de arista obliga reconstruir. No ampliar caché por múltiples topologías sin medición.
- BC7: sin alterar shaders, bandas, dimensión, formato ni fences. Regresión sobre compresor real con GPU doble, mapeo virtual 105 ms y fallo de sink; verifica métricas, orden, desmapeo, liberación y reservas. Faltan mediciones GPU reales, ya no bloqueadas por un FAIL ordinario de soak.
- `tests/shared-physics-storage-benchmark.mjs`: almacenamiento directo vs copia, 5000 cuerpos independientes, 160 pasos por modalidad, 120 medidos, Worker real Node. P50 copia 0,167/directo 0,128 ms; inverso 0,170/0,137 ms. P95 0,239/0,176 y 0,271/0,205 ms. Paridad exacta, bytes explícitos 360000/180000, copia por paso 360000/0. No contactos, scripts, transformaciones jerárquicas, cambios de origen ni render. No migrar a producción sin resolver propiedad y acceso mutable, consistencia, creación/destrucción y rollback. Evaluación, no nueva arquitectura desplegada.

## Comparación serial local

Linux Node 22.16.0. Versiones originales .196/.199/.200, y candidata .201, ambos órdenes, procesos independientes, integración de cuerpos en movimiento; sin GPU ni auxiliar. P50/P95 del paso de simulación total, en ms. No demuestra causa de fallo de 100 s.

| Orden | Cuerpos | P50 ms | P95 ms | Paridad |
|---|---:|---:|---:|---|
| .196 → .199 | 2500 | 5.066 → 4.500 | 11.211 → 8.392 | True |
| .196 → .199 | 5000 | 10.615 → 9.064 | 17.209 → 13.745 | True |
| .199 → .196 | 2500 | 4.767 → 4.054 | 6.155 → 4.759 | True |
| .199 → .196 | 5000 | 10.789 → 10.558 | 16.594 → 17.756 | True |
| .196 → .200 | 2500 | 4.107 → 3.814 | 5.109 → 5.106 | True |
| .196 → .200 | 5000 | 9.290 → 9.523 | 11.872 → 14.598 | True |
| .200 → .196 | 2500 | 3.485 → 3.392 | 5.091 → 4.520 | True |
| .200 → .196 | 5000 | 12.913 → 11.870 | 20.142 → 17.514 | True |
| .199 → .200 | 2500 | 4.523 → 4.135 | 7.125 → 8.914 | True |
| .199 → .200 | 5000 | 10.178 → 9.666 | 13.819 → 15.754 | True |
| .200 → .199 | 2500 | 3.938 → 3.457 | 5.762 → 4.380 | True |
| .200 → .199 | 5000 | 10.127 → 10.130 | 15.518 → 14.376 | True |
| .200 → .201 | 2500 | 4.359 → 4.028 | 7.433 → 8.198 | True |
| .200 → .201 | 5000 | 10.260 → 8.522 | 12.096 → 10.329 | True |
| .201 → .200 | 2500 | 3.901 → 3.636 | 5.041 → 5.396 | True |
| .201 → .200 | 5000 | 10.884 → 10.166 | 15.848 → 14.153 | True |

## Complejidad y decisiones

Árbol src: .196 113 archivos / 1.233.453 bytes; .199 115 / 1.268.443; .200 115 / 1.278.080; .201 115 / 1,279,261 bytes. .196→.200 agrega dos módulos de física auxiliar y modifica quince archivos existentes. .199→.200 cambia cinco archivos, con `physics.js` y solver dinámico base idénticos. Los tiempos seriales no identifican causalmente un cambio concreto; no revertir a ciegas. Se conserva la optimización de cámara .200 y el dirty tracking; no se agrega otro caché, Worker o dependencia. Nuevo diagnóstico fuera de gates.

## Validación y siguientes pasos

- Linux Node 22.16.0: 1144/1144 suite, 320/320 producto, 374 JS sintaxis. 90/90 focalizadas iniciales; 20/20 texture-transfer incluida nueva regresión de BC7. Ensayo adaptativo Node 6/6, 240 pasos exactos, 48 paralelos, 0 fallbacks; P95 peor en los 6 escenarios, retorno adaptativo conservado. 5000 suelo P50 10,633→10,497 ms; P95 16,581→22,735. Islas P50 15,344→19,872; P95 19,000→43,429. No acelerar en producción a costa de latencia.
- Ejecutar todas las pruebas desde Unified Update Lab con Krampus en hardware de referencia. Descargar único JSON `xactora-unified-update-0.9.201.json`. No cambiar Clock, dimensiones, shader BC7, precisión, criterios o referencia .184. Validación real de 300 s, BC7 físico y 16/16 pendientes; certificación integral de producto pendiente.
