# Continuidad 0.9.199 — Adaptive Parallel Physics

## Base y contratos

Base: ZIP .198 y su Unified Update físico completo: PASS funcional, producto 319/319, checkpoint 14/16 (importTiming y simulationContinuity pendientes). .196 mantiene 15/16 como mejor evidencia física anterior; .184 es referencia A/B congelada. AGENTS.md idéntico byte a byte (SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`). No cambiar Clock, dimensiones, shaders, presupuestos existentes ni criterios del checkpoint. JS ES Modules, cero dependencias nuevas. Todos los ensayos físicos se ejecutan con una sola acción de Unified Update y un informe JSON.

## Implementación

- `src/physics/parallel-contacts.js`: partición de contactos actuales mediante componentes conexas, incluyendo aristas conservadoras de articulación aunque no estén tensas. Recalcular en cada paso admitido, conservar orden de pares por carril, repartir sólo componentes independientes; sin migración de propiedad. Un único auxiliar anidado del Worker autoritativo. Barrera de hasta 8 ms exclusivamente en el Worker, fallback local del subconjunto intacto, nunca repetir el subconjunto ya resuelto. Articulaciones conservan solver serial y orden original después de consolidar contactos.
- `src/physics/contact-worker.js`: reutiliza el núcleo numérico existente. Sin mundo completo duplicado, reloj, GUID o WebGPU. Buffers compartidos reutilizables; no se transfiere payload binario de trabajo, aunque sí se empaquetan números y se envían mensajes de control. Restricciones conservadoras de formas, velocidades, observadores, streaming, jerarquía y colisiones estáticas; fallback serial cuando no se demuestra independencia. Integración de movimiento lineal admitida para 1.000–5.000 cuerpos primitivos y hasta un collider estático simple. Priorizar contactos sobre movimiento cuando el paso anterior tiene suficientes contactos y no hay estáticos.
- `ResourcePolicy`: admisión para aislamiento de origen, >=4 procesadores lógicos y >=4 GB estimados; máximo 4 MiB explícitos dentro de margen disponible, revocación con reservas de importación, actividad de recursos muestreada en captura, liberación al cerrar/pausar. No equivale a memoria física total. 2 calentamientos especulativos sin barrera ni publicación; 8 muestras de base y candidato para rechazo por latencia (mediana y máximo de 8, tolerancia de cola 5%). No presentar como garantía de rendimiento ni como ajuste continuo a toda posible escena. Los carriles rechazados se desactivan durante la sesión.
- `cooperative-work.js`: ceder CPU al alcanzar presupuesto también con editor visible y motor detenido. Sin tocar el reloj. Pendiente medir rAF físico; .198 registró 300,04 ms de intervalo máximo sin scripts atribuidos en el peor LoAF.
- `adaptivePhysics` en el mismo informe, independiente de las ventanas del checkpoint: fixture con suelo continuo y fixture de contactos/articulaciones cambiantes, 1.000/2.500/5.000, 40 pasos, comparación serial/adaptativa en orden alterno, igualdad binaria de matrices y estado Float64, conteos físicos iguales. Los errores de paridad invalidan PASS funcional. `not-admitted` no demuestra rendimiento. `physicsIslands` previo se conserva. `physicsParallel` en informe del runtime. `assessCheckpoint` idéntico.

## Evidencia local definitiva (Linux, Node 22.16.0)

| Cuerpos | Escenario | P50 serial/adaptativo (ms) | P95 serial/adaptativo (ms) | Pasos paralelos | Paridad |
|---:|---|---|---|---:|---|
| 1000 | Suelo | 1.107 / 2.213 | 1.850 / 6.619 | 8 | Exacta |
| 1000 | Islas | 2.704 / 3.896 | 5.842 / 9.463 | 8 | Exacta |
| 2500 | Suelo | 5.125 / 4.035 | 6.835 / 8.114 | 8 | Exacta |
| 2500 | Islas | 7.901 / 10.235 | 11.797 / 24.856 | 8 | Exacta |
| 5000 | Suelo | 11.295 / 9.023 | 15.893 / 17.091 | 8 | Exacta |
| 5000 | Islas | 15.011 / 18.360 | 20.095 / 62.044 | 8 | Exacta |

240 pasos comparados, 48 realmente paralelos, sin fallos de barrera en esta corrida. El tiempo de la ruta adaptativa incluye sus pasos de calentamiento, prueba y retorno serial (28 muestras, no 28 pasos paralelos). Todos los carriles de prueba fueron rechazados por latencia; no confundir paridad con ganancia sostenida. Máximo de memoria explícita de trabajo registrada en esta corrida: 360.004 bytes compartidos + 80.000 bytes de arrays del coordinador; no contabiliza todo el heap nativo o JS. Payload binario transferido entre coordinador y auxiliar: 0; se siguen empaquetando estados en memoria compartida. Snapshots Main/Worker mantienen formato y transferencia originales. No se ejecutó GPU física en este entorno. Pruebas Node 1138/1138, suite producto 319/319, sintaxis 374/374.

## Próxima validación y límites

Abrir START.bat, Unified Update Lab, seleccionar Krampus y ejecutar todas las pruebas una sola vez. Entregar únicamente `xactora-unified-update-0.9.199.json`. Analizar `adaptivePhysics.runs`, `workerScene.scalability` y `physicsParallel`, tiempos de GPU y rAF/importación, sin rebajar gates. No certificar 60 Hz ni checkpoint 16/16 antes de evidencia física. Escenas con múltiples estáticos, formas complejas, streaming, observadores, dependencias no compatibles, cuerpos dormidos y otras exclusiones siguen en solver serial. No hay migración de autoridad ni resolución de articulaciones distribuida. La reducción de transferencias nuevas es respecto a copiar los payloads del auxiliar, no una reducción medida de snapshots existentes. Producto integral (bake arbitrario, interacción real del editor y standalone WebGPU) pendiente.
