# LOD e impostores: diseño y criterios de aceptación

Estado 0.0.11: LOD visual GPU, generación inicial en Worker, GLB estático parcial y primer baker de impostores de seis vistas con atlas PBR. Pendientes: validación GPU real, reconstrucción de profundidad, octaédrico/blending, caché persistente y compresión.

## Generación LOD
- Manual tiene prioridad sobre la automática; un job por malla, reutilizar niveles entre instancias. No alterar colisionadores.
- La simplificación actual es vertex clustering. Siguiente mejora: simplificador de error medido (QEM o meshoptimizer auditado), preservación de bordes/costuras, normales, UV y materiales; almacenar error de cada nivel para decidir por píxeles, con histéresis y validación visual.
- El runtime no debe generar continuamente LOD; cachear derivados por hash de geometría, versión de algoritmo y settings. Herramienta de asset compiler exportará niveles persistentes. Limitar presupuesto de jobs/transferencias y liberar datos temporales.
- Mantener LOD0 para oclusores conservadores y sombras hasta implementar proxies independientes y validarlos.

## Impostor baker nativo (diseño de evolución)
1. Renderizar automáticamente un mesh/material estático desde vistas distribuidas sobre esfera (6 caras como perfil económico, más vistas/octahédrico en alta calidad). No una captura por entidad: una por asset/variante/material compatible. Generar con pasos presupuestados y recursos reutilizables fuera del pase principal.
2. Capturar albedo, normal local, profundidad y máscaras en vez de iluminación horneada fija, para responder al día/noche y a luces PBR. Proyecciones alineadas y bounds compartidos. Validar alpha, sombras y profundidad del billboard. Materiales animados requieren variante específica futura.
3. Atlas por clase de formato/resolución con empaquetado, padding, mipmaps sin contaminación, cache y asignador de páginas. Comparar atlas vs texture arrays según tamaño, límites y rendimiento. Comprimir al formato nativo cuando sea posible por pipeline offline (WebGPU no escribe bloques comprimidos directamente). Evitar capturas duplicadas y expulsar páginas según presupuesto.
4. Instancing de quads y selección/blending angular en GPU; billboard orientado a cámara; reconstrucción aproximada de normales/profundidad. LOD independiente para sombras; si el impostor no conserva silueta conservadora, no usarlo como oclusor.
5. Tests: vistas angulares, transiciones LOD, cambio de iluminación, culling, pérdida de recursos, mip bleeding, ahorro de GPU y VRAM contra última malla LOD. Mantener fallback a malla si no hay impostor válido. No afirmar mejora de FPS hasta medir el coste de fill-rate y muestreo.

## Política 0.0.11
Los niveles automáticos usan la estimación de desplazamiento de vértices, normalizada por el diámetro original. Perfiles de 1.5/3/5 píxeles estimados, y objetivos de impostor de 12/24/36 px limitados por el último LOD. Los umbrales explícitos de malla prevalecen. También se pueden fijar distancias crecientes por asset; por defecto, el impostor sigue usando píxeles si no se especifica su distancia. La proyección conservadora estima profundidad de cámara, no distancia radial. El modo de diagnóstico usa el color del nivel enviado, sin pasos gráficos extra. El estimador no garantiza error de superficie: validar siluetas reales y ajustar manualmente si hace falta.

## Política 0.0.12
Estáticas por defecto; dinámicas rígidas conservan instancing y usan LOD/impostor solo si se habilitan por componente. Deformación esquelética/morph requiere pipeline propio. El atlas se comparte entre diferentes assets compatibles, se asigna por páginas de 4 slots y se completa progresivamente; cada inserción actualiza sus propios mips. El objetivo futuro es empaquetado variable, compresión, caché persistente y expulsión inteligente.
