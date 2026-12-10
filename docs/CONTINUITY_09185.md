# Continuidad 0.9.185 — Product Integration

Base original .184 Stable Core Low-End. `src/` íntegro, AGENTS.md sólo lectura. La validación física .184 dio PASS funcional, 14/16 (simulationContinuity e importTiming pendientes), 300 s con 1.000 Actantes sin tiempo descartado. No certificar 1.0 ni móvil.

## Cambios y alcance

- `editor/projects.js`: destino de guardado capturado antes de entrar a FIFO; `tools/editor-projects.js`: creación atómica de escena, preflight de imports estáticos de scripts y orden determinista de derivados. `tools/validate-game-scripts.js`: parser/linker nativo sin evaluación; cada sustitución se confirma como import real, preserva comentarios y regex. Se mantienen los JS registrados si hay entradas vinculadas; no se hace tree-shaking. Imports dinámicos, URLs no relativas y tipos de exportaciones quedan fuera de la garantía estática.
- `tools/game-export/game.js`, `editor/main.js`: detalle de fallo terminal del preview; falta contexto completo de asset/Actante/callback.
- `tools/product-audit.js`: 15 suites fijas Node, sin argumentos de operador, no ejecutan proyectos de usuario; fixtures temporales y dobles GPU donde corresponde. Unified Update las ejecuta al final, incorpora resultado y declara certificación integral pendiente.
- Referencia histórica única .184; A/B compara el mismo núcleo. Los 16 gates físicos previos no se cambian.

## Puertas pendientes

Autoría integral interactiva y roundtrip completo en WebGPU real; persistencia y exportación del bake authored; errores de scripts contextualizados; ejecución autónoma real y Play/Stop físico repetido; semántica completa de API; validación móvil real. El baker existente funciona en su alcance aislado, pero `src/assets/glb.js` rechaza `prepareImport`/`materialOverrides` junto con WGLM; `src/core/scene.js` rechaza serialización genérica de renders bakeados, y `src/assets/project-game.js` inicia con `bakingLights: off`. Resolver mediante contrato explícito de enlace, ownership, invalidación y formato existente, no mediante un botón ficticio o desactivar validaciones.

## Operador

START.bat → Unified Update → seleccionar krampus.glb → Ejecutar todas las pruebas → descargar un JSON .185. No CLI ni informes físicos separados. `productCertification.status` permanece pending; `passed` informa las pruebas ejecutadas, no certifica funcionalidades no probadas.

## Evidencia local

1095/1095 Node, 367 archivos JS verificados sintácticamente y 313/313 en la operación fija de producto. No sumar la sub-suite al total: repite pruebas seleccionadas. Los tiempos y la UI Chromium usan el entorno local; consultar el informe de entrega para resultados por auditoría. No confundir con WebGPU físico.
