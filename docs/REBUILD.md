# Continuidad — 0.10.0

Referencia intacta: 0.9.259. Base reconstruida 0.1.0 renumerada 0.10.0 por decisión del operador. No crear una nueva serie de versiones sin su siguiente orden. AGENTS.md es de edición exclusiva del operador.

## Integración de autoría

El adaptador de editor prepara documentos v2 y un helper de cámara con un padre temporal, utiliza `openProjectGame(...,{source,systems})`, modifica TRS por el protocolo Worker y serializa únicamente documentos de proyecto. El gesto usa un TRS temporal no renderizable; no crea un World ni un Clock. Los cambios estructurales reutilizan `load()` del runtime y los recursos que permanezcan válidos. El servidor, scripts editor, estilos y exportador proceden de .259. El preview conserva la separación de origen, sin iframe y sin confiar en WindowProxy.closed después de COOP. No ejecutar scripts externos en el origen del editor.

## Pendientes

- Completar comandos autoritativos incrementales, preservar identidades de runtime, probar modificaciones frecuentes y recuperación de errores con GPU real.
- Recuperar todas las funciones restantes del editor y biblioteca listadas en README; adaptar consumidores, nunca crear un pipeline especial.
- Verificar admisión de escenas .259 avanzadas, animación nativa, streaming, lightmaps, material y recursos en la nueva arquitectura.
- Migrar todos los archivos de prueba que figuran en tests/MIGRATION.md. Conservar referencia histórica .184 y sus 16 criterios en la rama original; portar auditoría sin relajar criterios.
- Ejecutar comparación física de calidad, CPU, heap/RAM/VRAM, continuidad y carga, Windows y hardware de referencia (4 GB, UHD605, móvil). El perfil presupuestario de 4 GB no es una certificación física low-end.
- Probar interfaz completa, edición gráfica, Play/exportación real y ciclo de vida antes de aprobar reemplazo de .259.

No se afirma finalización del editor ni equivalencia física. No se modificó el ZIP de referencia.
