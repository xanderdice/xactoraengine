# Editor 0.9.20 — Archivos grandes por transporte binario

## Causa y contrato

El operador creó un proyecto e intentó importar `pompeii_fountain_i_4_15.glb`; 0.9.19 rechazó el archivo por superar 16 MiB. El límite se aplicaba al selector, la transferencia JSON/Base64 y el desglose GLB. No disponemos de ese archivo ni de su tamaño exacto. Se conserva el proyecto obligatorio, LocalStorage con prefijo `xe`, la carpeta actual del panel, los IDs y los formatos de proyecto/escena existentes.

- `editor/projects.js`: el flujo normal de importación y reemplazo envía el `File`/`Blob` original como `application/octet-stream`, con metadata de operación en una cabecera codificada. La lectura de assets solicita el mismo formato binario, con ruta codificada y longitud explícita. Ya no convierte los archivos a Base64 en el flujo normal. El contrato JSON/Base64 previo queda compatible para archivos de hasta 16 MiB y auditorías/fixtures existentes; no se introduce un segundo importador.
- `tools/editor-projects.js`: las operaciones binarias pasan por la misma API de loopback, controles de método, origen y cabecera, registro de proyectos abiertos, rutas confinadas y cola de operaciones. Se exige Content-Length válido; el receptor lee a un buffer de tamaño exacto, con límite de **256 MiB por archivo** (268435456 B). No guarda archivos hasta completar la recepción. Se conserva la protección de sobrescritura y rollback de manifest. Lectura binaria acotada por tamaño del archivo y presupuesto solicitado, con comprobaciones de longitud. No es streaming a disco de memoria constante: el parser existente necesita el GLB completo, y los buffers de red/JSON/decoder y el filesystem pueden añadir memoria. No se afirma un límite físico de RAM.
- `tools/glb-package.js`: se mantienen parser, recetas PBR, extracción sin recodificación, `.mat`, descriptores por ID, máximo 1024 entradas y commit de manifest único. El total de recursos extraídos se limita a 256 MiB aparte del original; los límites de documentos JSON/manifest (2 MiB) se mantienen. Sin nuevas extensiones glTF ni compatibilidad animada adicional.
- `ProjectResources` consume bytes directamente, mantiene fallback para fixtures anteriores; antes de leer para cargar/inspeccionar desde el editor, se consulta el presupuesto actual `ResourcePolicy.streamingSourceBudget()`, limitado además por el máximo de transferencia. Los presupuestos de importación/decodificación y GPU del núcleo no se elevan: poder importar a disco no implica poder instanciar en la escena. Se conserva el límite de preview decodificado de 16 MiB (independiente del archivo codificado). Sin compresión automática ni streaming de geometría nuevo. Reemplazo de texturas conserva formato, ID y validación/commit existentes.

## Evidencia real

- 747/747 pruebas Node, 250 controles de sintaxis. Nueva prueba HTTP: GLB de 18.881.716 B con PNG válido de 18.879.359 B; original y textura extraída iguales byte por byte, leído por HTTP binario; rechazo por presupuesto menor, duplicado sin sobrescritura, traversal, origen cruzado, reemplazo binario con mismo ID y rechazo de Content-Length superior a 256 MiB antes de transferir. Primera ejecución focalizada: upload y desglose 130,42 ms; lectura 102,91 ms. No se mide GPU.
- Ensayo adicional HTTP de límite exacto: archivo de 268.435.456 B importado, comparación completa de bytes en disco aprobada (1312,99 ms). No es un GLB real de 256 MiB ni un benchmark de viewport.
- Chromium: selector nativo de archivos interceptado por Playwright, `File` de GLB con BIN de prueba ampliado en más de 16 MiB, paquete en assets e igualdad de bytes en disco; regresiones de selección de proyecto, drop, errores por archivo, GLB, material compartido, sustitución y preview PNG, sin errores de página. Por las restricciones conocidas de navegación local, DOM real en about:blank, puente HTTP de prueba (Base64 solo dentro del puente, no en el API de producción), GPU y LocalStorage simulados. Windows, WebGPU nativa y modelo concreto del operador pendientes.

### Ensayo A/B de transporte local

Mismo proceso Node 22, servicio y proyecto temporal, mismo payload de 8 MiB, archivos `.txt` únicos, 12 muestras por modalidad tras 2 calentamientos, orden alternado; tiempo desde preparar el cuerpo hasta respuesta HTTP y registro en disco. No incluye GPU, GLB parsing ni selección del sistema operativo. Percentiles nearest-rank; con 12 muestras P95 y P99 coinciden. Se midió el cuerpo HTTP, no las cabeceras.

| Métrica | JSON/Base64 anterior | Binario |
|---|---:|---:|
| Cuerpo HTTP (bytes) | 11184911 | 8388608 |
| CPU/HTTP elapsed P50 (ms) | 149,074 | 51,011 |
| P95 (ms) | 176,791 | 63,978 |
| P99 (ms) | 176,791 | 63,978 |

Reducción de cuerpo ~25%; latencia mediana ~65,8% menor en este ensayo. No son mediciones de FPS, RAM física ni garantías en otros equipos. La prueba de GLB grande es reproducible con `node --test tests/editor-projects.test.js`; integración UI con `python tests/editor-dom.py` (Playwright y Chromium disponibles en entorno de pruebas, no dependencias del runtime).

## Auditoría focalizada

89 módulos de src idénticos byte a byte (758815 B); editor JS/HTML/CSS 175183 → 176144 B (+0,55%); herramientas JS 86402 → 88981 B (+2,98%). 250 módulos analizados por detección léxica aproximada de imports; sin ciclos ni referencias relativas faltantes. Tres coincidencias léxicas no correspondientes a imports reales (cadenas/comentarios en main.js y baked-lighting-audit.js); ninguna dependencia externa agregada. No se agregaron módulos de producción, managers, shaders ni trabajo por frame. No es auditoría exhaustiva de seguridad, duplicación semántica ni certificación móvil. Se conserva puerto START 8918. ZIP sin validation/.
