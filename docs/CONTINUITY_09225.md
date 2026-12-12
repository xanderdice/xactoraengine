# Xactora Engine 0.9.225 — FUI Motion

Base .224, sólo cambios visuales de editor. AGENTS.md preservado byte por byte, SHA-256 `b847db7635609638f941662ecd6a2ac319d99286ebfe87aa6955b29daed1310b`. CODING_RULES.md permanece retirado. Núcleo src/ y estilos de runtime del juego intactos; manifiesto A/B actualiza sólo versión candidata, conservando hashes y referencia histórica.

## Contrato visual

- `editor/style.css`: tokens `--ui-motion-fast` (100 ms), `--ui-motion-open` (160 ms) y curva de desaceleración compartida. Transiciones de color, borde y fondo en superficies interactivas pequeñas; giro del indicador de componente, foco de cabecera de panel y aparición de menús/diálogos por opacidad. No transición de tamaños, posiciones de paneles, sombras, filtros o canvas, ni animación perpetua. No se añaden listeners, timers, dependencias ni capas de glow. Las aperturas finalizan sin fill persistente; los cierres siguen siendo inmediatos. Se mantiene el aspecto estático de los temas y el editor de scripts sin glow.
- `editor/switch.css`: movimiento de la perilla por transform usando las dimensiones del switch como fuente de verdad; posición mixta centrada, bloqueados sin movimiento, forced colors nativo. Diagnósticos sin tokens de movimiento conservan cambio inmediato. `prefers-reduced-motion` desactiva las duraciones y aperturas decorativas.
- Identificadores de versión actualizados en los archivos activos. No altera API, persistencia, Worker, Clock ni shaders. No modifica pendientes de Environment .224; el HDR de alta resolución, rotación y componentes de volúmenes siguen pendientes.

## Evidencia y límites

- `python tests/editor-fui.py` (Playwright existente): Ice, Matrix, Graphite; controles, teclado, diálogos, reducción de movimiento, forced colors y cero animaciones activas en reposo. Con `XE_BASELINE_ROOT` apuntando a .224: rectángulos de viewport, paneles, componente, campos y switch idénticos en fixture (1280×800). La comparación no mide FPS ni coste de paint sobre GPU física.
- `python tests/editor-assets-layout.py` PASS (tamaños 550/320/200/120 px, columnas y previews); `python tests/editor-virtual-layout.py` PASS (10.000 actantes y 10.000 assets, selección y drag entre clusters, materiales).
- Node focalizado: 151/151 (`editor*.test.js`, `physics-ab.test.js`, `product-audit.test.js`); auditoría producto 331/331; sintaxis 380 JS. Pruebas en Chromium headless con fixtures locales, sin GPU física ni editor integral con proyecto real. No se repitió suite Node integral por alcance exclusivamente visual. Sin afirmaciones de FPS, consumo físico o certificación.

Continuar con pruebas del operador y pendientes de .224. No alterar los gates de Unified Update Lab.
