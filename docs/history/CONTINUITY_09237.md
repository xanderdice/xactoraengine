# Xactora Engine 0.9.237 — Selective HDR Residency (candidata)

Base preservada: 0.9.236, SHA-256 `815175c78bfe7947c40c6cc04f69c80f263b8997e770122944b85dbcbfda7a16`. Informe físico 0.9.236 complete, passed true, 16/16, continuidad estricta pass, producto 350/350, physicsAB y concurrentPhysicsAB true. HDR BC6H nativo: error relativo 0.0009765625, 36 caras/mips, liberación. PhysicsIslands y adaptivePhysics no admitidos. No certificación móvil ni de memoria física. AGENTS.md intacto SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`.

## Cambios

- `prepareEnvironmentHDRStream` admite `includeSky` y `includeIBL`; el segundo evita reservas de acumulación, SH, GGX y compresión de perfiles al reconstruir solamente el panorama.
- `ProjectResources` utiliza el tipo de fondo de la escena para omitir el panorama al cargar un fondo sólido; conserva únicamente una función de reapertura por identidad, no el binario del archivo. `loadHDR` conserva reapertura por URL y respeta `background=false` en la carga inicial.
- `EnvironmentManager` retira panoramas recuperables ocultos o reemplazados tras la cola GPU y solicita una nueva lectura cuando se reactivan. Una solicitud activa por asset; aborta solicitudes obsoletas, espera retiros antes de readmisión y evita reintentos por frame. Fallback IBL durante la carga; informa `not-required`, `loading` y `reload-failed` además de límites existentes. La dimensión debe coincidir al reabrir; se presupone contenido estable de la identidad del asset (sin hash de contenido nuevo).
- Se conserva IBL y SH durante los cambios de visibilidad. Se conserva ownership para fuentes no recuperables. Renderer cancela el entorno activo al destruirse. Editor indica estado de residencia al reconstruir el Inspector; no se añade polling de interfaz. No hay cambios de formato de escena, permisos, caché BC7 o algoritmos de iluminación.
- Unified Update Lab comprueba liberación/restauración física del panorama, lectura única y conservación de la identidad del cubemap/SH. No se alteran criterios previos. Identidad candidata A/B actualizada; referencia histórica intacta.

## Medición de desarrollo

Node 22.16, GPU simulada sin retener copias de uploads, lectura de archivo de 64 KiB por chunk, panorama meadow_2_8k.hdr (8192x4096). Una corrida por camino, tiempos diagnósticos no certificación; hubo otras pruebas en el equipo durante la medición. Sólo reservas explícitas, no heap ni RAM/VRAM físicas.

| Camino | Fondo GPU contabilizado | IBL CPU retenido | Pico reserva decoded | Tiempo |
|---|---:|---:|---:|---:|
| 0.9.236 completo | 33554432 B | 175968 B | 7188792 B | 8685 ms |
| 0.9.237 sólo IBL | 0 B | 175968 B | 6762572 B | 5167 ms |
| 0.9.237 recarga sólo panorama | 33554432 B | 0 B nuevos | 458988 B | 3854 ms |

Pico input en los tres 327684 B; al finalizar input y decoded 0 B. El benchmark prepara assets pero no mide la textura IBL GPU que se asigna después en EnvironmentManager. Producto 354/354, pruebas focalizadas HDR/environment/scene-settings/A-B 50/50, sintaxis 386 JS. Pruebas nuevas: retiro, recuperación, cancelación/reemplazo, no rebake y carga inicial de escena. La primera ejecución de producto detectó un uso innecesario del método de actualización en fixtures no HDR; corregida con condición de existencia de origen recuperable y suite repetida completa. No se cambiaron criterios anteriores.

## Pendientes

Repetir Unified Update completo en WebGPU real. No se ejecutó regresión integral adicional. La API síncrona setHDR no se unificó: no tiene origen recuperable ni admite yield, por lo que cambiarla exige decidir contrato sin romper consumidores. Las variantes IBL comprimidas se siguen reteniendo para cambios inmediatos de calidad. Optimización de esta residencia CPU, ASTC, seis caras, devicePixelRatio y efectos gráficos pendientes. No se afirma certificación visual ni física de la candidata.
