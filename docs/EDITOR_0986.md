# 0.9.86 — Physics Efficiency & Robustness (candidata)

Base 0.9.85 ZIP SHA-256 `06f380c1d8bf1a37982a7862d3e7c8051597a9043dfa4dfef93678feb473460f`. Auditoría física del operador: passed true, validationError null, 799870 triángulos, 35 draws (12 sombras, repetición 0 y 1 vista cacheada), CPU submit 1.475 ms, GPU instrumentada 1.96608 ms, frame 16.665 ms, viewport 1061×470; heap inicial 76471394 B, final 53271257 B; GPU contabilizada final 35891916 B, reservas de importación 0. No atribuir diferencias de muestras aisladas al cambio de versión.

## Núcleo

- `src/physics/physics.js`: calcular las tres normas de columnas de la matriz solamente al determinar el radio de una esfera. La caja conserva su AABB transformada; el resto de las formas sigue usando sus propios contratos. Evita el array de escalas y las tres normas descartadas en colisionadores no esféricos.
- `src/physics/dynamic-solver.js`: aplicar impulsos normales y tangenciales mediante una única función privada por cuerpo, sin crear una closure por contacto/iteración ni arrays de pares cuerpo/signo por impulso. Mantiene el orden A/B, el orden aritmético, clamp al suelo, wake y el solver existente.
- `src/physics/spatial.js`: si un índice de celda no es entero seguro, reutilizar la ruta de grandes colisionadores/consulta lineal acotada al registro. Evita que un incremento unitario deje de avanzar en índices muy grandes. No introduce otro índice ni cambia las consultas normales. El fallback tiene coste lineal; no constituye soporte de precisión física arbitraria a distancias extremas. El floating origin sigue siendo necesario.

## Benchmark reproducible

`node tests/physics-step-benchmark.mjs /ruta/0.9.85 /ruta/0.9.86` (Node v22.16.0). Física real, pares disjuntos solapados de cajas y esferas, velocidades con componente tangencial, masas/fricción/restitución variables; reset fuera de medición. 15 calentamientos, 30 muestras alternadas. Compara posiciones, velocidades y estadísticas excepto stepMs exactamente en cada paso. Raycast acotado sobre cajas dinámicas fuera de alcance, 15 calentamientos y 50 muestras; comprueba que no hay hits ni candidatos de narrow phase. No mide GPU ni tiempo de frame completo.

| Escenario | Cuerpos | P50 ms base → candidata | P95 ms base → candidata |
|---|---:|---:|---:|
| Step | 50 | 2.358492 → 2.193924 | 3.739662 → 4.949548 |
| Step | 200 | 5.160961 → 4.614139 | 8.343496 → 8.468985 |
| Step | 1000 | 21.478798 → 20.985720 | 27.504818 → 23.430961 |
| Raycast | 100 | .057209 → .051646 | .148875 → .131109 |
| Raycast | 1000 | .432947 → .330359 | .716708 → .673993 |
| Raycast | 5000 | 2.229899 → 1.779505 | 3.274502 → 2.599039 |

Resultados de la ejecución final aislada. P95 de step 50 y 200 regresaron. Control preliminar base/base mostró dispersión (step P50 1.635/1.965; 4.246/4.677; 21.865/23.238 ms). Antes del guard de grilla, P50 step 50/200 fue 2.046/2.131 y 5.189/5.612 ms en una ejecución; otra tuvo P50 2.636/2.589, 5.783/5.691 y 22.641/22.408, y raycast 5000 2.504/2.586 ms. No se afirma aceleración universal. La eliminación de operaciones y asignaciones a nivel de código es verificable; no estimar ahorro físico de heap.

## Tamaño y pruebas

JS productivo: src 825908→826420 B (+512 B); gzip9 sumado por archivo del núcleo 280935→281046 B (+111 B). Editor sin audits 259169 B y tools 111776 B intactos. Total 1196853→1197365 B (+0.04278%). Cambios productivos limitados a tres módulos de física y versiones de distribución. AGENTS.md intacto, sin dependencias ni módulos productivos nuevos ni shaders.

Regresiones: coordenadas más allá de índices seguros positivos y negativos, consultas correctas y liberación; esfera con escala no uniforme y caja rotada/escalada. 39/39 focalizados, 890/890 Node, 265 JS sintaxis, benchmark MJS sintaxis; Assets Layout y Virtual Layout código 0. No se activó el ensayo opcional XE_HISTORY_STRESS. Validación física de 0.9.86 pendiente. GPU simulada en Chromium, no certificación móvil ni de memoria física sostenida.

Chromium DOM completo código 0: incluye gameplay CPU, GLB, materiales, previews, persistencia, scripts y prefabs.
