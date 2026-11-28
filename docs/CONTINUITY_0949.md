# Xactora Engine 0.9.49 — Continuidad

Base real 0.9.48, auditoría WebGPU nativa aprobada por operador (`passed:true`, `validationError:null`, `selectionVisiblePixels:106`, `handlesVisibleThroughDepth:381`, `cursorVisiblePixels:48`, `cursorHiddenPixels:0`, `gridOccludedPixels:0`, `gameCheckpoint`, `scriptBindings`, `gameplayComponents`, `guidIdentity`, `guidReleased`, `released` true). No volver a exigir auditoría de 0.9.48.

0.9.49: viewport maximizado entre menú y footer incluso en tamaños estrechos, HUD cerrable/reactivable mediante Ver y preferencia existente, opacidad .45/1, Frame en ms desde `engine.frameTimeMs`, glow CSS visible por tema. Ver EDITOR_0949.md para contratos, pruebas y limitaciones. 812 Node, 253 sintaxis, Chromium DOM completo, assets y virtualización aprobados. Sin cambios en src/tools, sin dependencias nuevas, no se tocó START 8918, proyectos externos ni escena. GPU nativa 0.9.49 pendiente. ZIP sin validation/, temporales ni node_modules.

Próximo bloque funcional: prefabs reutilizando codec, referencias de assets y GUIDs; input de gameplay, atributos de scripts y resto F/G/H/I/A/J. No habilitar ejecución directa de módulos de proyectos sin autorización específica de confianza. No confundir glow CSS con bloom de escena, ni Frame con GPU ms. Mantener filosofía y contratos de CONTINUITY_0948.md y anteriores.
