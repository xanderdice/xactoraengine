# Continuidad 0.9.11

Conservar `CONTINUITY_0910.md` como historia y contrato completo de base, incluyendo reglas del operador. Leer `AGENTS.md`, `CODING_RULES.md`, `COORDINATES.md`, `ROADMAP_1_0.md`, `EDITOR_0910.md`, `EDITOR_0911.md` y `validation/release-0.9.11.json`. No reimplementar sistemas existentes.

La 0.9.11 añade texturas externas PBR persistentes y propiedades de material ampliadas. No toca `src/`. 731/731 Node, 249 checks, Chromium + decoder PNG + HTTP reales con GPU simulada. Validación nativa no completada; localhost bloqueado. START 8911. El material v1 previo sigue válido; los lectores antiguos no entienden campos nuevos. Los archivos de audio externos aún no son asignables. La animación de GLB aún no tiene autoría serializable. Ver EDITOR_0911.md para contrato/limitaciones.

Próximo ciclo: integrar audio externo por ID y propiedad del AudioSystem sin duplicar mixer, con presupuesto explícito para decodificación/AudioBuffer y pruebas; después GLB animado autoría, thumbnails/preview, Play/Pause/Stop y F. Si requiere cambio arquitectónico significativo, dependencia, costo/riesgo o incompatibilidad, consultar antes. No cambiar la arquitectura del núcleo ni el scope de 1.0 sin autorización. Mantener pruebas y métricas comparables; validar GPU real del editor y sesiones sostenidas/móviles antes de etiquetar RC. Path Tracing Baker pospuesto.
