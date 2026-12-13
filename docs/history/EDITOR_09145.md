# Checkpoint 0.9.145 — Deferred Lifecycle Hardening

Base 0.9.144 SHA-256 `86f1944fc1a1378d4166e2f08deb422727f65ee35ca6296a0385c7b9b33e603a`, aprobada por segundo informe completo del operador (`xactora-unified-update-0.9.144(1).json`, SHA-256 `ee43af90a92a2273be9fd0e5fb1968b0ef79e6567f5b189e97ac4543b42c1a47`). El primer intento interrumpido por pestaña oculta no era una regresión.

## Evidencia física de la base

PASS global; 16 escenarios CPU, 70 de cámara, 599 pasos Worker durante bloqueo de 10 s y 600 totales, cero tiempo descartado. Inspector: siete entradas inválidas rechazadas, Clock intacto. Admisión diferida de plantilla GLB: tres pasos esperando, 36 GUID, seis muestras con error cero, nueve buffers retirados, 11944 bytes pendientes de retirada, liberación y validación WebGPU sin error. No es lectura/decodificación física de archivo GLB.

A/B .144, cuatro ventanas de 2 s y calidad fija: envíos/s 60.07847/59.97863 (main/Worker), pasos/s iguales, P95 de intervalos 17.07750/17.19000 ms, CPU submit P50 .31000/.25000 ms (-19.35%), primer envío 8.465/36.435 ms, GPU contabilizada 20777244 B en ambos. Cero tiempo descartado. Worker transfiere 3110880 B por ventana de dos segundos. Se repite la ventaja parcial de submit de .143; no demuestra ventaja de CPU total, memoria física, energía, FPS de pantalla o móvil. Mantener selección explícita, main predeterminado.

## Correcciones de consolidación

- `WorkerSceneSession.close()` señaliza el aborto del propietario antes de esperar una operación que puede estar drenando esa misma carga. Se conserva la espera de finalización, rollback y fence existentes; no se destruyen espejos en uso anticipadamente.
- Al cambiar de escena, si hay una preparación de prefab todavía en curso, la cancela en main y Worker antes de iniciar la siguiente lectura. La cancelación voluntaria no se registra como fallo definitivo del asset. Si el destino falla antes de sustituir la escena, el origen puede reintentar. El propietario conserva serialización de las lecturas; no se introduce otra caché o cola. Las preparaciones ya terminadas del Worker se drenan con el contrato previo. No se promete cancelar un proveedor no cooperativo ni un trabajo GPU ya encolado.
- `cancelPreparedPrefab` valida que exista solicitud pendiente del mismo GUID. El mensaje Worker `cancelPrefab` sólo se admite en pausa, topología dinámica y solicitud ya entregada. No se amplía API de gameplay, se preservan `requestPrefab`/`instantiatePrefab`, identidad y errores de lectura reales.

## Regresión y medidas

Se reprodujeron los dos bloqueos en la base con la nueva aserción: cierre concurrente con drenaje y cambio de escena excedieron el límite de dos segundos cuando el fetch nunca termina sin aborto. Las mismas pruebas pasaron tras la corrección. No se calcula porcentaje porque la base no produjo tiempo de terminación. Caso de destino HTTP 404 conserva origen y permite nueva solicitud en main y Worker; dos cancelaciones por modalidad, sin dejar recursos. Cancelación duplicada y GUID nulo se rechazan. Veinte ciclos adicionales Main–Second–Main (40 cambios) en juego exportado, Worker real Node; 22 GUID de instancias diferentes observados incluyendo dos anteriores, 22 lecturas de material, conteos de Actantes/materiales iguales al regresar a cada escena, cierre sin recursos de renderer simulados. Esto no prueba unicidad global perpetua entre sesiones ni ausencia de fugas físicas.

Laboratorio único `workerScene.deferredPrefabs`: primera solicitud cancelada, segunda completada, tres pasos de espera sin transferencia gráfica, seis muestras de deformación exactas, 36 GUID, nueve buffers retirados y 11944 B de retirada. Aserciones de paridad y liberación anteriores conservadas. Pruebas internas de GPU simulada, no certificación WebGPU física de .145. `npm test`: 998/998; `npm run check`: 299 JavaScript. La primera regresión completa encontró una etiqueta de versión sin actualizar; se corrigió y se repitió íntegra. No se ejecutó Chromium ni prueba audible en esta entrega.

Benchmark aislado de intercambio, tres ejecuciones intercaladas por versión, cuatro ventanas por modo/ejecución, 300 intercambios cada una; medianas de P50/P95 ms (base → candidata): poll .040104/.085420 → .039814/.074850 (-0.72%/-12.37%); combinado .044470/.101339 → .046594/.106516 (+4.78%/+5.11%); separado .069527/.157006 → .073558/.168037 (+5.80%/+7.03%). No se demuestra mejora global, ni causalidad, ni coste del juego completo. Ruta modificada de ciclo de vida, no trabajo por frame.

107 módulos src JS, 1056547 → 1058013 bytes (+1466, +0.139%); gzip9 por archivo 345757 → 346063 bytes (+306, +0.089%). Cuatro módulos productivos modificados, cero módulos o dependencias nuevos, sin eliminaciones. Clock SHA-256 `476d8d32dcdc2b33af13d8c3b933a42fd5b0ef4fa60b0a21a984d18b582862c3` y AGENTS SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e` intactos.

## Criterio de cierre

Candidata de consolidación para el alcance funcional documentado, no declaración de paridad universal. Selección explícita main/Worker conservada; la selección automática se mantiene pendiente de evidencia representativa, no imponer por una escena. Siguen fuera del alcance verificado: streaming espacial y expulsión intraescena (requieren contrato de consumidores y residencia de recursos), paridad de API y edición de componentes complejos, reproducción audible, prueba sostenida y certificación móvil. No ampliar efectos o funcionalidades ajenas al cierre. En hardware del operador: una ejecución de Unified Update y un JSON completo de .145; revisar `deferredPrefabs.requests=2`, `cancellations=1`, `maxError=0`, `released=true`, `validationError=null`. No repetir .144. No se modifica formato authored, AGENTS, Clock ni configuración por defecto.
