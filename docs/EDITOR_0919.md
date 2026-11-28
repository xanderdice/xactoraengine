# Editor 0.9.19 — Gestión obligatoria de proyectos

## Contrato vigente

El navegador es la única fuente persistente para la selección de proyecto y las preferencias globales. Se elimina el archivo de configuración global del editor y las operaciones HTTP `config` y `preferences`. No se migra ni se utiliza la configuración antigua. Los proyectos existentes permanecen en disco con el mismo formato de `project.json`, escenas y assets; deben abrirse manualmente una vez si no hay sesión válida.

| Clave LocalStorage | Contenido |
|---|---|
| xeProjectName | Nombre confirmado en el manifiesto del proyecto |
| xeProjectPath | Ruta absoluta canónica del proyecto |
| xeProjectScene | Escena activa, opcional para restaurar |
| xePreferences | JSON de preferencias normalizadas (tema, idioma, navegación, etc.) |

Todas las nuevas claves de LocalStorage deben empezar por `xe`. No borrar claves de terceros. El nombre se escribe al final del guardado de selección; un guardado incompleto sin nombre no se considera una sesión válida. Si el navegador bloquea el almacenamiento, el editor puede trabajar con un proyecto validado en la sesión actual, informa que no pudo persistir la selección y volverá a solicitarla al arrancar.

## Entrada y cambio de proyecto

- Durante inicialización WebGPU y validación, header, main y footer son inertes; no se inicia el bucle del viewport. Si faltan nombre o ruta (o están vacíos), se muestra el modal de proyecto. Si hay ambos, se valida el manifiesto, ruta, carpetas y escena con la API existente; si falla, se invalidan las claves de selección y se muestra el modal con el error.
- El modal permite alternar Crear/Abrir; no se puede cancelar con Escape ni mediante botón hasta tener un proyecto activo. Una vez adoptado, se habilitan los paneles y se inicia el viewport. El cambio de proyecto posterior permite cancelar y conserva el proyecto activo. Los atajos de edición no actúan dentro de diálogos modales.
- La base sugerida sigue siendo Documents/projects webgpu, resuelta por Node mediante `defaultBase`; puede editarse en el formulario. El servidor no guarda ninguna preferencia global ni la selección de proyecto/escena. Solo mantiene durante el proceso un conjunto de raíces de proyectos abiertos mediante validación explícita; cada operación vuelve a validar proyecto, ruta y confinamiento de recursos. Dos proyectos abiertos no se bloquean entre sí por cambiar una selección global. No hay aislamiento por pestaña de permisos: el servidor es local y las peticiones conservan el control de origen y cabecera. Al reiniciar el servidor, hay que volver a abrir el proyecto (automático al cargar la página).
- Se elimina la modalidad sin proyecto: biblioteca de escenas temporales, importación pendiente y elección de destino posterior. Se conserva la importación múltiple y el drop externo en la carpeta actual, directamente por el selector nativo, los límites de archivo y el desglose GLB; no cambian los contratos de escena ni materiales.
- START mantiene el origen http://127.0.0.1:8918 para futuras actualizaciones. Cerrar la instancia anterior antes de iniciarla; si el puerto está ocupado, se informa el error en lugar de cambiarlo. `npm start` sigue en 8080 y `PORT` permite override explícito; otro puerto, hostname o perfil de navegador tiene LocalStorage independiente. Descomprimir en carpeta nueva para no arrastrar archivos de versiones anteriores.

## Verificación y revisión focalizada

- Node: 746/746, sintaxis: 250 JS. Los tests cubren ausencia de claves, persistencia, limpieza aislada, almacenamiento bloqueado, preferencia normalizada, proyectos independientes, reapertura tras reinicio del servidor y confinamiento del disco. Los tests del modo sin proyecto se sustituyen por casos del flujo obligatorio; no se cambian las pruebas del núcleo.
- Chromium: diálogo obligatorio, Escape bloqueado, ruta inválida rechazada, creación, reapertura, persistencia de las claves al recrear la página, ausencia parcial de la selección, importación de archivos y GLB, renombrado, materiales vinculados, preview PNG, cursor, jerarquía y auditorías disponibles. Cero errores de página. Debido a ERR_BLOCKED_BY_ADMINISTRATOR en navegación HTTP del navegador de pruebas, el test utiliza DOM real en about:blank, HTTP real por puente, un doble de LocalStorage que conserva valores entre recreaciones y GPU simulada. No se afirma haber verificado el almacenamiento nativo entre recargas reales ni WebGPU en esta versión.
- Revisión de alcance: sin referencias operativas al archivo de configuración eliminado ni a sus operaciones HTTP, sin persistencia global en el servidor, sin nuevos módulos de producción, sin dependencias externas. Se reutilizan ProjectSession, EditorProjects, el diálogo y las APIs existentes. Núcleo 89 módulos JS idénticos byte a byte (758815 B, 0%); editor JS/HTML/CSS 176217 → 175183 B (-0,59%); herramientas JS 87772 → 86402 B (-1,56%). Sin trabajo nuevo por frame; no se miden FPS ni latencia nativa. La auditoría es focalizada, no certificación exhaustiva.

Pendiente: validación manual Windows del origen estable y LocalStorage nativo, auditoría WebGPU nativa pendiente desde 0.9.17 y roadmap de assets/gameplay.
