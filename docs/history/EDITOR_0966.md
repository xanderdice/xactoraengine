# 0.9.66 — Identidad de materiales y procedencia GLB

Base 0.9.65, SHA-256 `99d51cb4fcd8460c3579ba2e6182e19841d89530043feeea89cfe919b69d81b9`.

## Contrato .mat

Se conserva version:1 y los campos PBR activos (baseColor, roughness, metallic, maps, emissiveColor, unlit, alphaMode, alphaCutoff, normalScale, aoStrength). Los .mat antiguos siguen legibles. Los nuevos .mat extraídos de GLB añaden:

- `guid`: identificador de origen si existe en `extras` o en el material (`guid`, `GUID`, `uuid`, `UUID`, `materialGuid`, `materialGUID`, `uniqueId`, `uniqueID`, `id`, `Id`, `ID`; entero seguro convertido a string). No confundir el nombre o índice glTF con un GUID global. Si no hay uno, se usa el ID de registro `asset-...` asignado de forma persistente.
- Cuando el GUID es un UUID de forma válida y libre, el ID de registro utiliza ese UUID con prefijo `asset-` y minúsculas; el `.mat` conserva la cadena original. Si hay colisión o ID no UUID, se asigna otro ID de registro para que dos assets distintos no se fusionen. El GUID de origen puede coincidir en dos importaciones; el ID local del registro siempre distingue los assets. Los descriptores de malla usan dicho registro; no se altera el GLB. Un único `material_default.mat` por paquete cuando alguna primitiva omite el índice.
- `gltf.model` e `index`: referencia persistente al GLB y posición en `materials[]` (`null` para material implícito).
- `gltf.material`: copia normalizada de los datos fuente, incluye `name`, `extras`, PBR completo, alpha, doubleSided, normal/AO/emisión, valores por defecto de extensiones conocidas, extensiones desconocidas originales. `gltf.presentExtensions` conserva qué extensiones de material estaban presentes. Mapas ausentes `null`; atenuación infinita de Volume como `null`. Los defaults no significan que la extensión esté activa. EmissiveFactor y emissiveStrength originales permanecen separados aquí; PBR activo usa el color HDR combinado.
- `gltf.textures`: índice de textura fuente -> ID de imagen extraída, descriptor texture/image, sampler con wrap por defecto REPEAT (10497), filtros no especificados como `null`, y usos por propiedad con interpretación de canales/espacio de color. Cada textureInfo normaliza texCoord y valores de escala/strength cuando corresponden; KHR_texture_transform conserva valores y defaults o `null` si ausente. Las imágenes embebidas se extraen una vez por índice mediante el empaquetador existente, sin copiar binarios a .mat.

## Ownership, edición y compatibilidad

El `.mat` es la autoridad de autoría; el bloque `gltf` es procedencia de sólo lectura, no una segunda receta de renderizado ni una fuente para sobreescribir PBR al reabrir. Inspector conserva los controles editables existentes, autoguardado y preview; muestra GUID y sección plegable Datos GLB originales. Se serializa la vista JSON sólo al desplegar. `mergeMaterialDocument` preserva GUID y procedencia también si un cliente anterior omite esos campos y rechaza cambios de GUID. La receta GPU no recibe ni clona esta metadata. El manifest derivado de escena sólo contiene PBR/identidad; no duplica el bloque fuente. No se crean texturas GPU por datos de extensiones avanzadas. Las texturas en `gltf` son referencias de procedencia, no dependencias de renderizado activas. No se cambia la política existente de recursos compartidos o reimportación compatible.

Para un GLB con UV0 sin transform se conserva el comportamiento PBR anterior. La extracción de una textura UV distinta o con transform opcional conserva sus datos pero omite ese mapa de la receta activa; AO no se toma de R de un ORM que no tenga oclusión válida. El renderer directo conserva sus restricciones anteriores. La importación rechaza extensiones requeridas no soportadas, imágenes externas/formatos no admitidos y PBR fuera de rangos admitidos por el motor, según contratos existentes. No es un importador glTF universal ni un exportador GLB. Límite JSON 2 MiB por .mat y presupuesto de extracción existente.

No se implementa aún render/edición de clearcoat, transmission, volume, IOR, specular, sheen, iridescence, anisotropy, dispersion, diffuse transmission o specular-glossiness; se preservan los defaults y valores. `doubleSided` se conserva pero no modifica la política actual cullMode:none. UV transform, UV adicionales y sampler individual no se aplican al shader; el Inspector lo señala. No se cambian shaders, ABI, render loop ni lógica GPU. No se migran los `.mat` ya importados de proyectos existentes (sus IDs y ediciones se conservan). No se incorpora dependencia ni sistema de red.

Referencia de especificación: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html y https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos .

## Validación

- Node: 861/861; sintaxis: 259 módulos; regresión Chromium final `tests/editor-dom.py` exit 0; layouts assets y virtualización exit 0. GPU/LocalStorage simulados; DOM, archivos, HTTP mediante puente, decodificación de imágenes y audio reales.
- Casos añadidos: UUID original, colisión, ID de fallback, material implícito compartido, defaults y extensión opcional desconocida, UV/sampler/canales, preservación de procedencia y GUID al editar/reabrir; sin duplicar material renderer. Regresión de autoguardado, preview y actualización de dos instancias compartidas.
- JS de producción (sin diagnósticos): src 810954→817109 B; editor 233413→235694 B; tools 103414→104856 B. Total 1147781→1157659 B (+0,86%). Un módulo nuevo de normalización de procedencia, sin dependencias nuevas.
- GPU física no probada en este entorno; sin benchmark de rendimiento gráfico, ni certificación de extensiones avanzadas.
- Grafo léxico de imports relativos JS: 259 módulos, 1048 relaciones detectadas, 0 destinos ausentes, 0 ciclos detectados (no análisis completo de alcanzabilidad).
