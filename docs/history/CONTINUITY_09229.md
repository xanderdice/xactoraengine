# Xactora Engine 0.9.229 — GI Diagnostics & Post Effects

Base 0.9.228 intacta. AGENTS.md byte por byte, SHA-256 b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b. Sin dependencias, cambios de Clock o protocolo Worker; CODING_RULES.md ausente.

## Autoría

- Scene > rendering: los efectos existentes `streak`, `flare`, `vignette`, `autoExposure`, `grading`, `lut`, `aa`, `sharpen` son grupos generados por el esquema y tienen iconos, enabled, preset común y controles manuales. Los campos planos existentes de AO y bloom siguen siendo compatibles; bloomMode manual añadido. LUT: looks nativos, intensidad y resolución (17/33); archivos .cube personalizados continúan disponibles en la API/laboratorio, pero su importación y persistencia como asset de escena sigue pendiente. Lens flare depende de una fuente luminosa elegible y visible; AA es filtro espacial, no TAA/MSAA. Efectos desactivados por defecto, sus presets heredan global.
- Se valida el intervalo de autoExposure. El mismo esquema alimenta serialización, editor y aplicación de ajustes; al cargar escenas se restablecen también los efectos deshabilitados. Los presets no modifican enabled ni la selección creativa de LUT. No se agregaron efectos ficticios.

## GI experimental

La intensidad anterior .25 y la atenuación cuadrática junto con el muestreo de hemisferio y filtro podían reducir mucho el rebote. Se cambia a atenuación lineal y normalización bilateral con piso .25 (antes 1), sin agregar taps, targets o pases. Puede aumentar contribución y fugas; no hay evidencia física todavía. Intensidad permite 0–4, default 1 para configuración nueva, preserva los valores explícitos de escenas anteriores. `globalIllumination.debug` muestra sólo el rebote escalado por intensidad, en RGB lineal recortado y convertido según formato de salida, sin tone mapping, exposición, LUT, viñeta, bloom ni AA/sharpen en la salida; otros efectos activados pueden seguir ejecutando sus pases. Apagar debug para edición normal y exportación. No se fuerza iluminación en geometría sin datos válidos. Sigue siendo SSGI experimental, no RSM ni DDGI. No calcula rebotes fuera de cámara, no tiene albedo receptor separado. La GI no es reemplazo de sombras ni AO.

Prueba visual sugerida: superficie roja iluminada junto a una superficie clara, ambas visibles y cercanas. Preset realistic, radio 2–3 según unidades, intensidad 1–3, debug encendido. Comparar debug apagado y GI on/off con iluminación directa y exposición constantes; si el mapa de rebote es negro, revisar giSupported/giError/giBudgetDenied/giActive y contenido/visibilidad de la escena. No usar intensidad elevada como certificación de corrección física.

## Evidencia

Node 22.16.0: 32/32 pruebas específicas de escena/post, 336/336 producto, 3/3 identidad A/B, sintaxis 380 JS. Chromium: prueba real DOM de HDR, color, seis presets, 8 nuevos grupos y diagnóstico GI; ancho 180/220/320/460. GPU doubles para preparación de recursos y uniformes. Intento de navegación para WebGPU bloqueado por política del entorno (ERR_BLOCKED_BY_ADMINISTRATOR). Sin compilación WGSL verificada, comparación visual de rebotes, regresión integral o certificación física. No se modificaron presupuestos ni gates históricos. Próximo trabajo: validación física, prueba GI A/B y evaluación de RSM, AO exclusivamente indirecta y Skybox a resolución fuente independiente.
