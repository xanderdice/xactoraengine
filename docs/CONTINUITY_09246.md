# Xactora Engine 0.9.246 — Memory & Stability Consolidation

## Base física comprobada

ZIP original .245 SHA-256 `664f94abfcd5bbfa4ed7a0c5738db7aace90f7f21b933d45672f6750cd85e9b5`; informe .245 SHA-256 `44a08624340d50961196f9ababe04bd5e975443fdaa7fac8218422351b6f7bd2`. `passed:true`, 16/16 checkpoint, producto 401/401 Windows Node v24.16.0, continuidad estricta y A/B histórico PASS. Nueve escenarios 1000/2500/5000 estáticos/física/animados, 59,9666–59,9993 Hz de simulación sin tiempo descartado; soak 300,0055 s PASS. Delta 119/121, 8228000→193852 B, 97,644% menos bytes de transporte, paridad binaria exacta, pico Worker delta 136000 B. Islas/adaptive no admitidos por hardware-hint, fuera de gates. Perfil reference-4gb no emulado, host 68047794176 B, 5 procesadores lógicos, deviceMemoryHint 32, no certificación de hardware low-end/móvil. ProductCertification pendiente, distinta de la suite Node.

Extracción local clips: 12308 B de origen, 2 clips, 17 rangos, 5084 B leídos, máximo 4068 B, definición exacta. Morph por rangos: entrada 13820 B, peak input 5880 B, cero copia extra geometría en Main y reservas finales cero. Krampus 34116444 B, 800000 triángulos, tres mapas BC7 4096² sin reducción de dimensiones. Heap natural a 0/1/5/10/30/60 s: 53158835/53427863/53430231/18660255/18662235/18664415 B; GPU final 14239620 B y retiro pendiente 0 B. Comparar heap de distintas corridas sólo como observación, no atribución causal al código o RAM física.

AGENTS.md leído íntegramente del ZIP original antes de modificar, SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`, protegido. Sin dependencias ni cachés persistentes nuevas, sin cambios de Clock, solver, compresión, shaders, GPU renderer ni API pública incompatible. Referencia histórica .184 intacta.

## Implementación y decisiones

- `src/assets/glb-data.js` y `src/assets/glb.js`: constructor existente de clips se ejecuta por animación y todos sus rigs consumidores. Sólo import runtime y extracción independiente optan por liberar arrays TRS originales inmediatamente. La preparación CPU síncrona mantiene sus listas de tracks originales y semántica; morph tracks quedan en sus mapas, clips y metadata preservan sourceIndex, nombre, duración y orden. Los drivers cierran el generador en fallo/cancelación. Se liberan reservas de timestamps de canales omitidos, inverse bind decodificada y remapeo temporal después de su último consumidor. Los oráculos validan límites, paridad y cancelación; no se fuerza GC.
- `src/animation/pose.js`: tamaño explícito de esqueleto (234 B/joint: Int16 parent, Float32 rest TRS y tres matrices 4x4). Se reserva antes de crear, con scratch de 64 B y copia temporal inverse bind por separado. No es un inventario de objetos JS, nombres ni memoria nativa. La reserva del esqueleto pasa de antes no contabilizada a contabilizada; no confundir incremento de cobertura con una fuga.
- `src/physics/physics.js`: helper común para las tres grillas explícitas, sin cambiar cálculo físico. `src/core/simulation-worker-runtime.js` agrega siete contadores numéricos en timing ya existente, sin solicitudes nuevas ni recorrer World: buffers de timing 1920 B, delta base/scratch, grillas, assets/poses del último frame, buffers compartidos del auxiliar (control + data), scratch del coordinador. `src/engine.js` incorpora última medición a memoryReport (null si no disponible). La cifra delta ya existente se solapa con el nuevo campo; no sumarlos. No abarca todo el heap Worker, otros Workers, stacks, Chromium/driver o memoria de GPU física. `editor/memory-trace.js` y soak registran los campos. Auditoría de transporte verifica que el camino full libera base y el delta coincide con su contabilidad, preserva paridad exacta y presupuesto anterior.
- `editor/audits/texture-audit.js`: revisión detectó un bug del oráculo .241–.245 en restauración combinada, que sólo comprobaba R. Ahora valida R/G/B para panorama y cada cara/mip con el mismo umbral .035; el scope GPU también cubre `env.prepare()` del cubemap y despacho. No cambia código HDR de runtime. Los otros oráculos HDR ya validaban RGB. Se requiere WebGPU real para validar este cambio de auditoría.
- `tests/parallel-physics.test.js`: reemplaza una espera fija de 150 ms y pasos síncronos posteriores por espera acotada del estado READY/DONE durante inicio y warmup (mismo límite de 2000 ms desde el despacho), sin consumir ni alterar estado del auxiliar. Mantiene exactamente los criterios de actividad, paridad, bytes, fallback y tiempo; no cambia la física ni política. La contención histórica puede agotar la ventana antes de que el helper complete el arranque; no se afirma haber probado la causa de cada fallo anterior. La prueba debe fallar si no hay readiness, no se simula éxito.

## A/B reproducible

`node tests/glb-animation-memory-benchmark.mjs <raíz>` con cada ZIP extraído. Node 22.16.0, una ejecución por versión; robot real como rig, 64 clips sintéticos, 5 tracks por clip, 2048 claves por track. Lee los mismos accesores CPU y compara hash de definición de todos los clips, joints y inverse binds. No GPU, no heap físico ni latencia certificada.

| Métrica | .245 | .246 |
|---|---:|---:|
| Peak decoded reserved | 25167186 | 12782306 |
| Reserva al terminar preparación | 25167168 | 12585680 |
| TRS crudo vivo al terminar preparación | 12582912 | 0 |
| Clips compilados | 12583808 | 12583808 |
| Esqueleto explícito (antes no cargado en reserva) | 1872 | 1872 |
| SHA-256 | c42cb439e8b1dacabf8b78a9fb11ee172b96b3125d22f1644a5a623d7e3c3bda | idéntico |

Peak -49,21%; reserva final 0 después de liberar el trabajo. El runtime .245 liberaba TRS al finalizar la preparación; la mejora .246 acorta la vida dentro de la preparación, no supone que .245 conservaría 12 MiB tras finalizar toda la importación. Una medición temporal 1260,78→906,05 ms, no atribuir mejora de velocidad a una sola corrida.

## Pendientes y criterio de checkpoint

Priorizar congelar checkpoint funcional de desarrollo si pasan 16/16 gates físicos y suite de producto. La certificación de producto y hardware objetivo se mantiene independiente. No cambiar contratos de HTTP Range sin identidad fuerte/consistencia, ni staging BC7 regional sin paridad de mipmap y presupuesto, ni recuperación GPU asíncrona sin una estrategia transaccional compatible. No se introduce backing adicional ni persistencia. Contabilidad Worker explícita ampliada pero no exhaustiva; objetos públicos aún referenciados pertenecen al llamador. No forzar GC, no transferir toda la lógica a VRAM. Revalidar con única acción Unified Update Lab, no pedir pruebas por separado.

## Validación automatizada de la candidata

Linux Node v22.16.0: focalizadas finales 93/93 (GLB, animación, morph, memoria, HDR, Worker, delta, auxiliar de física y A/B). `npm test` 1245/1245, 0 fallos, canceladas, omitidas ni todo; 221343,40 ms. Suite fija `auditProduct()` 403/403, sin errores de protocolo, fallos ni omisiones; 112002,26 ms. `npm run check` 387/387 archivos JS; `node --check tests/glb-animation-memory-benchmark.mjs` PASS. Prueba de auxiliar de física aprobada tanto en la suite focalizada como en la integral, sin cambio del runtime ni sus umbrales. El intento inicial de lanzamiento de la regresión se interrumpió sin resultado por el límite de ejecución del entorno; se contabiliza sólo la ejecución completa, no se trata como prueba aprobada ni fallo funcional.

Se preservan 114 de los 120 archivos de `src/` byte por byte; los seis cambios de núcleo están descritos arriba. Candidata validada en desarrollo, no certificada físicamente.
