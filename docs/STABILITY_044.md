# 0.4.4 — Cierre de validación del runtime (candidata)

- Native 0.4.3: 232 passed, one blocking City runtime smoke timeout, three known experimental UV2 failures, 22 skipped. Mountain and Lighting Lab game/lifecycle passed (74 frames, 69 fixed steps, 28 GPU resources released, 8076→0 tracked bytes). Weather exact in all three. City timeout cause not established. No completed ten-minute sweep in supplied logs.
- Existing smoke audit now rejects hidden tabs immediately, propagates engine errors, and reports progress on timeout (same 8-second watchdog). The isolated device loss audit is attempted even after a smoke failure; the failure remains blocking. The long sweep displays active seconds and cannot be silently cancelled by audit buttons. Runtime src byte-identical; no new shaders, managers or dependencies. 609/609 Node tests; 215 syntax checks. Native 0.4.4 pending.
- START.bat 8404. City isolated smoke and Mountain completed ten-minute session are the remaining desktop validation tasks. Keep tab visible; wait for completion then download full report. Mobile remains unqualified; B–J unchanged; Path Tracing Baker deferred. See docs/STABILITY_044.md and validation/release-0.4.4.json.

## Evidencia y límites

No se modifica el runtime ni los shaders. Las pruebas nuevas reproducen pestaña oculta antes/durante la fase y error de render simulado; verifican parada del loop, limpieza del listener y restauración del callback. No se afirma haber reproducido la causa original de City ni ejecutado WebGPU nativo en este entorno. El fallo sigue siendo bloqueante hasta un nuevo resultado satisfactorio. El guard de giro solo protege las acciones registradas y Run All, no evita cerrar/recargar la página. No representa una prueba de VRAM total ni certificación móvil.

| Escena | GPU post P50 / P95 ms .43 | Δ P95 vs .42 (sesiones distintas) |
|---|---:|---:|
| City | 2.752512 / 3.145728 | +14.29% |
| Mountain | 1.769472 / 2.162688 | -2.94% |
| Lighting Lab | .524288 / .851968 | +62.50% |

El código del runtime no cambió entre versiones: no atribuir variaciones de sesión al código. Mantener el contrato limitado de STABILITY_043.md, el LOD UV2 experimental opt-in y la visibilidad ordenada por defecto. Cierre desktop requiere evidencia de sesión prolongada y repetir el smoke de City; una vez superados, avanzar a B sin iteraciones adicionales de diagnóstico sin evidencia.
