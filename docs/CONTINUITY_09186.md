# Continuidad 0.9.186 — Product Completion (parcial)

Base .185, referencia congelada .184. AGENTS.md exclusivo del usuario, SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`. Núcleo central congelado: Clock, solver, renderer, shaders, snapshots, memoria y presupuestos intactos. Excepciones de producto únicamente en scripts, codec/referencias de escena, recursos de proyecto y loader del juego. No dependencias nuevas.

## Evidencia y prioridades

- .185 en Windows Node 26.14.0: 312/313 producto, 13/16 checkpoint (functional, simulationContinuity, importTiming). El TAP anterior truncado carece de identidad de la prueba fallida. No inferir su causa. La ejecución local en Linux Node 22.16.0 no reproduce ese fallo; repetir .186 Solo producto en Windows para confirmar o identificarlo.
- `tools/product-audit.js` y `tools/product-reporter.js`: spawn sin shell, lista fija de suites, eventos nativos `test:fail`, `test:summary`; conservar nombre, ruta, ubicación, mensaje, stack, causas y errores agregados íntegros cuando Node los suministra. Timeout y errores de protocolo explícitos. Prueba de mensajes de 20 k caracteres y salida exitosa posterior extensa. Node 20 fallback de contadores diagnósticos; no certificación de Node 20/26 en este entorno.
- Unified Update: Solo producto no requiere GLB ni GPU; usa mismo servicio, informe separado de la ejecución completa. No se modifica el criterio original del checkpoint.
- Scripts: diagnóstico contextual de constructor y callbacks en el sistema existente; URL del módulo, Actante y GUID, callback, error original como causa. Los mensajes cruzan el Worker por el canal de errores existente; no se garantiza stack completo remoto de scripts. Prueba de todos los callbacks y script exportado que falla en Worker real.
- WGLM: importar archivo `.wglm` y GLB original; seleccionar WGLM en assets, Añadir a escena, elegir GLB fuente. Se usa referencia `model.asset` al WGLM, `model.bakeSource` al GLB. El importador aplica el paquete indirecto existente con materiales originales del GLB, sin overrides authored; ambos GUID se conservan, ambos archivos se exportan. La colocación inicial es el origen del modelo; mover receptores invalida charts conforme al renderer. Se comprueba checksum, hash de fuente y presupuesto conjunto. No añadir otra implementación de lightmaps ni rebasar guardas de lighting. Exportación rechaza fuente obsoleta; carga rechaza fallback de paquete inválido. Prueba de roundtrip real de archivos, GPU simulada, Worker empaquetado real y charts exactos.

## Límites y pendientes

No se implementó generación de bake para escenas authored arbitrarias, combinación con `.mat` editables ni dependencias portables de toda una escena. Un WGLM importado no es garantía de bake válido tras cambios de iluminación o transiciones: la guarda original puede desactivarlo. No soporta prefab dinámico bakeado. Certificación física de UI, HDR y juego autónomo, Node 26/Windows, móviles, semántica completa de API siguen pendientes. Mantener `productCertification: pending`. No declarar 16/16 o 1.0.

## Operador

START.bat → Unified Update Lab → Solo producto → Descargar informe JSON → enviar `xactora-unified-update-0.9.186-product.json`. No hace falta Krampus para esta opción. Después ejecutar todas las pruebas con Krampus para validar conjunto y rendimiento. No comandos adicionales ni salida TAP manual. Consultar informe de verificación local separado.
