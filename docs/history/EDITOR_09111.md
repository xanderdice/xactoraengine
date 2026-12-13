# 0.9.111 — Independent Update Lab (candidata)

## Incidencia y corrección

El usuario reportó movimiento trabado al seleccionar 15 en el laboratorio 0.9.110. Ese selector invocaba `engine.setFPS(15)`, por lo que limitaba la presentación, no el script. Su log CPU anterior variaba FPS y mantenía el script del personaje a 60 Hz. No probaba la combinación de movimiento controlado por script lento y presentación rápida.

Ayuda → Laboratorio Unified Update ofrece dos selectores independientes: FPS de presentación 15/30/60/120 y Hz del script del personaje 5/15/30/60. Física permanece a 60 Hz. Cambiar el script reemplaza su entrada de laboratorio conservando dirección y comando físico, sin reiniciar motor ni escena. Cambiar FPS usa `setFPS` existente. El panel muestra cadencias medidas a partir de contadores del Clock y llamadas reales del script, por intervalos aproximados de un segundo de tiempo activo. Presentaciones contabilizadas no equivalen a imágenes efectivamente mostradas por el monitor. No hay segundo reloj ni cambios en `src/`.

## Validación

- Node 934/934; sintaxis 279/279. Auditoría cruzada 16 combinaciones, cuatro frecuencias de script por cuatro límites gráficos. En cada segundo controlado: 60 pasos físicos, llamadas iguales a Hz de script, dt acumulado de 1 s, posición física final aproximadamente 2 m, errores de cámara y espada y estado físico 0, error de trayectoria visual menor que 1e-5 m respecto de traslación uniforme interpolada con un paso de retraso. Frames repetidos 0/0/1/2 respectivamente a 15/30/60/120 FPS (arranque). Se inicializa el comando de movimiento antes de esperar el primer callback de baja frecuencia; se comprueba por separado el cambio de dirección causado por un callback y la conservación de cadencia al cambiar FPS.
- Chromium `tests/runtime-entry.py` aprobado: entradas clásica y módulos, touch y nueva prueba de selectores, contadores y auditoría del laboratorio con sistemas CPU reales y renderer simulado. No es una prueba visual GPU. No se repitieron las otras suites Chromium en este cambio focalizado. La navegación HTTP está bloqueada en el entorno de prueba.
- El usuario debe comprobar 15 Hz de script con 60 FPS de presentación y comparar con 60 Hz de script. A 15 FPS gráficos es normal observar menor fluidez. La latencia de decisión de un script a 15 Hz no se elimina por interpolar.

## Alcance pendiente

No se cambia el contrato `onUpdate()`/`this.dt`, física, animación, renderer ni autoría de scripts. La interpolación TRS existente se limita a cuerpos dinámicos y personajes capturados. Los cambios decorativos mediante `moveAt`, `rotateAt`, `scaleAt` fuera de la captura física pueden seguir presentando saltos a baja frecuencia. La frecuencia de muestreo de animación es independiente y puede limitar suavidad por sí misma. La interpolación universal requiere un contrato adicional que distinga cambios continuos, asignaciones instantáneas, jerarquías y teletransportaciones. No certificarla ni afirmar ausencia general de desfases. La ejecución de scripts del proyecto durante Play sigue pendiente de aislamiento seguro. Consultar [0.9.110](EDITOR_09110.md) para el resto del alcance. No certificar 1.0 estable, GPU física o móviles.
