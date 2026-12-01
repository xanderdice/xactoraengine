# 0.9.130 — Packaged Worker Manifest Fix

## Causa y corrección
El informe del operador muestra que Play multihilo 0.9.129 falla en `scenePlan` antes de abrir el Worker. El exportador guarda un manifiesto de recursos derivado (`scene.assets`); `ProjectResources.prepare` carga los assets por ID, pero `openProjectGame` entregaba ese mismo documento al contrato de proyección experimental que exige v2 sin manifiesto gráfico no vacío. La prueba anterior usaba un documento sintético sin manifiesto, por eso no detectó la incompatibilidad.

`openProjectGame` elimina exclusivamente el manifiesto derivado del documento de ejecución en memoria después de preparar los recursos en el renderer, validando que sea un array si existe. Mantiene el registro residente, los GUIDs, referencias de materiales/mallas/modelos, `releaseUnused` y la validación del codec. No altera el empaquetador, archivos authored, formato persistente, modo convencional, permisos ni Clock. No se envían recursos gráficos al Worker. El codec headless conserva la restricción original, incluidos documentos v1 no admitidos.

El aviso de foco se trata por separado: `game.js` enfoca el canvas solamente si hay activación de usuario, antes de operaciones asíncronas. En el arranque automático o desde el padre puede ser necesario hacer clic en el canvas para utilizar teclado. No se amplían permisos ni se desactiva política de navegador.

## Evidencia
- Prueba de regresión `tests/engine-lifecycle.test.js`: exportador real genera escena con material authored, manifiesto no vacío y tres objetos que comparten material. Antes del cambio reproduce exactamente el mensaje y stack de 0.9.129. Después, abre con Worker Node real y GPU simulada, conserva identidad compartida, pausa/paso/reanudación, Clock local inactivo, cambia a escena sin recursos externos y libera el material, vuelve a cargarlo, cierra y verifica archivos original y empaquetado byte-idénticos. La prueba anterior queda ampliada, no eliminada.
- `npm test` 979/979; `npm run check` 299/299; `tests/game-export.test.js` 7/7; `tests/runtime-entry.py` código 0 (incluye controles y laboratorio con GPU simulada). No se reejecutan las otras tres suites Chromium ni se certifica el iframe HTTP real o GPU física; la comprobación del foco físico queda pendiente. No se ha probado la escena concreta del operador.
- Dos archivos productivos corregidos: `src/assets/project-game.js` y `tools/game-export/game.js`. Sin nuevos módulos, dependencias, shaders, relojes ni relajación del aislamiento. AGENTS.md conserva SHA-256 3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e; Clock byte-idéntico. ZIP sin validation/.

## Siguiente
Probar Play multihilo en la misma escena del operador. No repetir Unified Update para esta corrección de integración. Las restricciones de scripts authored Worker, audio, topología dinámica y streaming siguen vigentes; no hay certificación general ni activación automática.
