# Continuidad 0.9.67

Base 0.9.66. Seguir AGENTS.md, CODING_RULES.md, COORDINATES.md. Usuario confirmó .mat como única autoridad, escenas cerradas se sincronizan al abrir, reimportación explícita restablece .mat; build futuro unificará/minificará scene.json, no implementar aún. Sólo Specular y Specular Glossiness nuevos efectos. No servidor/headless/red/Pixel Streaming ni animación automática/Root Motion/IK/prefabs vinculados. Sin dependencias nuevas.

Validar en GPU física con Ayuda > Auditar editor y revisar `preview3D.specularVisual`, errores WGSL, texturaVisual y scenePerformance. Probar GLB con ambos workflows, editar .mat, abrir otra escena compartida, reimportar GLB compatible. Ver EDITOR_0967.md para límites. No presentar GPU simulada como real. START.bat 8918; entrega ZIP sin validation/.

Pruebas ejecutadas: 864/864 Node, 259/259 sintaxis, Chromium completo final y layouts aprobados. GPU/LocalStorage simulados; validación WGSL física pendiente.
