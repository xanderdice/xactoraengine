# Xactora Engine 0.9.226 — Environment Fixes

Base .225. AGENTS.md preservado byte por byte, SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. CODING_RULES.md continúa retirado. Sin nuevas dependencias, cambios de arquitectura Worker/Clock o shaders.

## Implementación

- `editor/scenes.js`: al seleccionar HDR sin asset, estado de edición temporal y selección de asset; confirma background completo de forma atómica. La validación de escenas sigue rechazando HDR sin asset. El fondo sólido puede conservar asset para IBL; fondo procedural y HDRI simultáneos no están soportados por el contrato actual.
- `src/renderer/environment.js`, `src/assets/project-resources.js`, `src/assets/project-game.js`, `editor/projects.js`, `tools/editor-projects.js`, `editor/main.js`: lectura incremental HTTP para assets HDR, parser de scanlines raw/RLE compartido, presupuesto de trabajo existente. Límite de archivo 256 MiB; dimensiones hasta 32768 por eje y 134217728 píxeles. El recurso derivado usa integración angular temporal hasta 512×256 y conserva cubemap de 32 por cara y SH. El archivo HDR original no cambia. En imágenes grandes la integración es una aproximación distinta de la interpolación directa del panorama completo; no es un skybox de resolución nativa. La ruta que recibe bytes de terceros mantiene su comportamiento previo y presupuesto.
- `src/core/scene-settings.js`, `editor/fields.js`, `editor/inspector.js`: metadatos de color en el esquema, selector sRGB compartido, canales lineales junto al cuadrado y preservación de canales no modificados, incluidos HDR y alfa. Sin cambio en el formato de escena.
- `lighting.mode`: none desactiva iluminación ambiental global, ambient utiliza color uniforme, ibl utiliza entorno procedural o HDR para iluminación difusa y reflejos. La luz directa y el fondo son independientes de ese modo; lightmapping y otros efectos siguen su propia configuración.

## Evidencia

- `tests/scene-settings.test.js`: 8/8. HDR raw/RLE fragmentado, igualdad exacta de preparación de fixtures pequeños, rechazo por truncamiento/límite, cancelación y liberación de reservas; archivo real de 8192×2049 (>64 MiB) leído por servicio HTTP, persistencia de referencia y original conservado (tamaño y última fila verificados). No es el archivo HDR del operador.
- `tests/editor-scene-settings.py`: Chromium con módulos reales y fixture de Inspector, selección atómica, tres paletas, preservación HDR/alfa, geometría 180/220/320/460 px. No editor completo ni GPU física. La navegación HTTP de Chromium fue bloqueada por política del entorno; el fixture utiliza importmap local como otras pruebas.
- Auditoría producto 333/333. Sintaxis 380 JS. A/B identidad y contrato API 4/4. Regresión integral 1190/1191: fallo `opt-in Engine worker scene automatically pumps controls, independent of GPU admission, and closes without a local Clock`, mensaje `Worker session input, backpressure or clock ownership`; repetición individual PASS. No se modificaron criterios ni tolerancias.
- Sin medición física de memoria/FPS, ni validación visual WebGPU del fondo en el equipo del operador. Pendiente: skybox HDR de alta resolución separado del cubemap de iluminación, rotación y volúmenes locales, además de pruebas físicas. No se declara checkpoint certificado.
