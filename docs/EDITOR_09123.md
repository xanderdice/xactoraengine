# 0.9.123 — Authored GLB Presentation (experimental)

## Alcance y contrato

Base 0.9.122 aprobada por operador: Unified Update completo, authored 3 modelos / 37 Actantes / 61 capturas, error de matrices y poses cero. La nueva ruta reutiliza `createWorkerScenePresentation(renderer,document,{assets})`, el importador, SceneManager y SkinningManager. Resuelve plantillas y definiciones lógicas antes de crear proyecciones compactas, sin Animator local activo. El llamador conserva ownership del Worker y assets; `dispose` destruye las proyecciones, no los recursos del llamador. Se entrega `simulationDocument` y `simulationOptions` para `openScene` (opción `simulation`), `bindTargets(targets,poses)` enlaza identidades una vez y libera las opciones de inicialización. `apply` valida matrices y paletas activas antes de publicar, rechaza estados obsoletos e inválidos. Opción `modelLocalMatrices:true` publica `localMatrix:true` para descendientes nativos; raíces y nodos ordinarios permanecen globales. Evita invertir matrices singulares; protocolo anterior intacto por defecto, sin nuevos bytes por snapshot. No cambia persistencia ni Clock, fase fija, físicas, Animator o shaders. Cinco archivos src existentes modificados, +4872 bytes (+0,527%), cero módulos y dependencias nuevos.

## Pruebas

- Node 967/967, sintaxis 297, cuatro suites Chromium (runtime-entry, editor-assets-layout, editor-virtual-layout, editor-dom) PASS con GPU simulada. Específicas Node 38/38.
- Worker real Node y escena authored tres modelos (dos activos) / 37 Actantes / tres rigs / nueve espejos gráficos compactos / tres mallas registradas / dos activas. 61 capturas, error matrices y poses cero; recursos compartidos, sin Animator local. Escalas negativas/no uniformes y singular; rechazo de pose inválida sin publicación parcial. 4052 B por snapshot, 247172 B útiles en 61 capturas (una dirección, sin sobres ni retorno); aplicación total 3,513 ms en ejecución específica, 4,142 ms en suite completa.
- Bloqueo real Node 10000,045 ms: 600 pasos, 10 s simulados, llegada 10 s, posición 99,999641 m, raycasts fallidos y tiempo descartado cero, deuda 0,516 ms, Step/resume PASS.
- Nueva comprobación física WebGPU dentro de `workerScene.animationAssets.authored.presentation`: lectura de deformación de dos mallas en cinco estados cada una, tolerancia 1e-5, validación y limpieza. Pendiente ejecución en navegador físico del operador; GPU simulada y referencia CPU no constituyen prueba física.

## Rendimiento (Node, GPU simulada)

Tres series alternadas por versión, 20 lotes de cinco clones por serie, mediana de percentiles de cada serie. 0.9.122 -> 0.9.123: creación P50 0,536739 -> 0,545572 ms, P95 1,699601 -> 1,717238 ms; destrucción P50 0,057547 -> 0,054622 ms, P95 0,13312 -> 0,149275 ms. Variabilidad apreciable, resultados mixtos; no demuestra mejora universal. Contabilidad GPU inicial/final 10036 B, pico 39896 B en ambas. No extrapolar a GPU real o móvil.

## Pendientes

No activar Worker en Play/export ni automáticamente. Topología fija, GLB nativo compatible sin morph, streaming, clips retargeted, input/audio remotos; todavía no hay interpolación entre snapshots. Siguiente etapa: validar presentación física en informe Unified Update único, luego interpolación coherente (TRS, poses, discontinuidades) con coste y latencia medidos; continuar P2–P6 y gates A–J. Mantener AGENTS.md intacto, aplazamientos y modo convencional.
