# 0.9.68 — Material & Memory Consolidation

## Contratos

- `.mat` es SSOT; `.xac` identifica y ubica assets; el manifest de escena deriva la receta activa. No reescribir escenas cerradas ni vigilar archivos continuamente. Reimportación explícita compatible conserva identidad y restaura propiedades. No cambia codec ni ABI de materiales.
- `materialSnapshot` valida sin clonar procedencia GLB; ProjectResources conserva sólo la receta. El guardado transmite receta y el servicio fusiona preservando procedencia e identidad del `.mat` existente. Inspector puede consultar el documento completo bajo demanda. Durante lectura/validación aún existen asignaciones transitorias.
- `specularPolicy` centraliza reglas comunes; constantes de offsets en material-policy.js compartidas por renderer, impostores y lightmaps. `sourceAssetGuid` expresa su responsabilidad general; cálculo de nombre de textura sin duplicación.
- TextureManager reutiliza compresión lossless existente y compara fuentes compactas sin descompactarlas para deduplicar. Perfil pequeño activa compactación en cargas asíncronas compatibles. Mips reutilizan acumulador y evitan arrays temporales por píxel. Canales no compactables conservan datos completos; upload puede requerir expansión temporal. No se alteran mips, calidad ni bytes GPU.
- `engine.memoryReport()` y Ayuda → Auditar editor → Diagnóstico de memoria: heap opcional del navegador, geometría estática CPU, fuentes de terreno, PCM activo, fuentes/memoria GPU de texturas, niveles compactados, admisión fuente/decodificada y asignaciones GPU contabilizadas/pico. Editor añade assets residentes, entradas/caracteres del historial, miniaturas y escrituras pendientes. Categorías pueden solaparse; caracteres no son bytes físicos. No hay muestreo por frame ni control del GC.

## Pruebas reproducidas

868/868 Node y 259/259 archivos JS de sintaxis. Chromium editor-dom final código 0; assets-layout y virtual-layout código 0 antes del último ajuste exclusivo de guardado de material. GPU y LocalStorage simulados, DOM/HTTP/disco reales. Pruebas focalizadas de 12 ciclos de carga/guardado/liberación, procedencia y GUID persistidos, rechazo especular coherente, deduplicación exacta de compactos y liberación, diagnóstico manual. GPU física y gate preview3D.specularVisual pendientes.

## Medición controlada (Node, GC explícito; no navegador ni GPU física)

Tres ejecuciones por versión, renderer simulado. 64 materiales con 4096 objetos de metadata cada uno; fuentes codificadas preexistentes en baseline. Incremento heap tras cargar: 25.455.800 B (0.9.67) y 258.632 B (0.9.68). Documentos residentes serializados: 9.571.894 → 5.494 B (no tamaño heap). Mediana de carga 211,27 → 54,89 ms. Tras dispose, delta heap 783.752 → 240.456 B; no prueba ausencia absoluta de fugas.

Textura RGBA 512×512 opaca con RGB variables, backing sin compactar vs compactado: CPU 1.398.100 → 1.054.048 B (-24,61 %); GPU contabilizada 1.398.100 B en ambos casos; reutilización 1, liberación de fuente 0 B. Hash SHA256 de mips RGBA idéntico d955ab6d616cd6857fec8f2910c3b750795a3dc3704690ac73f6fb9c036a36d1; normales idéntico 2cb5db5a42832e19d8046915ebfc562e953076a4e6a659244c6e4058f4ba6ed3. Mediana mips 25,07 → 26,77 ms: no mejora CPU demostrada, posible tradeoff. La compactación ya existía opcionalmente en 0.9.67. No extrapolar a escenas reales ni FPS.

## Pendientes

Validar GPU física, perfiles reales y picos con escenas repetidas. Retener geometría requerida por física/LOD/streaming; no migrar a paging de disco o historial asíncrono sin benchmark y decisión. Invalidación de previews todavía conservadora; no agregar otro índice sin justificar. Sin límite duro de heap global ni medición universal de RAM física. Caches e historial existentes acotados; no se cambia su contrato. Sin nuevas dependencias ni refactor masivo.
