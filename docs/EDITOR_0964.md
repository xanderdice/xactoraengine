# Contrato 0.9.64 — Jerarquía y búsqueda configurable

## Barra y menús

Orden horizontal: botón +, entrada de texto, lupa con flecha desplegable a la derecha. El botón + abre directamente la rama de creación compartida con Nuevo actante del menú de clic derecho. Ambos utilizan el mismo `ContextMenu`, definición de categorías y comandos de autoría (`edit`, `add`, `session.add`), no hay catálogo HTML oculto ni listeners duplicados. El botón + usa el actante seleccionado como padre, o la raíz si está seleccionado el cursor o un asset/escena. Los modelos importados conservan sus restricciones. Se mantienen grupos vacío, 3D (cubo/esfera), Audio (source/listener), cámara y luces. Se cierra con Escape, clic exterior o segundo clic en +; teclado, foco y posicionamiento se mantienen. Añadir componente y Prefab se quitan sólo del menú contextual; siguen disponibles en Inspector y Edición respectivamente, sin modificar sus contratos ni retomar prefabs vinculados.

## Búsqueda

La lupa despliega un panel compacto dentro de Jerarquía, con Smart Search y selección individual/colectiva de campos. Nombre, tags y GUID están activos por defecto para conservar las búsquedas anteriores; componente y script son opt-in. Smart Search activo: tokens separados por espacio, todos deben coincidir en algún valor de los campos seleccionados del mismo actante, sin importar orden, mayúsculas o diacríticos. Desactivado: subcadena literal completa, sin distinguir mayúsculas. Si no se selecciona ningún campo, una consulta no vacía no devuelve coincidencias. Una consulta vacía muestra el árbol habitual.

Componentes: tipos reales del mapa de componentes y etiquetas del Inspector. Script: nombre/ruta del asset JS authored, no código ni nombre de clases internas. Se inicializa desde las referencias derivadas de escena y utiliza el catálogo `scriptAssets` bajo demanda al activar el filtro/abrir opciones, cambiar escena, refrescar assets o mover un script por UI; el selector de scripts reutiliza el mismo catálogo. Las respuestas anteriores a cambio de proyecto o consulta de catálogo se descartan. No se ejecuta ni se lee el contenido JS para buscar. Cambios externos de archivos requieren refrescar catálogo. No se crea otro índice persistente ni se altera el codec. Los filtros son estado temporal de interfaz (no se persisten ni se guardan en proyecto).

Se conservan los ancestros de coincidencias y se muestran ramas durante el filtro, respetando los límites de modelos importados. Se restaura el estado de colapso al borrar la consulta y el contador siempre representa todos los actantes authored. VirtualRows sigue siendo el único mecanismo de render de listas. La coincidencia se compila una vez por refresco y se evalúa sólo en autoría; no hay trabajo de búsqueda por frame.

## Evidencia

Base 0.9.63; no se recibió un JSON de auditoría nativa 0.9.63 en esta solicitud. Núcleo y herramientas idénticos; no nuevo gate GPU. Se mantiene el autoguardado de proyecto y toda la cobertura anterior.

Pruebas finales: 857 Node, 258 sintaxis, DOM completo final y assets/virtual código 0. Script por nombre/renombrado sin ejecución, ausencia de opciones retiradas, creación compartida, toggle, campos combinados, disco intacto; 10000 actantes/assets, máximo 53/84 filas montadas. CPU/DOM/HTTP/disco/Web Audio reales, GPU/LocalStorage simulados. Grafo 258/1048 sin ciclos ni imports relativos ausentes detectados; editor JS 233025 B, src 810954 B y tools 103414 B idénticos a 0.9.63. Sin nuevas dependencias/módulos.
