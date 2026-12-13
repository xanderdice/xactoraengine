# 0.9.110 — Unified Update y autoría de scripts (candidata)

## Contrato de programación

- `Actant`, `createActant()`, `world.actants`, `this.actant`. Se retiran los alias públicos anteriores `Entity`, `createEntity()` y `this.entity`. Los proyectos JSON v1/v2 conservan su formato, incluida la clave histórica `entities`; no se reescriben por un cambio de nomenclatura. Algunos nombres locales, informes y registros internos todavía utilizan `entities`.
- Callbacks opcionales: `onInitialize`, `onEnable`, `onUpdate`, `onDisable`, `onDestroy`. Se rechazan los callbacks legacy de actualización; los scripts anteriores deben migrarse. El scheduler ejecuta una única fase fija antes de física y elimina el recorrido de scripts durante presentación. No se cambia el reloj central.
- `onUpdate()` sin argumentos, `this.dt` de solo lectura en segundos de simulación; `static updateHz` opcional hasta la frecuencia fija. No se garantiza determinismo absoluto ni adaptación automática de scripts críticos.
- `Transform.setPosition/setRotation/setScale` son asignaciones absolutas. `moveAt`, `rotateAt`, `scaleAt` integran una tasa durante el callback sin que el usuario multiplique por `dt`. Coordenadas locales respecto del padre, metros/s, ángulos Euler rad/s, escala aditiva/s. No son velocidades persistentes ni fuerzas: se aplican cada vez que se invocan. Se rechazan fuera de `onUpdate`, con matriz explícita, valores inválidos, cuerpos dinámicos o Character Controller. Usar las operaciones físicas existentes para esos casos. No se agregan variantes redundantes.

```js
import { Script } from 'xactora'; // import map incluido en la exportación
export default class Rotator extends Script {
    static updateHz = 30;
    onUpdate() { this.actant.transform.rotateAt(0, 2, 0); }
}
```

## Presentación

`PhysicsPresentation` interpola TRS de cuerpos dinámicos y personajes capturados alrededor del paso físico: posición y escala lineal, rotación por quaternion (arco corto). Mantiene el estado autoritativo y las consultas físicas separados. Los descendientes utilizan el padre visual. Invalida ante teletransporte posterior a la captura, cambio de padre/origen y datos incompatibles. No es interpolación universal de todos los scripts: los cambios de Transform realizados fuera de la captura física, incluidos objetos decorativos con `rotateAt`, no reciben automáticamente interpolación. El solver actual no se amplía. La interpolación de escalas se prueba sintéticamente; la física actual no simula deformaciones. Conserva latencia visual de interpolación.

## Editor y distribución

- Crear JS desde Assets (plantilla ES Modules). Doble clic abre el editor de texto; Guardar JS o Ctrl+S escribe el archivo del proyecto con GUID, límite 2 MiB, escritura atómica y control SHA-256 de cambios externos. El archivo externo abierto por selector se descarga como antes. La edición no ejecuta código.
- Componente Script: varios bindings persistentes ordenados, con habilitación independiente y atributos primitivos (número, booleano, texto). El antiguo campo `asset` sigue legible. El Inspector permite agregar/configurar/quitar/reordenar. No hay extracción automática de esquemas desde código, atributos complejos ni IDE completo.
- Exportar juego: consentimiento explícito «Incluir código JavaScript de confianza». Se incluyen los módulos JS registrados (también los posibles imports relativos) y los entrypoints vinculados por GUID. Import map `xactora`; el cargador programático requiere `allowProjectScripts:true` o registro manual. El código debe ser de confianza. No hay análisis estático de dependencias arbitrarias ni sandbox. Servir el export en un origen independiente del editor, usando un servidor estático sin API de proyectos. Importar un asset, abrirlo o editarlo nunca ejecuta el JS.
- Play del editor conserva registro explícito de clases de confianza; no se ejecuta código arbitrario del disco en el origen privilegiado del editor. Queda pendiente separar el contexto de ejecución o acordar explícitamente otro modelo de confianza. No hay hot reload, debugger ni consola de IDE avanzada.
- Ayuda → Laboratorio Unified Update: página independiente de diagnóstico con robot esquelético, accesorio, Character Controller, cámara, selección de FPS, pausa y paso. No altera la escena del proyecto. El laboratorio visual necesita verificación en GPU real.

## Validación

Node: 933/933; sintaxis: 279 archivos. Casos agregados: tasas 15/30/60 Hz, setters absolutos, rechazo físico y contexto temporal en error, TRS y arco corto, bindings múltiples, guardado/conflicto, exportación de módulos autorizados. La auditoría CPU de 15/30/60/120 FPS verifica coherencia física, cámara y accesorio; no renderiza. Los escenarios TRS de rotación/escala son sintéticos. No hay certificación GPU, móvil ni benchmark sostenido de rendimiento. Consultar los resultados de Chromium en el checkpoint de continuidad.
