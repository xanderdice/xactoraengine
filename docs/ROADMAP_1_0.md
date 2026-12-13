# Roadmap vigente — Xactora Engine 0.9.257

La versión no mide porcentaje de finalización. Núcleo .184 congelado como referencia histórica A/B; no equivale a checkpoint físico 16/16 ni publicación 1.0. Mantener puertas de validación. [Continuidad vigente](CONTINUITY_09257.md), [historial original](HISTORY.md).

## Prioridad actual (.257)

.250 checkpoint físico 16/16, producto Windows 416/416, 300 s de soak, cinco nuevas fuentes estáticas validadas. .249 cerró la etapa de optimización general de memoria. .251 agregó video panorámico con IBL dinámico GPU; por nueva autorización, .252 separa fuentes y cadencias de fondo/IBL, conserva opción dinámica y añade modalidad híbrida. La .252 obtuvo PASS físico 16/16 y producto Windows 422/422; el oráculo híbrido nativo pasó. .253 sólo reordena el inspector de escena (background, lighting, shadows); núcleo idéntico. La .254 obtuvo 16/16 y producto Windows 422/422; Play de proyecto real sigue negro, también en ventana. .255 candidata: ventana independiente, carga GLB unificada, streaming servidor, diagnóstico y prueba nativa de paquete dentro del gate funcional. El informe físico .255 falla functional (15/16), el fixture de paquete falla antes de probar píxeles. .256 corrige el fixture y obtiene PASS físico 16/16, Windows 425/425 y runtime nativo 2/2; causa del negro real pendiente. .257 solicita pestaña normal, añade comparación óptica manual y cobertura combinada de postprocesamiento. Vista rápida integrada pospuesta. La .256 es el último checkpoint del laboratorio, no certificación de Play. Cielo día/noche procedural y captura dinámica de escena siguen pospuestos. No introducir otros productores ni cachés hipotéticos.

Pendientes: medición de coste real de decodificación y compute con videos 4K/8K; soporte HTTP de rangos en producción, bake con hash integral (ruta completa vigente), errores GPU en restantes APIs síncronas y pérdida espontánea de dispositivo, inventario completo heap Worker/driver, diagnóstico de intermitencia temporal, certificación low-end/móvil y producto. El backing comprimido sin escritura es necesario para el contrato síncrono actual; no suprimirlo arbitrariamente ni añadir cachés persistentes. ASTC móvil, pixelRatio, Horizon AO, GI, volumétricas, probes, editor, exportación y API permanecen en backlog.

## Próximas etapas (orden histórico de trabajo)

1. .217 congelada como checkpoint de desarrollo por decisión del operador: High-End 16/16, Low-End 15/16 aceptado con excepción importTiming; continuidad estricta Low-End FAIL. No certificación universal ni dos PASS consecutivos. .218 sólo modifica autoría y pruebas/versiones; `src/` idéntico. Mantener evidencia física separada y los 16 gates intactos.
2. Mejoras del editor solicitadas por el operador: .218 edición inline de propiedades opcionales con tres estados y persistencia validada. .219 compacta Render y cabeceras, con previews bajo demanda. .220 unifica nombres y activación de componentes. .221 unifica nombres de propiedades, contrato de materiales y portapapeles de cabecera. .222 mejora foco Play, defaults y navegación a referencias. .223 independiza selección de Actantes, assets y contexto del Inspector. Continuar mejoras visuales/funcionales autorizadas y luego auditoría integral de proyectos, assets, materiales, escenas, autoría, jerarquía, scripts y Play/Stop; preservar único Worker, rollback, GUID y ownership.
3. Consolidar exportación de juegos, API pública, documentación y ejemplos mínimos. Exportación reproducible sin editor ni fixtures históricos, permisos de scripts explícitos.
4. Completar juego de integración y mundo abierto con fixtures distintos; validar input, audio, lifecycle, transiciones, restauración, cancelación y presupuestos.
5. Certificar sesiones reales en móviles, WebGPU, rendimiento, memoria y device lost. Resolver mínimos pendientes sin ampliar alcance por especulación.

Idle/Walk/Run/Jump automáticos, Root Motion, IK, Path Tracing Baker y demás decisiones pospuestas mantienen su estado; no reabrir sin decisión del operador. Los contratos existentes siguen vigentes donde no sean sustituidos por decisiones posteriores.

## Certificación por gama

Una misma candidata, no tres motores. Mantener referencia N5030/UHD605/4GB y los 16 gates históricos; nueva evidencia best-effort independiente; equipos medio y alto con hardware real registrado, objetivos de cadencia y memoria separados de los criterios funcionales. Propuesta: dos ejecuciones consecutivas aprobadas por clase, sin asumir que las diferencias de versión prueban estabilidad repetida. Medir FPS visibles en escenas representativas y memoria física atribuible; la configuración presupuestaria no emula hardware. Certificación de núcleo distinta de producto 1.0. Ver continuidad vigente.

## Núcleo y calidad visual: seis bloques restantes

| Bloque | Entregables mínimos | Puerta de aceptación |
|---|---|---|
| A. Estabilización | Orden de visibilidad; equivalencia UV2; cachés y presupuestos; auditoría de duplicaciones, código y recursos. | Repetición HDR reproducible con modo ordenado; criterio numérico explícito para geometrías equivalentes, sin ocultar diferencias; medir modo rápido y estable a igualdad de cámara. |
| B. Iluminación estática/mixta | Shadowmask/solo casters dinámicos donde sea correcto; bake UV2 automático de charts válidos; generación y empaquetado offline; GI con LOD e impostores; integración de probes y materiales PBR sin doble contribución. | Interior de referencia con luz estática y personajes móviles; liberación/streaming de atlas; comparación visual y de draw calls, CPU, GPU, bytes. No exigir Path Tracing Baker. |
| C. Realismo por ms | Completar materiales PBR relevantes, AA de especular, tangentes correctas, sombras de contacto y LOD de sombras, AA temporal y escalado si superan baseline. SSR/SSGI, luces de área, reflejos planos y GI dinámica solo si el presupuesto los justifica. | Escena interior/exterior con cámara móvil; efectos OFF sin recursos/pases exclusivos; perfiles móvil y escritorio. |
| D. Ambiente y agua | Completar EnvironmentSystem: precipitación, humedad, nieve, charcos, nubes, día/noche; agua y efectos atmosféricos escalables. Compartir viento, partículas, iluminación y recursos ya existentes. | Transiciones, oclusión, consumo de pantalla y presupuestos; restauración; coste en móvil. |
| E. Streaming y memoria | Consolidar residencia GLB/procedural y prioridad multivista, caché persistente y carga por red; completar compresión multiplataforma, LOD/HLOD general y vegetación. Mejorar datos de escena/dirty sets solo tras medir. | Recorrer mundo grande con cámara y física independientes; verificar cancelación, retorno, memoria acotada y ausencia de stalls sostenidos. |
| F. Runtime de personajes y juego | Terminar contratos de animación (root motion, IK, eventos/capas, retargeting), física (contactos/CCD/solvers y controller), navegación/avoidance, audio con mixer y presupuesto, input touch/gamepad, cámaras y reloj común. | Juego de prueba con personaje, NPC, física, animación y audio funcionando independientemente del LOD visual; pruebas de ciclo de vida y pausa/reanudación. |

Los bloques pueden solaparse si las dependencias lo permiten. Los estados anteriores se conservan en el archivo separado. No incorporar una segunda implementación de un sistema existente. Los gates de publicación siguen abiertos hasta validación real.

## Producto/editor y publicación: cuatro bloques adicionales

| Bloque | Entregables mínimos | Puerta de aceptación |
|---|---|---|
| G. API y escenas | API pública estable de entidades/componentes/scripts, prefabs y serialización versionada, referencias a assets, guardar/cargar. Exponer tick con el reloj existente, sin segundo reloj. | Escena creada por código y recargada sin pérdida; pruebas de ciclo de vida. |
| H. Editor | Árbol de entidades, inspector por componentes, gizmos y viewport, importación/materiales, herramientas bake, gestión de assets, undo/redo, guardar y exportar. Separado del runtime. | Crear una escena nueva sin editar a mano el código del motor; build de juego reproducible. |
| I. Integración de juego | UI 2D/3D, input, eventos, escenas/transiciones, persistencia y herramientas de debug; dos muestras jugables con assets distintos de las demos técnicas. | Juego pequeño completo y escena de mundo abierto, sin soluciones hardcodeadas en demos. |
| J. Release y móvil | Documentación/API, packaging, licencias, pruebas de compatibilidad, recuperación de device lost, sesiones largas, profiling térmico y de memoria. | Hardware WebGPU real: móvil modesto 30 FPS objetivo, moderno 60 FPS objetivo, PC 60+; resolución y calidad declaradas, percentiles, presupuesto y regresión visual. No garantías sin mediciones. |

## Fuera del mínimo 1.0 (opcional o posterior)

Path Tracing Baker (pospuesto explícitamente), hardware RT, virtual geometry/meshlets, DDGI avanzada, agua FFT de alta calidad, cloth/destrucción, motion matching/VAT, vehículos complejos, multijugador/WebXR. Evaluar con prototipos, no agregar por el solo hecho de que existan en otros motores. Algunos efectos avanzados del MASTER_PLAN se mantienen como aspiraciones, no como prerequisitos rígidos de la primera versión estable. El editor no debe inflar el bundle del juego.

