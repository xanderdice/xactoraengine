# 0.9.100 — Material Texture Drop (candidata)

Base 0.9.99 SHA-256 `b77bb068f697b47d9ed7be79c360a2671d215f78eec49f736883009369cf4776`. El operador envió una segunda auditoría de 0.9.98, no de 0.9.99: passed true, validationError null, 799858 triángulos, 23 draws, 1061×464, CPU .530 ms, GPU .32768 ms, frame 16.610 ms, heap final 36819206 B, GPU contabilizada final 35782756 B. GPU física de ambas candidatas 0.9.99 y 0.9.100 pendiente.

## Contrato

- Arrastrar una textura registrada (PNG/JPEG/WebP/KTX2 según soporte existente) desde Assets al botón del mapa en el inspector de un material. Reutiliza MIME, GUID, validación y guardado de `.mat` existente, y el mismo callback de confirmación que el selector. Consulta `textureAssets` con un único ID, no el catálogo completo. Rechaza GUID no registrado o de tipo incompatible. Ignora destino desmontado o deshabilitado. No cambia el flujo de carga, formato, ownership, recetas de escena ni selección de texturas; no añade procesamiento por frame. Una selección múltiple de archivos no se arrastra a un slot individual. La edición de .mat conserva su contrato existente, sin nuevo Undo de material.
- El operador pospone explícitamente vistas ortográficas y timeline/keyframes/curvas. No eliminar animación existente. Pendientes activos: arrastre de descriptores de malla, reset de propiedades restantes, bloqueo integral de autoría, operaciones múltiples restantes de assets, instrumentación temporal por sistema, integración gameplay/juego completo y gates físicos/móviles.

## Evidencia

911/911 Node; 266/266 sintaxis; Chromium DOM completo, Assets Layout y Virtual Layout código 0. Nuevo caso DOM: arrastre real de PNG al mapa base, GUID persistido, sin abrir selector, repetición sin cambios de contenido ni mtime, GUID desconocido rechazado, quitar mapa; se conservan pruebas de selector de ambos mapas, sRGB/lineal y liberación lógica 40→0 B. GPU simulada. No se midió latencia A/B de la funcionalidad nueva ni se repitió estrés prolongado de historial. No certifica GPU física ni móviles.

JS productivo src 833948 B idéntico (gzip9 por archivo 283097 B), editor sin auditorías 288841→289638 B (+797 B, gzip9 88442→88649 B), tools 116755 B idéntico (gzip9 36764 B); total 1239544→1240341 B (+0.0643%). Tres módulos existentes del editor modificados, además de literales de versión. Sin módulos nuevos, dependencias, gestores ni shaders. AGENTS.md preservado byte por byte.
