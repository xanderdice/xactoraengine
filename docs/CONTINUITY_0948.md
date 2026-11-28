# Xactora Engine 0.9.48 — Continuidad

Base: ZIP real 0.9.47 SHA-256 `fadab6b6f2e09920d1525b37b33de4d96670044ff4ff861d82ff67a4075cd462`, 425 entradas, integridad correcta. El operador aprobó auditoría WebGPU nativa 0.9.47 (`passed:true`, `validationError:null`, `gameplayComponents`, `scriptBindings`, `gameCheckpoint`, `guidIdentity`, `guidReleased`, `released` true). No volver a solicitar esa auditoría.

0.9.48: START abre editor 8918; tipografía +10%, glow CSS por tema, cursorVisible de autoría en Inspector y preferencias (no documento), grilla 1m y AABB de selección de mundo, consolidación de bounds, precisión de columnas CSS. Ver EDITOR_0948.md para pruebas y límites. 812 Node, 253 sintaxis; sin nuevas dependencias ni módulos JS. Nueva auditoría nativa pendiente, `selectionVisiblePixels>0`, `handlesVisibleThroughDepth>0`, `cursorVisiblePixels>0`, `cursorHiddenPixels:0`. Proyectos externos, GUIDs, autoguardado, historial, scripts y gameplay conservados. ZIP sin validation/, temporales, dependencias instaladas.

Siguiente backlog: prefabs usando codec y assets existentes; input de gameplay, atributos de scripts y resto de F/G/H/I/A/J. La ejecución directa de módulos JS de proyecto sigue sin autorización específica de frontera de confianza. No habilitarla por inferencia. Conservar filosofía, reglas universales y los contratos descritos en CONTINUITY_0947.md.
