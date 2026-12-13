# Xactora Engine 0.9.140 — Mixed Rigid / Native GLB Runtime

## Base

ZIP .139 SHA-256 `5d237769307fc8d8fd7df1a2b777275c3722cf4daffb0b7ad86a7e2e91a730e0`. Informe físico .139 completo global PASS; catálogo 2 prefabs, 3 instancias, 6 GUID, 16 estados exactos, 488 B retenidos hasta fence, recursos compartidos y liberación PASS. 482 envíos en 8,0275 s (60,04/s; no FPS de pantalla), cero omisiones; fence media por ventana 3,994–4,485 ms. Worker 599/600 durante bloqueo y 600 totales, cero descartes. Sin nueva evidencia audible.

## Contrato y alcance

El modo Worker de Play/export activa topología dinámica rígida también en escenas v2 con GLB authored existentes. Catálogo residente de prefabs rígidos por GUID compatible con estos modelos. La simulación es propietaria de su World, Clock, scripts, físicas y animaciones; los recursos gráficos siguen en renderer. Las altas y bajas rígidas no cambian identidades nativas ni crean otro Animator visual. Se conservan el orden de rigs, matrices locales de descendientes, pose y morph; el layout revisionado actualiza offsets de la sección de deformación y del bloque visual, descarta historial incompatible y reinicia la continuidad. Se validan las identidades y offsets antes de publicar cambios. Al abortar, la proyección difiere destrucción de propietarios nativos y rebuild según las fences existentes. No se permite crear o destruir modelos nativos completos en caliente, cambiar su jerarquía interna ni añadir Actantes bajo modelos nativos. No se permiten nuevos assets no residentes, altas de luz/cámara/audio, cambios de origen ni streaming. Los GUID de runtime destruidos no se reutilizan dentro de una sesión; no se modifica la restauración authored entre sesiones. Main sigue disponible y predeterminado. No hay selección adaptativa todavía.

## Evidencia

- `npm test`: 998/998, 0 fallos, última ejecución 19,87 s. Se ampliaron pruebas existentes sin quitar aserciones. `npm run check`: 299 JS PASS. `python tests/runtime-entry.py` PASS con GPU simulada antes de añadir las tres aserciones negativas del laboratorio; repetición final no terminó dentro del límite de ejecución. No certificación nueva de GPU física ni móvil.
- Worker Node real, renderer de producción con GPU simulada: `workerScene.mixedTopology`, tres modelos nativos (dos activos, uno deshabilitado), 36 targets y 9 espejos nativos; tres instancias de prefab, seis GUID y seis espejos rígidos retirados; seis consultas sin captura gráfica, 16 estados rígidos y 12 comparaciones de matrices/paletas/morph con error cero; tres cortes de layout, dos muestras con interpolación recuperada, tres layouts inválidos rechazados (nodo nativo omitido, offset pose, offset morph), 488 B retenidos hasta fence; liberación, recursos compartidos y Clock local PASS. Se incorpora readback de seis vértices/muestras de malla al mismo laboratorio para validación física por operador, no ejecutado con GPU física aquí. Referencia nativa proviene de fixture convencional/Worker exacta previamente comprobada, más referencia rígida convencional.
- Prueba de empaquetado mixto: export con GLB y catálogo contiene ambos y scripts; se conserva el documento authored. Ejecución mixta comprobada mediante el runtime del motor con Worker Node real y GPU simulada, no Play/export mixto en navegador físico. Se mantienen rechazos de reparentado nativo en ambas modalidades y las pruebas originales de exportación.

## Medición aislada

Misma candidata, layout fijo frente a dinámico, tres ejecuciones por modalidad intercaladas, 60 pasos de calentamiento y 300 pasos + exchange por ejecución; tres GLB nativos con skin y morph, sin cambios de roster. Worker Node real, no render. Medianas de P50/P95 y acumulado de cada ejecución (ms):

| Targets | P50 fijo / dinámico | P95 fijo / dinámico | Total fijo / dinámico | Bytes gráficos |
|---|---|---|---|---|
| 37 | 0,152903 / 0,151922 (-0,64%) | 0,520159 / 0,331486 (-36,27%) | 72,150 / 60,592 (-16,02%) | 7564 / 7564 |
| 517 | 0,146765 / 0,206262 (+40,54%) | 0,429939 / 0,331728 (-22,84%) | 56,362 / 68,124 (+20,87%) | 72844 / 72844 |

Dispersión amplia y resultados contradictorios; no establecer causalidad, mejora de FPS ni criterio adaptativo a partir de esta prueba. El layout mixto en prueba de churn suma 18247 B equivalentes JSON de rosters (no wire, no incluye descriptores de pose/morph). No hay datos de coste térmico ni RAM/VRAM físicas.

## Integridad y cierre

AGENTS.md `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e` y Clock `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3` intactos. Sin dependencias ni módulos productivos nuevos. No eliminar main ni guard nativo hasta disponer de reemplazo probado. Bloqueos pendientes del multihilo: instanciación/destrucción GLB y reconciliación de rigs, recursos bajo demanda/streaming, paridad API/Inspector, benchmark de juego real y selección adaptativa basada en evidencia; audio audible, estabilidad prolongada y móvil. No declarar el multihilo terminado ni ampliar otros efectos en esta fase.
