# Contrato 0.9.63 — Autoguardado de proyecto y menú contextual

## Propiedades del proyecto

El Inspector del padre de proyecto en la pestaña Escenas muestra el manifiesto actual y permite editar `description` y `startScene`. Al confirmar el campo (cambio de select, o salir de textarea después de modificarla), se encola **sólo la propiedad cambiada** en `ProjectSession.saveSettings`. Se usa la misma cola FIFO, escritura atómica del servidor e indicador global `savingIndicator` que las otras escrituras. No se reconstruye el Inspector después de una respuesta. Se conserva un número de revisión local al campo para no deshacer ediciones posteriores por un error anterior. Un fallo de la última escritura restaura el valor confirmado si el control sigue en uso y no ha cambiado; el error se informa. Las siguientes escrituras pueden continuar. No se guarda ni abre una escena por editar `startScene`.

No hay botones de Guardar propiedades ni Convertir. Los proyectos nuevos usan `<nombre>.xac`; proyectos existentes con `project.json` se siguen leyendo y guardando en ese archivo sin migración automática. Se mantiene el endpoint de conversión anterior sólo por compatibilidad del servicio, no hay comando de conversión en el Inspector. No se altera el formato de manifiesto ni el registro de assets.

Selección de una fila de escena es una acción de metadatos; no establece el bloqueo global de edición al drenar una miniatura. La actualización del árbol se difiere hasta que la miniatura libera su estado temporal; el doble clic sigue usando la ruta protegida de apertura. Esto evita perder el doble clic durante la cancelación de previews. La apertura y cambio de proyecto respetan la cola existente.

## Menú contextual de actantes

Clic derecho o tecla Menu/Shift+F10 en la fila abre paneles en cascada independientes del scroll de la jerarquía virtualizada. Se usan botones nativos y roles menu/menuitem, iconos y variables CSS del tema. Hover o flecha derecha abre submenu; izquierda vuelve al padre, arriba/abajo/Home/End cambian foco, Enter/Espacio ejecutan. Escape, Tab, clic fuera, blur o resize cierran; se restaura el foco al ejecutar o cancelar con teclado. Los paneles se acotan a los bordes y abren hacia la izquierda si es necesario. Se crean sólo mientras se usa el menú; el botón + conserva su acceso rápido. No hay procesamiento por frame.

- Nuevo actante: grupo vacío, 3D (cubo/esfera), Audio (source/listener), cámara y luces existentes.
- Añadir componente: opciones derivadas del esquema y de las restricciones del Inspector; no se ofrecen componentes duplicados, ni Camera Controller sin Camera.
- Prefab: guardar plantilla independiente existente; no implementar links ni overrides.
- Renombrar, activar/desactivar, encuadrar, copiar, pegar como hijo, duplicar, eliminar. Se reutilizan comandos y codec; raíz/cursor/modelos conservan sus protecciones. No se simulan opciones no implementadas (Hide editor-only, historial individual, exportación, UI, primitivas adicionales, GSplat).

Copia interna de un subárbol de autoría (máximo 8 MiB serializado), acotada al proyecto activo. No usa ni sobrescribe el clipboard del sistema; Ctrl+C/V son comandos de autoría si la selección corresponde y no se está editando texto. La copia no retiene recursos GPU. Pegar prepara los assets referenciados mediante `ProjectResources`, valida el descriptor y lo instancia mediante `SceneSession.paste`, con nuevos GUIDs y remapeo de referencias internas según el codec. Preserva TRS local, tags y componentes. No agrega hijos a cursor o modelo importado; conserva límites de entidades/profundidad; un fallo conserva el árbol y libera recursos no usados. Duplicar comparte `paste`; ambas operaciones usan Undo/Redo y autoguardado de escena. Clipboard se descarta al cambiar de proyecto. No se promete pegado entre proyectos ni persistencia de clipboard al recargar.

## Evidencia

Operador aprobó 0.9.62: sceneManager, npcTags, pointerLockInput y gates anteriores true; validationError null. 14 instancias registradas, 13 visibles, 799858 triángulos enviados, 23 draws, cero draws de sombra; resolución 819x470. CPU 0.935 ms, GPU instrumentada 0.262144 ms, frame 16.625 ms (muestra individual, no benchmark). No se añade gate GPU para cambios de autoría. Núcleo y herramientas intactos.

Validación final: 856 Node/258 sintaxis; DOM completo, assets-layout y virtual-layout código 0; 10000 actantes/assets virtualizados. Pruebas de autosave con demora/error inyectado, recuperación y cambio de escena inicial; tres niveles y bordes, teclado, crear hijo, componentes, copiar/pegar, duplicar/eliminar y escena byte-idéntica. La regresión ampliada detectó pérdida de doble clic al cancelar miniatura y se corrigió. La captura focalizada inicial falló por leer el Inspector antes de terminar su selección asíncrona; se esperó el control en prueba y aprobó. DOM/HTTP/disco/física CPU/Web Audio reales, GPU/LocalStorage simulados. GPU física pendiente.
