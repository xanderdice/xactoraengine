# Continuidad 0.9.187 — Product Reliability

Base .186; referencia A/B .184 sin cambios. AGENTS.md exclusivo del operador; SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

## Corrección y evidencia

El informe .186 indica 13/16 gates, 316/317 producto; ECONNRESET en el test de 10.000 actantes. Causa probable: cierre HTTP mientras el cliente todavía transmite. No reproducida en Linux. Para JSON que excede el límite, liberar los chunks retenidos y consumir sin almacenar hasta un techo de descarte (límite de admisión más SCENE_LIMIT) durante un máximo de 10 s después de detectar exceso. Solicitudes por encima del techo se rechazan inmediatamente; no se garantiza recibir un 413 limpio en clientes que excedan ese techo o no terminen dentro del plazo. Sin cambiar límites de admisión, operaciones permitidas ni seguridad loopback. La prueba original no se modifica. Nueva regresión para HTTP chunked.

Validación Linux Node 22.16.0: npm test 1100/1100; auditProduct 318/318; npm run check 369 archivos. No es certificación Windows, navegador ni GPU. src/ intacto; sin cambios de física, Clock, renderer, WGSL, snapshots, texturas o presupuestos.

## Pendientes bloqueantes para 1.0

- Confirmar functional en Windows Node 26 mediante informe completo .187.
- simulationContinuity: .186 27.55 Hz en fixture 5000 actantes, analizar hot paths y competencia entre hilos con medidas equivalentes; mantener 60 Hz, deuda y exactitud originales.
- importTiming: .186 gap rAF 216.645 ms, callback gap 232.52 ms, fence RGBA 233.475 ms coincidente; no prueba causal. Medir trabajo GPU y bloques CPU sin retirar fences ni disminuir calidad o presupuestos para aprobar.
- Certificación de editor, bake authored, materiales .mat, exportación autónoma, API, HDR y móviles según continuidad .186 y roadmap. No declarar 1.0 ni 16/16 sin evidencia.

## Operador

START.bat → Unified Update Lab → seleccionar Krampus → ejecutar todas las pruebas → descargar el único JSON `xactora-unified-update-0.9.187.json`. No comandos separados. No modificar AGENTS.md.
