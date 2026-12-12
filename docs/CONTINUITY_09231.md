# Xactora Engine 0.9.231 — Play Focus Delegation

Base 0.9.230 preservada. AGENTS.md idéntico al del operador, SHA-256 b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b. CODING_RULES.md ausente.

## Incidente y solución

El operador reportó `Permissions policy violation: focus-without-user-activation is not allowed in this document` en `tools/game-export/game.js:26` durante Play. El juego integrado solicitaba foco antes de que el editor recibiera su estado playing. Se elimina ese intento redundante. El editor delega foco sólo si su documento tiene foco y el iframe queda activo; el receptor valida origen y emisor existentes, estado running, inspector cerrado y foco del documento. En una pestaña independiente el canvas se enfoca si el documento tiene foco. Si el navegador impide la delegación, un clic real en el canvas permite recuperar foco. No se relaja sandbox ni Permissions Policy, ni se cambian Input, shaders, Clock o Worker.

## Evidencia

Node: 40/40 en game-export, editor-preview y physics-ab. Chromium 144: controlador exportado con Input real y sesión simulada; teclado real, arranque, pausa, reanudación, iframe del mismo origen y mensajes de origen simulado, sin solicitud de foco previa a delegación. No certifica el comportamiento de la política cross-origin de Chromium reciente; comprobar en el navegador del operador. Sin certificación física WebGPU ni regresión integral. El log de memoria reportado por el operador es parcial y no permite diagnosticar todo el ciclo.
