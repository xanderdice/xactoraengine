# Editor 0.9.15 — Importación de assets

## Diagnóstico

El ZIP 0.9.14 entregado por el operador fue la base. En Chromium Linux, con proyecto válido abierto, un clic real en Importar abrió el selector y permitió copiar un GLB al disco; el fallo exacto reportado en Windows no se reprodujo. El flujo original deshabilitaba Importar sin proyecto y usaba un guard que descartaba acciones cuando busy o device loss; además, cualquier error abortaba el lote y el estado de error podía quedar truncado en el footer. Las pruebas anteriores inyectaban archivos directamente en el input y no comprobaban el clic.

## Corrección

- Importar habilitado una vez inicializado el editor; si no hay proyecto, abre el diálogo de creación/apertura con explicación explícita (para abrir otro proyecto, Archivo > Abrir proyecto). No se escribe sin proyecto. Busy/dispositivo perdido se informa en lugar de ignorar el clic.
- Selector `showPicker()` síncrono en la activación del usuario, fallback a `click()` si no existe la API. Se limpia el input tras seleccionar, y el mismo archivo se puede elegir de nuevo. Cancelar no importa nada.
- Arrastre de archivos externos al panel Assets reutiliza el mismo camino; no cambia el arrastre de GLB/material al viewport. Captura carpeta actual al iniciar el lote e impide interacción con el panel durante la copia. Procesamiento secuencial, progreso por archivo, continúa si un archivo falla, nunca sobrescribe. Diálogo de resultado con nombres/errores por archivo; la lista se refresca una vez, y un fallo de refresco no se presenta como éxito completo.
- `Editor asset import JSON` en consola registra versión, carpeta relativa, nombres, bytes, IDs, tiempo y resultado por archivo, resultado del refresco y passed general. No contiene bytes de archivos.
- Sin cambios a API de disco, límites, formatos, permisos, registro de IDs, importador GLB ni TextureManager. Límite preexistente 16 MiB por archivo; formatos de la whitelist existente. Copiar bytes al proyecto no implica que sean un GLB o una imagen válida ni que estén listos para cargar en GPU. No se importan carpetas completas. Importación de assets grandes sigue pendiente de diseño acotado; no aumentar límites a ciegas.

## Evidencia

739/739 Node, 249 controles de sintaxis, 249 módulos/961 aristas de importación literal, 0 ciclos/imports ausentes/externos detectados (análisis aproximado). 89 JS del núcleo idénticos (757.785 B); código del editor 162.479→165.653 B (+1,95%). Sin nuevos módulos de producción, dependencias o trabajo por frame. Revisión focalizada, no certificación exhaustiva.

Chromium con selector real interceptado por Playwright, archivos/HTTP real por puente de test, renderer simulado: sin proyecto, cancelar, dos archivos en subcarpeta con verificación de bytes y manifest, duplicado y extensión prohibida con tercer archivo válido, drop mediante File/DataTransfer con archivo de 16 MiB+1 y hermano válido; GLB real y regresiones de material/PNG/escenas/cursor. Cero errores de página. Drop sintético de navegador, no gesto físico desde explorador Windows. Test Node HTTP acepta exactamente 16 MiB con igualdad de bytes en disco, rechaza uno más sin crear archivo; muestra única 689,44 ms con suite concurrente (no benchmark A/B ni garantía de latencia). Ver `validation/editor-dom-0.9.15.py`, log, `validation/tests-0.9.15.txt` y `validation/release-0.9.15.json`. No GPU física/Windows comprobados en esta versión; evidencia nativa 0.9.13 conservada.
