# Xactora Engine 0.9.139 — Packaged Rigid Prefab Catalog

## Base y alcance

Sobre ZIP .138 aprobado: SHA-256 `ea13f6958f2892d0f64fc24eea00d1e27d2c98fcfdf6e543d4935aee22cbae7a`. Informe físico completo .138 global PASS; prefabTopology 3 instancias, 6 GUID, 16 estados exactos, 488 B retenidos hasta fence, liberación y recursos compartidos PASS. Cadencia media 60,014 envíos/s, no FPS de pantalla; una ventana fence media 17,755 ms frente a otras 4,25–4,43 ms, cero omisiones. Worker 599/600 durante bloqueo, 600 totales, cero descartes. Sin nueva prueba audible.

## Contrato

Archivo > Exportar juego > Prefabs de ejecución: marcar archivos y guardar selección para Play y exportación. `runtimePrefabs` opcional en manifiesto .xac, `prefabs` opcional en game.json. Exportación puede reemplazar lista sin guardar. No incluye todos los prefabs automáticamente; no amplía permisos. `SceneManager.instantiatePrefab(guid,{parent})` resuelve catálogo previamente validado; documento v1 sigue admitido. Empaquetador recoge assets y scripts mediante ruta compartida, copia archivos originales sin alterarlos, exige confianza para scripts y revierte exportación fallida. La previsualización empaquetada utiliza el mismo empaquetador. ProjectResources prepara los assets del catálogo y conserva sus dependencias durante cambios de escena; no carga ni decodifica por instancia. Worker recibe catálogo al iniciar sesión, usa handles residentes de malla/material y codec existente. Conserva protocolo estructural, GUID no reciclado durante sesión, fence de retiro. Límites: 1000 prefabs, 2 MiB por archivo, 8 MiB total de documentos, 10000 nodos de plantilla. No confundir con presupuesto GPU. Worker con catálogo exige escena v2 rígida, no GLB nativo; sólo componentes del subconjunto dinámico existente. Sin carga diferida, sin prefab vinculado. Main mantiene compatibilidad y default.

## Verificación

- `npm test`: 998/998, 0 errores (22,55 s en ejecución final). `npm run check`: 299 JS, PASS. `python tests/runtime-entry.py`: PASS, Chromium GPU simulada, controles, cancelación, descarga de informe y contadores. No WebGPU físico nuevo.
- Prueba game-export: selección, IDs inválidos, duplicados, confianza, exclusión de no seleccionados, bytes authored intactos, override vacío, main diez cambios de escena sin releer prefab/material, instanciación exportada por GUID en Worker Node real con transporte de URL y renderer simulados; destrucción, regreso a escena, GUID diferente, liberación. No prueba específica de selección UI con Chromium ni Play físico.
- Laboratorio único: `workerScene.prefabCatalog`. Dos prefabs, material residente ausente en escena inicial, 3 instancias, 6 GUID, 6 espejos retirados, 6 polls sin gráficos, 16 estados main/Worker exactos; fence simulada 488 B, compartidos, Clock intacto, liberación PASS. Catálogo JSON equivalente 1843 B en init. Layout JSON equivalente 3269→3373 B (+3,18%) en fixture con catálogo/material distinto; no bytes wire ni comparación de rendimiento de juego. Snapshot no incorpora documentos del catálogo.
- Cinco aperturas por modalidad en fixture Node, sin catálogo y con catálogo de dos documentos; mediana 79,507→83,890 ms (+5,51%, +4,383 ms). Orden fijo, escena y recursos distintos, dispersión (catálogo 79,79–116,65 ms); no inferir mejora o penalización causal de FPS. Preload explícito aumenta working set residente según selección; memoria real/móvil no certificada.
- AGENTS.md SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`, Clock `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3`, intactos. Sin dependencias nuevas ni módulos nuevos.

## Pendientes

Validar informe físico y flujo de autoría Play/export; GLB dinámico y carga diferida/streaming requieren preservar ownership, identidad y poses. Inspector remoto, API/imports, altas de otros componentes, audio audible, benchmark real y adaptación todavía abiertos. No declarar producción universal.
