# Continuidad Xactora 0.9.63

Base de continuación: ZIP 0.9.63. Leer AGENTS, README, CHANGELOG, ROADMAP_1_0, CODING_RULES, COORDINATES y EDITOR_0963. Auditoría nativa 0.9.62 aprobada por operador. En 0.9.63 cambios exclusivos del editor: autoguardado del proyecto sin botones de guardar/convertir y menú contextual en cascada. Mantener pruebas existentes; pedir al operador validar visualmente menú, escritura del .xac, icono de disquete y auditoría nativa habitual. No se agrega otro gate GPU porque el núcleo es idéntico.

No retomar animaciones automáticas Idle/Walk/Run/Jump, Root Motion, IK, navegación/avoidance ni prefabs vinculados/overrides; scripts authored no autorizados. BUILD.bat/JS monofichero minificado sigue pendiente de autorización explícita de herramienta de compilación; no asumir esbuild autorizado ni generar concatenación incompleta. No modificar formato de proyectos o migrarlos sin orden. README describe producto, historial en CHANGELOG. Puerto START 8918; sin validation/ ni dependencias instaladas. Seguir prioridad del operador antes de ampliar alcance.

Pruebas finales: 856/856 Node, 258 sintaxis, editor-dom completo/assets-layout/virtual-layout código 0. Núcleo 810954 B y tools 103414 B idénticos; editor 229439 B. Grafo léxico 258 módulos/1046 aristas sin ciclos ni destinos ausentes.
