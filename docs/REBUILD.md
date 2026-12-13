# Continuidad de desarrollo — 0.10.4

Base de trabajo 0.10.3; referencia funcional y comparativa 0.9.259. `AGENTS.md` exclusivamente del operador, SHA-256 esperado `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Leer completo y verificar antes/después. No cambiar arquitectura sin autorización. Motor único, JavaScript ES Modules/WGSL nativos, Clock en Worker, GPU en Main, recursos con retiro por fence, sin cachés adicionales ni downscale de fuentes. El editor consume la misma API; no ejecutar scripts del proyecto en editor. Play pestaña aislada. Mantener N5030/UHD 605/4 GB y móviles como objetivo físico, no como resultado implícito de un perfil.

## Informe del operador

0.10.2 PASS: 920/920 Windows Node 24.16.0, dos ciclos runtime GPU, postprocesamiento y exposición válidos, paridad de píxeles muestreados 0, edición agrupada con sesión y paso fijo conservados, GPU contabilizada 0 al cerrar, 7/7 comprobaciones DOM. Escena 320×180 y 12 triángulos. No equivale a 16 gates ni certificación de gama baja. Ver PERFORMANCE.md. Informe original fuera del ZIP.

## 0.10.3

Recupera información y gestión de paneles, jerarquía y preferencias parciales, metadatos GLB/KTX2, preescucha audio, referencias y gestión de assets, backups y selección de escenas exportadas. README en inglés técnico, ejemplos ejecutables y guías actuales; histórico 0.9 copiado desde el changelog disponible y documentos históricos separados. Las capturas originales y archivo histórico separado anterior a .183 no fueron suministrados. Se conservan todos los módulos del motor de 0.10.2. No se restauró la arquitectura antigua de preview.

## 0.10.4

El operador confirmó que la 0.10.3 levanta y funciona; no adjuntó un nuevo informe físico. Esta entrega adapta exclusivamente el editor, herramientas, pruebas y documentación, con el manual dentro de src. Recupera preferencias, comandos de scripts, HUD/touch, actualización de prefabs, jerarquía, metadatos de nodos y selección de clips, capturas temporales del motor común y recuperación WebGPU. Se elimina del ZIP la colección histórica redundante, no el changelog ni los ZIP originales.

## Validación local

929/929 regresión y suite oficial de producto (Linux Node 22.16.0), 305/305 sintaxis JavaScript. Los 124 archivos originales del núcleo y AGENTS.md se conservan byte por byte. El único agregado en src es manual.md. El entorno de navegador no inicializó GPU; las pruebas nuevas DOM y nativas se incorporan al laboratorio pero no se declaran ejecutadas físicamente.

## Pendientes

Ver EDITOR.md, ROADMAP.md y tests/MIGRATION.md. Las limitaciones de edición nativa, animación viva y topología no se eluden con una segunda simulación. Capturas temporales requieren medir pico de memoria. No declarar paridad total ni certificación física histórica. No abrir otra versión sin orden del operador. El código actual y AGENTS.md prevalecen sobre referencias históricas.
