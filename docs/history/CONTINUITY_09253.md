# Xactora Engine 0.9.253 — Scene Inspector Layout

Base .252 ZIP SHA-256 `f8593c44c5b6223fe31efda3ebac63170f7bbb34408b08251346f4ede6f91ebf`. Informe físico .252 SHA-256 `6e9a04ad4e7b31ffeea94f6f04973441bc9c6c4a98e46800e18ca953b0cdb15e`: PASS 16/16, continuidad estricta PASS, producto Windows 422/422, híbrido nativo PASS. Conservar .252 como checkpoint físico. Los estados de candidata en su continuidad histórica preceden a ese informe.

## Cambio solicitado

`editor/scenes.js`: dentro de Environment, presentar background, lighting y shadows consecutivos al mismo nivel. Después globalIllumination, volumetricLighting, lightmapping, fog, weather y wind. Rendering y physics conservan sus grupos. Reutiliza `section` y `group` existentes y los descriptores del esquema. Las rutas de commit siguen siendo `environment.background`, `environment.lighting`, `shadows` y las restantes rutas originales. No cambia escena serializada ni API. `src/` íntegro (123/123 archivos), coreTreeSHA256 `d108f245bbf30db027efa5a328d0d671fd89024a861bcc66b6e799ec6836872e`. AGENTS.md leído íntegramente e intacto SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Referencia histórica .184 y los criterios de Unified Update no cambian. Sólo se actualizan etiquetas de versión del laboratorio.

## Validación

Prueba DOM real Chromium `tests/editor-scene-settings.py`: PASS, comprueba orden de secciones hermanas, cambios HDR/cubemap y rutas de iluminación y sombras, controles e iconos, anchos 180/220/320/460 px. Se actualizan selectores antiguos por la existencia de dos fuentes IBL y dos creadores de cubemap desde .252; no se relajan oráculos. Pruebas Node focalizadas: 48/48 (editor, inspector, scene-settings, independencia, referencia A/B).

No se modifica el renderer ni se repite la auditoría física completa por un cambio exclusivamente visual. No declarar .253 físicamente ejecutada. Pendientes y contrato de entorno: [continuidad .252](CONTINUITY_09252.md); certificación física low-end/móvil/producto y medición de video real siguen pendientes.

Suite oficial Linux Node v22.16.0: 422/422 PASS, cero fallos, omisiones, cancelaciones o todo. Sintaxis JavaScript: 392/392. Regresión integral distinta de la suite de producto no repetida por el alcance visual; prueba física .252 no se atribuye a una ejecución .253.
