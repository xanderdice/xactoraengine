# Continuidad de desarrollo — 0.10.3

Base de trabajo 0.10.2; referencia funcional y comparativa 0.9.259. `AGENTS.md` exclusivamente del operador, SHA-256 esperado `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. Leer completo y verificar antes/después. No cambiar arquitectura sin autorización. Motor único, JavaScript ES Modules/WGSL nativos, Clock en Worker, GPU en Main, recursos con retiro por fence, sin cachés adicionales ni downscale de fuentes. El editor consume la misma API; no ejecutar scripts del proyecto en editor. Play pestaña aislada. Mantener N5030/UHD 605/4 GB y móviles como objetivo físico, no como resultado implícito de un perfil.

## Informe del operador

0.10.2 PASS: 920/920 Windows Node 24.16.0, dos ciclos runtime GPU, postprocesamiento y exposición válidos, paridad de píxeles muestreados 0, edición agrupada con sesión y paso fijo conservados, GPU contabilizada 0 al cerrar, 7/7 comprobaciones DOM. Escena 320×180 y 12 triángulos. No equivale a 16 gates ni certificación de gama baja. Ver PERFORMANCE.md. Informe original fuera del ZIP.

## 0.10.3

Recupera información y gestión de paneles, jerarquía y preferencias parciales, metadatos GLB/KTX2, preescucha audio, referencias y gestión de assets, backups y selección de escenas exportadas. README en inglés técnico, ejemplos ejecutables y guías actuales; histórico 0.9 copiado desde el changelog disponible y documentos históricos separados. Las capturas originales y archivo histórico separado anterior a .183 no fueron suministrados. Se conservan todos los módulos del motor de 0.10.2. No se restauró la arquitectura antigua de preview.

## Validación local

924/924 pruebas de regresión y producto (Node 22.16.0, Linux); 303/303 sintaxis JS. Los 124 archivos de src y AGENTS.md son idénticos a 0.10.2. Se comprobó el servicio HTTP de ejemplos y la lectura acotada de metadatos; no se ejecutó WebGPU nativo ni la nueva auditoría DOM en este entorno.

## Pendientes y criterios

Ver ROADMAP.md y tests/MIGRATION.md. Las ediciones estructurales aún recargan la sesión; no es edición incremental total. No declarar paridad completa de paneles, memoria, rendimiento ni laboratorio histórico. No abrir otra versión sin orden del operador. Pruebas físicas nuevas pendientes. Mantener las referencias sin modificar. El estado actual prevalece sobre docs/history, que es archivo no normativo.
