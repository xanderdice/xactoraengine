# 0.9.67 — Materiales y escenas

## Contrato
- Registro de proyecto .xac indexado por ID. `.mat` es autoridad, `assets[].document` de escena es receta de render derivada, no autoridad. Procedencia GLB completa permanece en .mat; imágenes y descriptores de mallas tienen id/guid, nombre y ruta. No duplicación de binarios de geometría: siguen indexados al GLB original.
- `EditorProjects.activate` reconstruye y escribe manifest sólo si cambió; `ProjectResources.prepare` actualiza materiales residentes de la escena mediante reemplazo compartido y purga previews 3D al detectar cambios. Cambios externos se ven al reabrir escena; no vigilancia continua de archivos. Las escenas cerradas no se reescriben por una edición. El catálogo general sigue mostrando recursos sin usar mediante el registro .xac.
- `modelReimport` valida layout/identidad e imágenes, genera receta de reset por material y previsualiza plan antes de commit. El editor valida carga GPU candidata, luego encola guardado. Conserva GUID original y rutas existentes, actualiza escena activa si corresponde. Reimportar binario idéntico puede restablecer propiedades editadas. Si cambió la estructura, nombres o imágenes, importar como nuevo modelo o usar reemplazo específico de textura. No es transacción crash-safe multiarchivo ni bloqueo de escritores externos concurrentes.

## PBR
- Metallic Roughness con KHR_materials_specular (factor/alpha y color/RGB sRGB), KHR_materials_pbrSpecularGlossiness (diffuse y specular RGB sRGB/glossiness alpha lineal). Glossiness se serializa en roughness = 1 - glossiness; el Inspector muestra Glossiness. IOR fijo 1.5. Los demás efectos no implementados se conservan sólo como procedencia. UV/sampler avanzado sigue limitado.
- Unlit no se combina con los workflows especulares activos. Selección de workflow por importación o edición externa válida de .mat; no selector interactivo de workflow aún. Especular reutiliza GGX, luces e IBL; aproximaciones de IBL existentes. Material uniform 112 B (128 B lightmapped), antes 80/96. Dos bindings adicionales reutilizan fallback blanco cuando no hay mapa. No nuevas imágenes para materiales normales. Impostor visual convencional no representa estos workflows y se excluye.
- Nuevo gate `preview3D.specularVisual`: diferencias de píxeles con factor 0/1 y Specular Glossiness. No certificación física en este entorno, navegador bloquea contexto nativo; ejecutar Ayuda > Auditar editor en hardware.

## Pendientes
- No Build ni unificación/minificación de escenas; sin nuevos protocolos de red. No hot reload en tiempo real, no migración automática de .mat antiguos. Reimportar explícitamente para recuperar nuevas propiedades de GLB anteriores.

## Validación ejecutada
- Node: 864/864; sintaxis: 259/259; Chromium editor-dom final: código 0. Assets layout y virtual layout: código 0 (antes de cambios finales de invalidación/auditoría). GPU y LocalStorage simulados en DOM; HTTP, disco y física CPU reales. Acceso físico al contexto WebGPU bloqueado por el entorno. No certificar WGSL ni rendimiento físico.
- JS producción sin auditorías: src 822028 B, editor 240011 B, tools 107353 B, total 1169392 B (+1.014%). Base 1157659 B. Sin dependencias añadidas.
