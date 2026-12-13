# 0.9.54 — Admisión acumulada de audio (F)

## Estado anterior

ZIP 0.9.53 verificado, SHA-256 `52c211c83d7b2bd8a983740083e2ddb24f9319dabfbb90ca10470ea5be4c69d7`. La auditoría nativa del operador de esa versión aprobó todos los gates, incluido `prefabTemplates`, con `validationError:null`. La muestra de escena tenía 799.858 triángulos, 23 draws, cero draws de sombras, 1,115 ms de envío CPU y 0,851968 ms GPU instrumentados a 1061×189 (no comparar directamente con 1061×470 de 0.9.52). El operador rechazó expresamente el cambio de arquitectura de prefabs vinculados; no modificar codec, identidad, propagación ni overrides. Se mantiene lo ya entregado. 

## Contrato de audio

El límite anterior del editor era por archivo y por PCM de un clip. El runtime solo limitaba voces, por lo que varios clips válidos podían acumular memoria lógica superior al presupuesto. `AudioSystem.play` ahora verifica la unión de AudioBuffers de las voces activas resultantes, descontando solo la voz que se reemplaza (si otro actante sigue usando su buffer, se cuenta), antes de crear nodos. Cuenta `length * numberOfChannels * 4` bytes por identidad de objeto; rechaza dimensiones inválidas y exceso con error visible. `audio.activePCMBytes` calcula el total bajo demanda y `audio.pcmBudget` expone el límite. No hay otra caché, mapa persistente, contador incremental ni trabajo nuevo por frame. Se usa el valor de `ResourcePolicy.decodedImportBudget()` como límite independiente de PCM residente, no se carga a las reservas transitorias GLB; sin política, 128 MiB. Perfil auto: 48/128/256 MiB en tiers small/medium/large. Los límites de voces 16/32/64 permanecen. Cambiar perfil no corta voces existentes; nuevas admisiones deben cumplir el límite resultante. Una reproducción rechazada o un start fallido conserva la voz previa. Stop, onended, disable, destroy o cambio de clip en el update existente y dispose retiran sus voces. El editor mantiene límite de archivo de min(16 MiB, streamingSourceBudget) y validación de objetivo; delega el límite PCM a AudioSystem. No altera JSON ni assets.

El presupuesto es lógico de buffers referenciados por voces activas, no RAM/VRAM física. No cubre buffers que conserva el consumidor, copias internas Web Audio, pico de decodeAudioData, ni solapamiento transitorio del reemplazo. No comparte decodes independientes por ID (solo el mismo objeto AudioBuffer); no cachea PCM, no streaming de música, no autoplay, no altera audio durante Play/Pause/Stop. Se mantiene explícita la necesidad de medir memoria física/latencia del dispositivo.

## Verificación y medición

`node --test tests/audio.test.js tests/editor-resources.test.js`: 26 aprobadas. `npm test`: 823 aprobadas. `npm run check`: 253 JS. Pruebas agregadas: admisión límite exacto, rechazo sin asignación de nodos, deduplicación por identidad, reemplazo y fallo, terminación/destrucción/cambio de clip/dispose, perfiles y datos inválidos. Se eliminó la aserción duplicada del editor con AudioSystem simulado; se prueba el rechazo en el verdadero método del núcleo. Chromium completo `python tests/editor-dom.py` código 0, incluido WAV real, manifest, contabilidad activa, Stop y reapertura; WebGPU/LocalStorage simulados, DOM/HTTP/disco y Web Audio reales. Prueba de audio nativo de `examples/audio-smoke.html` ejecutada en Chromium headless mediante importmap test-only, buffer silencioso a 44100 Hz, 16 voces, 17640 B compartidos, `pcmAfter:0`, `activeAfter:0`, `busesAfter:0`, contexto closed. No comprobación audible ni GPU física. El operador puede repetirla desde Ayuda → Auditar editor → Prueba de audio.

Ensayo A/B Node con ambas versiones, World/AudioSystem/ResourcePolicy reales y nodos Web Audio simulados, 16 peticiones de reproducción mono de 2.097.152 frames cada una (8 MiB nominales), tier small auto, sin asignar realmente los arrays PCM:

| Caso | 0.9.53 | 0.9.54 |
|---|---:|---:|
| 16 buffers distintos, voces admitidas | 16 | 6 |
| PCM lógico admitido | 134217728 B | 50331648 B |
| Rechazos | 0 | 10 |
| Un buffer compartido, voces admitidas | 16 | 16 |
| PCM lógico compartido | 8388608 B | 8388608 B |

El límite reduce un 62,5% la carga nominal admitida en el primer caso porque se rechaza exceso, no porque se comprima audio ni se ahorre memoria con las mismas voces. No se mide FPS ni tiempo de audio. Código JS: núcleo 777764→779210 B, gzip9 suma por archivo 266030→266499 B; editor 201776→201651 B; herramientas 100375 B. 0 módulos JS nuevos, 0 dependencias; se reutiliza AudioSystem y se elimina guarda duplicada del editor. Revisión focalizada de ownership, límites, rutas de error y diff; no certificación exhaustiva de código muerto.

## Continuidad

Prefabs vinculados/overrides pospuestos por decisión del operador. Ejecución de archivos JS no autorizada. Mantener START 8918, escenas existentes, ZIP sin validation/. Siguiente bloque F/I: controles jugables y cámaras, audio automático solo con contrato explícito y permisos de navegador; streaming/picos de decode, pruebas prolongadas y móvil aún pendientes. GPU física 0.9.54 pendiente, no modificar calidad del renderer sin datos comparables.
