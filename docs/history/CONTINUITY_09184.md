# Continuidad vigente 0.9.184 — Stable Core Low-End (candidata)

## Base y reglas

Continuar exclusivamente desde el ZIP .184; no reiniciar ni repetir tuning general. El operador autorizó la consolidación de documentación, legibilidad, redundancias y packaging, no el cambio de los gates ni la introducción de dependencias. AGENTS.md solo lo edita el operador; conservar SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e` y leer CODING_RULES.md, COORDINATES.md, CONTINUITY_0970.md, EDITOR_0970.md, ROADMAP_1_0.md, README y CHANGELOG. La continuidad .970 es histórica y no sustituye este documento. JavaScript ES Modules, WebGPU y WGSL nativo; sin TS ni dependencias nuevas. Un Clock global; Worker autoritativo único para juego, Main propietario de WebGPU, retiro por fence y GUID nunca reutilizado. Memoria CPU de paso, sin binarios recuperables retenidos sin consumidor; compresión GPU sin downscale; presupuestos y calidad sin cambios. Optimizar el núcleo, no las demos. KISS, DRY, SSOT, código legible, no wrappers sin valor.

## Evidencia física de la base .183

Informe del operador `xactora-unified-update-0.9.183.json`, SHA-256 `9c8ef5ff70e83094e9666425858aa092e941b5dd7eea164812a61a099410e101`. Perfil reference-4gb no emulado, 4 procesadores lógicos, 1368×610, escala 1, calidad adaptativa desactivada. N5030/UHD 605 según equipo de referencia del operador (el adaptador del JSON no informa su modelo). PASS funcional, 14/16; pendientes `simulationContinuity` e `importTiming`. A/B aislado y concurrente .182/.183 aprobados funcionalmente. Los resultados son de esta sesión, no máximos universales.

| Actantes | Estáticos pasos/s / envíos/s | Físicos pasos/s / envíos/s | Animados pasos/s / envíos/s |
|---:|---:|---:|---:|
| 1000 | 59.98 / 52.98 | 60.43 / 48.94 | 59.91 / 48.42 |
| 2500 | 60.39 / 46.91 | 46.45 / 35.46 | 59.86 / 46.89 |
| 5000 | 59.97 / 35.48 | 25.49 / 25.99 | 60.87 / 26.94 |

Escenarios físicos: 997/2497/4997 cuerpos dinámicos, animados sólo un subconjunto de rigs. Ventanas cortas; no confundir envíos WebGPU con FPS de pantalla. En 2500 físicos hay deuda final 0,7538 s y cero descarte; 5000 físicos descartan 589,735 ms y terminan con deuda de 0,9833 s. No declarar continuidad aprobada en esa carga. Soak 300 s (100 por variante, 1000 Actantes) 59,99/60,00/59,99 pasos/s de pared y 54,35/49,61/53,27 envíos/s, cero descarte; liberación aprobada. Bloqueo Main 10 s: 600 pasos. Snapshot delta: 193.852/8.228.000 bytes, 97,64% reducción en fixture, cero diferencias de bits.

A/B concurrente con Main/GPU actuales, órdenes invertidos, media de dos ventanas: 2500 cuerpos 46,965→48,731 pasos/s, 5000 cuerpos 21,910→23,636. CPU aislado P50: 5000 suelo 13,120→13,155 ms; 5000 movimiento 27,698→25,923 ms; 5000 colliders raycast 2,565→1,753 ms. No prometer 60 Hz a carga arbitraria.

Krampus: 800.000 triángulos, 3 mapas BC7 4096² sin downscale. Importación fría 11,638 s; máximo intervalo rAF 149,985 ms (fallo del objetivo 100 ms), máximo real entre callbacks 169,850 ms, segmento CPU 27,240 ms, 4/5 objetivos de timing. Una long task; atribución incompleta, no afirmar causa. Muestreo memoria 230 muestras, max 5,95 ms; contexto rAF max 3,485 ms. GPU contabilizada pico 171.316.972 B, después de liberar 14.235.496 B / 44 recursos, retiro 0 B, geometría fuente 0 B. Heap pico muestreado 110.597.436 B, última muestra liberada 77.366.088 B, no RAM/VRAM física. Presupuestos aprobados.

## Consolidación .184

- Documentación: README, ROADMAP y CHANGELOG activos sin repetición de la cronología. 175 documentos de continuidad históricos fuera del ZIP de trabajo; archivo independiente íntegro con rutas originales, hashes e índice HISTORY.md. Se mantienen contratos técnicos y notas de autoría que aún contienen especificaciones. No extraer el archivo histórico sobre la distribución vigente. No eliminar pruebas ni alterar criterios.
- Legibilidad: siete módulos densos reformateados, AST idéntico antes de la consolidación puntual del Worker. Compartir selección de matrices locales GLB en dos reconstrucciones de layout, sin nuevo estado ni capa. No confundir bytes de indentación con lógica añadida. Sin nueva dependencia, módulo, caché ni cambios de API. Auditoría estructural de funciones no demuestra ausencia absoluta de duplicación semántica o código muerto.
- Unified Update conserva pruebas, referencia exacta .183 (39 módulos, verificados por SHA-256), A/B aislado y concurrente. Sin copias históricas adicionales en el runtime. El runtime mínimo contiene el mismo src que el ZIP completo; el archivo histórico no es necesario para ejecutar nada.
- Clock, shaders, compresión, solver, formatos, calidad y gates conservados; ver informe técnico para hashes, resultados locales y limitaciones.

## Puerta física y siguiente etapa

START.bat → Unified Update Lab → seleccionar krampus.glb → Ejecutar todas las pruebas → descargar únicamente `xactora-unified-update-0.9.184.json`. Mantener la pestaña visible. No pedir CLI ni informes adicionales. Comparar .183/.184 dentro del único reporte. .184 candidata local; la estabilidad física final de .184, el 16/16 y certificación móvil no se presuponen. Si no hay regresiones funcionales o de rendimiento reproducibles, congelar núcleo como referencia funcional Low-End con los límites explícitos sin cambiar puertas. Corregir en adelante sólo bugs o cuellos medidos. Próximo: editor completo, exportación reproducible, API/documentación, juego de integración y móvil, según roadmap. Idle/Walk/Run/Jump automáticos, Root Motion, IK, Path Tracing Baker pospuestos hasta decisión del operador. No introducir dependencias o cambios arquitectónicos no autorizados.

## Resultados locales de entrega

1092/1092 Node, 365/365 controles sintácticos, seis auditorías Chromium aprobadas. A/B Node Workers en dos pares con orden invertido: 20/20 comparaciones de integración exactas y 720 pasos de paridad mixta (cuatro ejecuciones); resultados temporales mixtos. 5000 cuerpos en movimiento P50 10,125→11,011 ms en el primer par (+8,74%) y 10,174→10,161 ms en el segundo (−0,13%); P95 +34,55% y −7,27%, respectivamente. No afirmar ausencia de regresión temporal física por AST idéntico. El escenario 2500 en movimiento P50 subió 1,87% y 2,48%. En 5000 suelo P95 bajó 6,31% y 8,66%; la mediana varió en ambos sentidos. No ajustar gates ni alterar el core para perseguir ruido. Candidato local, única validación física pendiente. Auditoría estática 390 módulos, 1754 referencias literales, 0 ciclos/errores, 0 archivos activos exactos duplicados; 2779 funciones inspeccionadas con heurística de cuerpos similares. 15 funciones breves identificadas, conservar las que aportan contrato o adaptación. No certifica ausencia total de código muerto/duplicado.
