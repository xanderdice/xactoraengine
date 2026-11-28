# 0.8.1 — Consolidación de arquitectura (A)

## Baseline 0.8.0 validado en GPU nativa

Lighting Lab: 77 aprobadas, 0 bloqueantes, 1 fallo UV2 LOD variable experimental conocido, 8 omitidas (86 total). `Animated GLB GPU audit` confirma límite de fuente, aborto y cero asignaciones rechazadas. Ciclo de vida aislado libera 8092 B / 28 recursos → 0. CPU render P95 .305000 ms (185 muestras), GPU post current P50/P95 .589824/1.441792 ms (48 muestras). Nubes A/B P50 .262144→.491520 ms (+87,5%), P95 .458752→1.048576 ms (+128,57%; 12 muestras por modo); no son gratuitas, falta perfil móvil. Agua P50/P95 idénticos en fixture. Fuente: `validation/native-0.8.0-lighting.txt` (conservado como se recibió, algunas líneas largas truncadas).

## Revisión realizada y cambios

- Inventario de 86 módulos JS del núcleo, grafo aproximado de imports/exports estáticos relativos: 215 aristas, sin ciclos ni destinos faltantes detectados. Búsqueda textual de líneas idénticas largas entre archivos, imports nominales y declaraciones privadas de primer nivel sin referencias; revisión manual de rutas de materiales/ownership/residencia, entrada GLB y streaming físico/visual. No es un analizador semántico completo; callbacks, métodos públicos, imports dinámicos y workers requieren revisión contextual. No se afirma ausencia universal de código muerto o duplicación.
- `renderer.js`: `materialTextures` comparte orden de lista de texturas y fallbacks entre creación/edición. `buildMaterialGroups` centraliza preparación PBR, lightmap y alpha mask. `refreshTexture` prepara todos los grupos antes de publicar cualquiera. Si la creación síncrona falla en una máscara, TextureManager puede restaurar su handle sin dejar otros materiales apuntando a una textura destruida. Se conserva la invalidación de impostores y revisión de casters al publicar. No se pretende capturar todos los errores WebGPU asíncronos: la pérdida de dispositivo usa el contrato existente de Engine. `bindMask` era helper interno, reemplazado por la preparación común; no hay consumidores del runtime fuera de Renderer.
- `setMaterialTextures` toma defaults desde flags existentes, no desde la identidad de la textura de respaldo. Antes, una normal/ORM blanca explícitamente asignada en createMaterial se desactivaba al editar otra propiedad. Ahora una textura explícita sigue siendo explícita, incluido `whiteLinear`; pasar `null` desactiva el mapa. `directBake` rechaza mapas explícitos igual que la creación. Es una corrección deliberada de semántica en este caso límite; no hay cambio de firmas, layouts o shaders. No se cambia el contrato de escritura de uniformes ni se promete rollback de errores asíncronos de cola.
- `materialUsesTexture` en `gpu/resources.js` sustituye tres búsquedas `[...materials].some(...)` en liberación manual, GLB y regional procedural. Conserva guard de handles vivos y evita la copia del conjunto completo. No introduce refcount paralelo ni agrega escaneo por frame.
- `core/math.js`: `finite3` valida directamente tres índices (contrato: vector indexado array/TypedArray/array-like, no iterador personalizado); `cross` escribe tres resultados después de calcularlos, preservando alias de salida. Ambas eliminan un array temporal. `environment.js`: claridad de campos climáticos y eliminación del import sin uso `makeGroup`. El WGSL de shaders.js y los templates WGSL de environment.js no cambian.
- Cuatro pruebas nuevas: flags y orden de texturas, rollback de grupos ante fallo en máscara, rollback real de TextureManager.setMip con dos materiales mediante dispositivo mock y recuperación posterior, vectores indexados/cross con alias. La primera suite de refactorización falló por mock que asignaba el helper viejo; actualizado para usar el helper real; suite final completa 665/665 y 219 controles JS. No relajación de tolerancias. Mocks no certifican compilación o ejecución GPU.

## Contratos que no se deben duplicar

| Propietario | Responsabilidad y frontera |
|---|---|
| Engine / World / Clock | Ciclo de vida, entidades, transformaciones, tiempo fijo y presentación. No duplicar reloj ni estado lógico en Renderer. |
| Renderer / RenderGraph | Batches, visibilidad, coordinación de pases y binding. Managers especializados conservan sus recursos/algoritmos, no copiar sus responsabilidades al renderer. |
| Resources / ResourcePolicy | Ownership físico registrado, bytes estimados y presupuestos de admisión. El target es estimado, no VRAM de driver. |
| TextureManager | Fuente deduplicada, handles, propietarios, mips, backing, reemplazo y notificación. Materiales consumen handles, no controlan sus asignaciones. |
| VisualStreaming / StaticAssetStreaming | Chunks procedurales frente a páginas de assets compartidos. Reutilizan StreamingVisibility, jobs, funciones de bounds, SSE y presupuesto central. Mantener contratos de identidad/retención diferentes; revisar futuro scheduler común solo si una duplicación real se demuestra. |
| PhysicsStreaming | Colisión alrededor de anclas físicas, commits en ticks fijos, independiente de frustum/LOD. No fusionar con visibilidad. |
| EnvironmentManager / WeatherController / ParticleSystem | Estado ambiental, uniformes, reloj y partículas compartidas. No manager por efecto. |
| CooperativeWork / readAssetBytes | Cooperación/cancelación y límite de entrada GLB/WGLM. Cap por archivo no es límite agregado de decodificación. |

## ABI CPU/WGSL existente (documentación, sin cambiar valores)

`Material` 80 B (20 float32); lightmap añade rect UV2 de 16 B (96 B). Índices en float32, no bytes. `factor[0..3]` RGBA lineal; `surface[4..7]` metallic, roughness, emissive escalar y modo. Modo -1 Lambert, 0 PBR, .125 agua sin specular AA, .25 PBR con AA, .375 agua con AA, 1 unlit. `maps[8]`: normal 0/1, negativo reservado a proxy impostor; `maps[9]`: ORM bit 0, AO separado bit 1; [10] normalScale, [11] aoStrength. `impostor[12..15]` en material normal: alphaMode 0/1/2, cutoff, intensidad lightmap, peso; -1/-2 en [15] indican bake directo/máscara. En proxy tiene otro contrato (tamaño/atlas, no lightmap). `emission[16..18]` RGB HDR; [19] mapa emisivo presente (0/1) + weatherExposure*.25. Rect [20..23] escala/offset. Lista de dependencias de texturas: base, normal o respaldo, ORM o respaldo, lightmap si existe, AO si existe, emissive si existe. Binding no equivale a índice de lista para mapas opcionales: `bindMaterial` resuelve slots explícitos.

Environment SH: nueve vec4; RGB son coeficientes de iluminación, alfa reservado a otros datos. Índices float32 3 wetness, 7 puddles, 11 snowCover, 15 clouds, 19 fase de nubes, 23/27 origen X/Z módulo 16 para agua. [36..39] params. Global 160 B; probes adicionales 784 B en el bloque existente de 944 B. No reasignar índices sin auditar todos los consumidores. Documentar cualquier nuevo flag antes de implementarlo. No agregar un uniforme solo para cambiar estos nombres.

## Lo que deliberadamente NO se hizo

- No dividir Renderer por tamaño (72 KB) ni reescribir física, streaming, shaders o PBR. Sus archivos largos merecen revisión por responsabilidad concreta, no un refactor masivo sin beneficio. Los métodos existentes aún tienen zonas densas y candidatos a futuras mejoras.
- No alterar estrategia de LOD UV2 variable ni silenciar su fallo experimental. No cambiar visibilidad ordenada ni sus tolerancias. No agregar efectos visuales. No fusionar sistemas de física/render ni reclamar mejora de FPS a partir de eliminar asignaciones pequeñas.
- No completar aún presupuesto agregado de descargas/decodificación, transcodificación Basis, RAM real, estabilidad prolongada o perfiles móviles. Son gates abiertos. Las nubes, nieve y otros efectos siguen necesitando coste sostenido en dispositivos reales.

## Aceptación y continuación

Local 665/665, 219 checks. Núcleo 86→86 JS, 709280→710633 B (+0,191%), gzip9 por archivo 244728→245106 B (+0,154%); 6 archivos del núcleo modificados, 80 idénticos. Sin dependencias, managers, shaders, layouts ni pases nuevos. Validación GPU 0.8.1 pendiente. Ejecutar START.bat (8801) y Run All en Lighting Lab, City y Mountain; conservar resultados. Usar la prueba existente de giro prolongado (10 min) al menos en Mountain/City, con pestaña visible y guardar reporte; se trata de órbita/diagnóstico, no sustituto de recorrido translacional del mundo. Para cerrar A: memoria bajo presión y streaming repetido, perfil móvil real, aceptación de API y juego mínimo. E retoma presupuesto agregado tras no tener nuevos bloqueantes. Ver reglas obligatorias en CODING_RULES.md; la meta no es 0 deuda declarada, es deuda identificada y controlada con evidencia. Path Tracing Baker diferido.

## Cierre de regresión nativa 0.8.1

City 78, Mountain 78, Lighting 77 aprobadas, cero bloqueantes; tres fallos experimentales conocidos UV2 y 22 omitidas. Ver validation/native-0.8.1-*.txt. Sesión larga y móvil pendientes.
