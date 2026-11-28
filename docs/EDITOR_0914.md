# Editor 0.9.14

## Identidad y ayuda

El único archivo físico del logo es `editor/xactoraengine.webp`, 94.914 B, SHA-256 70615baf686b38cfb857e406aa4b615c84950013d505ff06a82952bfb53af3cf, idéntico al del operador y 0.9.13. Dos spans accesibles mediante etiqueta del conjunto y recortes CSS escalables en rem; cada uno referencia la misma URL. Se omite la línea ENGINE de la imagen en la cabecera. Mezcla screen para fondo oscuro; revisado visualmente en Chromium con tema Ice. La versión se mueve al diálogo Ayuda > Acerca de; el mismo elemento mantiene el informe de auditoría. Auditar editor conserva todas sus herramientas. Favicon vía link WebP y redirect HTTP 302 de la ruta antigua a ese archivo. Sin nueva imagen.

## Assets

En Inspector, seleccionar PNG/JPEG/WebP y pulsar Previsualizar textura. Se lee un asset por su ID, por el servicio confinado existente y límite encoded de 16 MiB. Se reutiliza decodeGLBImage y se limita la asignación explícita RGBA a min(16 MiB, decodedImportBudget), con reserva adicional para salida (hasta 256×256). Se muestra resolución original y transparencia sobre damero. Bitmap temporal se cierra en finally; reservas de entrada/decodificadas se liberan también si falla. El canvas se reemplaza al refrescar o al cambiar selección; no queda una caché de imágenes. No hay carga automática de toda la carpeta, nuevo TextureManager, material, mesh o textura WebGPU de motor. No soporta KTX2 en preview; el cargador/material sigue soportándolo según capacidades. Imágenes que exceden presupuesto se rechazan explícitamente. Decodificador nativo puede asignar memoria antes de comprobar dimensiones; no es una cota de RAM/VRAM física ni incluye backing/compositor. Preview representa canales de imagen, no shading PBR.

En GLB, Inspeccionar modelo lee el JSON mediante parseGLB existente sin instanciar ni subir a GPU. Muestra nodos, mallas, materiales, texturas, animaciones, skins y suma de morph targets por primitiva; no valida toda la geometría ni garantiza que pueda importarse. Modelos animados pueden inspeccionarse, todavía no se pueden colocar/serializar con autoría sin pérdida. No hay thumbnails automáticos ni viewport 3D aislado en esta versión.

## Validación

El operador reportó 0.9.13 passed:true, validationError:null, 1 draw y 726 vértices, 23.232 B transferidos, 9.956 píxeles de grilla visibles y 0 ocluidos visibles, 566 handles sobre profundidad, 80 cursor, 1.418 píxeles cambiados por textura de 347.464, restauración 0 canales, memoria lógica 8→28→8. Informe original preservado. No se identifica adaptador porque description está vacía. No es un benchmark de FPS.

0.9.14: 738/738 Node, 249 sintaxis. Chromium con renderer simulado, parser GLB real, HTTP real (puente de test), PNG real y canvas; regresiones de cursor, escenas, materiales, renombrado, reabrir y liberar aprobadas, cero page errors. Prueba HTTP favicon idéntico. Prueba GLB animado y errores no retiene recursos. Benchmark 20 previews reales repetidas de PNG sintético 1024×512, archivo 3.291 B; salida 256×128, RGBA 2.097.152→131.072 B (-93,75% tamaño de backing lógico de salida respecto a imagen completa; no ahorro de pico ni VRAM física). P50 19,6 ms, P95 23,5 ms, P99 27,8 ms (nearest-rank, incluye HTTP puente, decodificación y UI, no por frame). TextureManager 0 B y reservas pendientes 0 al terminar. El benchmark no es A/B de rendimiento entre releases porque la funcionalidad no existía. Ver logs y JSON.

No se ejecutó 0.9.14 sobre GPU física ni se probó JPEG/WebP en integración; PNG sí. No hay certificación móvil o de estabilidad sostenida. Continuar con miniaturas acotadas, visualización 3D, GLB animados, audio, Play/Pause/Stop, F.
