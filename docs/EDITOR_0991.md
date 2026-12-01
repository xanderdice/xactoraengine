# 0.9.91 — Multi-selection Gizmos & Editor Controls (candidata)

Base 0.9.90 SHA-256 `ca0dd3b9a18f96ea0f6b171184f4b4725709b6332dec4147cc98b56b72e50ca7`. Auditoría física del operador aprobada: passed true, validationError null; 799858 triángulos, 23 draws, CPU submit 0.530 ms, GPU instrumentada 0.32768 ms, frame 16.835 ms, viewport 1061×470. Heap 23172473→38178719 B, GPU contabilizada 40095736→35891916 B; 20 estados Undo y 243454 caracteres de historial sin cambios. Reservas de importación cero. Muestras puntuales.

## Contratos nuevos (prevalecen sobre EDITOR_0990)

- Gizmos W/E/R sobre raíces de selección, sin modificar jerarquía ni crear actantes. X alterna espacio global/local; P o botón de pivot alterna centro AABB/actante activo en multi-selección. La base local usa orientación authored del activo sin escala. Un único gesto/commit/Undo, cancelación restaura TRS. Se mantienen ejes y plano de traslación, anillos de rotación y escala uniforme/por eje existentes. Se rechazan matrices override y transformaciones padre singulares que impidan el cálculo. Los hijos de raíces seleccionadas no se transforman dos veces. Se reutilizan límites, solver de puntero, conversión a espacio padre y funciones quaternion/Euler centralizadas con física. El centro y orientación se fijan durante la rotación/escala.
- Rotación colectiva conserva escalas locales y usa orientación authored del padre; con ancestros no uniformes y rotados no equivale a una transformación afín arbitraria con shear. Escala colectiva transforma posiciones en el eje mundial elegido y proyecta la magnitud del estiramiento sobre ejes de cada objeto (exacta para ejes alineados; aproximación sin shear para ejes oblicuos). Uniforme conserva proporciones. No se introducen matrices authored ni un nuevo formato. Inspector mantiene valores mixtos y actualiza los ejes durante los gestos.
- Arrastre de raíces seleccionadas en jerarquía mediante transacción existente, conserva TRS local, orden de selección para las raíces movidas; bloquea destino dentro de ramas movidas. Conserva callback individual para consumidores de arrastre individual. Alt+flechas sigue individual. Snapping configurado en ajustes Gizmos: posición 0.001–10000 m (1), rotación 0.1–180 grados (15), escala 0.001–10 (0.1); mismas preferencias y validación, sin un segundo estado persistente.
- Diagnóstico: registro CPU opt-in reutiliza CPUFrameProfiler (1200 muestras, 230472 B de buffers); iniciar cierra diálogo, detener presenta P50/P95/P99/máximo por etapa y libera buffers. Abrir desde Ver o botón profiler de juego; al abrir durante Play se libera pointer lock y se limpian inputs, no pausa automáticamente. Una muestra de geometría bajo demanda, sin polling adicional. No es una línea temporal GPU ni instrumentación detallada de cada sistema; muestras pueden incluir transiciones de modos. Resultado detenido sólo en diálogo, no se guarda escena.

## Pruebas y coste

Node 899/899, sintaxis 266/266; DOM, Assets Layout y Virtual Layout código 0. DOM real mouse W/E/R, Ctrl+Z por gesto, selección y escena restauradas; pivot/espacio, arrastre múltiple, captura CPU (profiler real con marcas simuladas), liberación del buffer, diagnóstico sin escritura. Primera prueba DOM falló al comparar escena con cámara cambiada por encuadre; se restablece pose por flujo real y se conserva comparación íntegra. Primera Virtual Layout detectó ruptura del callback individual, corregida y revalidada. Focalizadas finales gizmos/editor-library/CPU 31/31; otras focalizadas incluyeron física. No se repite estrés opcional 144 operaciones. GPU simulada en pruebas locales, no certificación física 0.9.91.

Benchmark reproducible `node tests/editor-group-gesture-benchmark.mjs .`: 10 calentamientos/20 muestras por combinación, World real, malla caja compartida, padre común, sin build/render/DOM/disco en tiempos. P50/P95 ms por move (no incluye begin/cancel):

| Raíces | Mover | Rotar | Escalar uniforme |
|---:|---:|---:|---:|
|100|0.313/0.576|0.563/3.081|0.283/0.847|
|1000|2.454/3.235|4.150/5.429|2.960/3.719|
|10000|25.469/28.439|38.824/40.490|26.892/29.623|

Begin P50 10000: 40.818/55.532/39.375 ms respectivamente. Cancel P50 1.427/1.730/1.426 ms. No hay A/B contra funcionalidad inexistente en 0.9.90. Selecciones extremas aún exceden presupuesto de 60 FPS incluso sin render; priorizar optimización de cálculo repetido por padre y medición integrada antes de afirmar fluidez masiva.

JS productivo (sin auditorías): src 827115→831279, editor 267254→270699, tools 111776 sin cambios; total 1206145→1213754 B (+7609 B, +0.631%). No se agregan módulos productivos, dependencias, shaders ni esquema de escena. AGENTS.md intacto.

## Backlog restante

Mantener alcance A–J y tareas de EDITOR_0990 salvo las completadas aquí. Pendiente visibilidad/bloqueo de autoría, ortografía, componentes comunes/copia/reset/drop, multi-assets/referencias/operaciones seguras, timeline editable/keyframes/curvas/eventos, step y resolución móvil, integración gameplay/juego, instrumentación temporal por sistema y certificación móvil. No declarar concluido el editor ni 1.0. Revisar autorizaciones AGENTS.md antes de cambios mayores o incompatibles.
