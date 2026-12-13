# 0.9.109 — Unified Update (candidata experimental)

## Contrato aprobado

Un callback periódico público para scripts nuevos: `onUpdate()` sin argumentos. `this.dt` es un getter no enumerable y de solo lectura, en segundos de simulación acumulados desde la ejecución anterior (cero inicialmente). El reloj fijo existente es la única autoridad. `static updateHz = 15` permite una frecuencia individual positiva que no supere la frecuencia fija; por defecto se ejecuta en cada paso fijo. Las frecuencias no divisoras acumulan la fracción; dt puede variar entre múltiplos del paso fijo. No hay reloj adicional, temporizador individual ni ejecución adaptativa arbitraria. No se simula tiempo de pausa o desactivación. Los callbacks son síncronos.

```js
export default class Energy extends Script {
    static updateHz = 15;
    onInitialize() { this.energy = 100; }
    onUpdate() { this.energy -= 2 * this.dt; }
}
```

`Script` se importa de la entrada ES Modules del motor, con ruta relativa al archivo del desarrollador. Los hooks nuevos son `onInitialize`, `onEnable`, `onUpdate`, `onDisable`, `onDestroy`. `this.actant` es la referencia canónica del script. Por compatibilidad se conservan temporalmente el getter `this.entity` y hooks de la API anterior (`initialize`, `fixedUpdate`, `update`, `destroy`); mezclar `onUpdate` con los dos callbacks periódicos legacy es error explícito. No se ha hecho la migración masiva de `Entity`/`entity` del resto del motor, formatos ni código histórico. No se han agregado eventos de colisión ni un sistema nuevo de comandos físicos, atributos editables o autorización de scripts; se mantienen las restricciones de registro explícito y exportación de 0.9.108. No se ejecuta código importado automáticamente.

## Presentación sincronizada

`PhysicsPresentation` captura las traslaciones antes y después del paso físico. Genera un desplazamiento de presentación temporal para cuerpos dinámicos/Character Controllers compatibles y sus descendientes. Las matrices de simulación y sus versiones se conservan independientes para consultas físicas y streaming; no se modifica la posición autoritativa para interpolar. Se reutilizan animación y attachments a huesos del motor; cámaras se evalúan después de animación y attachments. Al terminar el frame se cierra el contexto de presentación mediante finally. El paso manual presenta el estado exacto. Teletransportación externa detectada, cambio de padre/origen y muestras obsoletas invalidan interpolación. Editor y runtime autónomo activan `interpolatePhysics:true`; instancias programáticas pueden optar explícitamente. No se interpola rotación, escala ni cualquier transformación arbitraria de scripts. La interpolación clásica supone hasta un paso fijo de retraso visual (16.67 ms a 60 Hz); no garantiza respuesta instantánea, ni coherencia de todas las animaciones con LOD, IK, ragdolls o dependencias arbitrarias. No se certifican todos los casos de plataforma móvil, teletransporte y cámara física.

## Auditoría integrada

Extraer el ZIP en carpeta nueva, ejecutar START.bat y abrir el editor (puerto 8918). Ayuda → Acerca de: 0.9.109. Ayuda → Auditar editor; en F12 buscar `Editor native audit JSON`, revisar `unifiedUpdate.passed` y `unifiedUpdate.results`. Enviar la línea completa para evaluar en hardware del operador. No se necesita instalar otra demo ni librerías.

La auditoría reproduce un segundo de simulación en cada frecuencia ideal 15, 30, 60, 120 FPS, con World, Clock, ScriptSystem, Physics, Animator y Camera Controller reales de CPU; 60 callbacks de jugador, 15 de IA, dt acumulado de 1 s, desplazamiento de 2 m, error máximo de attachment 2.3842e-7 y de cámara/posición autoritativa cero. A 120 FPS: 2 frames repetidos de arranque frente a 60 con presentación no interpolada en el ensayo previo. No son FPS medidos del renderer ni prueba GPU. Auditoría incluida en el editor existente, no un nuevo sistema de simulación.

## Validación y gates

- `npm test`: 927/927; incluye 5 regresiones nuevas (cuatro frecuencias, dt de solo lectura y frecuencia 23 Hz/reactivación, tasas inválidas y callbacks incompatibles, matrices/raycast autoritativos, teletransportación/reparentado/origen/frame obsoleto).
- `npm run check`: 278 archivos JS.
- Chromium: editor-dom, editor-assets-layout, editor-virtual-layout, runtime-entry, todos exit 0. GPU simulada. DOM incluye auditoría nueva y Play/Pause/Stop de script de confianza.
- Benchmark A/B de solver CPU con interpolación fuera de la prueba: estados y estadísticas equivalentes, pero variabilidad de tiempos: raycasts a 5000 cuerpos p50 3.80→6.73 ms en el primer ensayo, 6.64→6.56 ms en la repetición aislada. La diferencia inicial no se reprodujo; no se declara mejora de rendimiento ni cierre del gate físico. Requiere medición reproducible en equipo del operador y coste de presentación bajo carga.
- Sin dependencias npm nuevas, sin cambios a formatos de proyecto; AGENTS.md SHA-256 `3e5c7554a39c7fd01967e754d9d8bc9fe06718aeccec113d6a603aa35ec0ba5e`.

Quedan pendientes certificación GPU real y móvil, validación bajo carga sostenida, migración completa de nomenclatura, optimización de recorridos del ScriptSystem, integración segura de scripts authored/exportados y gates de 0.9.108. No es una versión 1.0 estable. Física externa y WASM siguen pospuestos por el operador.
