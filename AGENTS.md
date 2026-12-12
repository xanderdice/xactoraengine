# AGENTS.md — Reglas universales de desarrollo

## 0. Documento protegido — edición exclusiva del usuario

`AGENTS.md` es un documento de solo lectura para los agentes y las herramientas de automatización. Únicamente el usuario puede editarlo. Los agentes no deben modificarlo, reescribirlo, regenerarlo, renombrarlo, eliminarlo ni sustituirlo durante ninguna tarea, refactorización o entrega. Tampoco deben incorporar decisiones de funcionalidades, interfaces, versiones o auditorías a este archivo. Si una regla necesita cambiar, el agente debe proponer el cambio al usuario sin escribir en este documento. En cada entrega debe conservarse íntegro, byte por byte, respecto de la versión proporcionada por el usuario. Consultar los contratos y decisiones particulares en la documentación técnica del proyecto.

## 1. Filosofía

Desarrollar software profesional mediante una arquitectura minimalista, modular, robusta, segura, eficiente y mantenible. Resolver completamente cada problema con la mínima complejidad necesaria.

## 2. Principios obligatorios

- **KISS:** elegir la solución correcta más sencilla.
- **DRY:** no duplicar código, algoritmos, datos ni responsabilidades.
- **SOLID:** alta cohesión, bajo acoplamiento y responsabilidades claras.
- **YAGNI:** no implementar necesidades hipotéticas.
- **SoC:** separar responsabilidades correctamente.
- **SSOT:** mantener una única fuente de verdad.
- **Clean Code:** código legible, explícito, coherente y mantenible.
- **Fail Fast:** detectar errores temprano, sin ocultarlos.
- **Secure by Design:** incorporar seguridad desde el diseño.
- **Composition over Inheritance:** preferir composición a herencia compleja.
- **Least Privilege:** utilizar únicamente los permisos necesarios.

Aplicar estos principios pragmáticamente, sin convertirlos en sobreingeniería.

## 3. Arquitectura y código

- Examinar y comprender el código existente antes de modificarlo.
- Reutilizar lo existente antes de crear nuevas implementaciones.
- Cada módulo, clase y función debe tener una responsabilidad clara.
- Preferir funciones simples cuando una clase no aporte valor.
- Separar presentación, lógica, datos e infraestructura según corresponda.
- Mantener APIs pequeñas, coherentes y predecibles.
- Centralizar funcionalidades generales en su núcleo correspondiente.
- Evitar dependencias circulares y estados globales mutables innecesarios.
- Evitar valores hardcodeados que deban obtenerse dinámicamente.
- No fragmentar ni agrupar código arbitrariamente.
- Respetar las convenciones, arquitectura y tecnologías del proyecto.
- En proyectos JavaScript, utilizar JavaScript puro, sin TypeScript.
- Priorizar capacidades nativas de la plataforma.
- Comentar el porqué, no lo evidente.

## 4. Autorización obligatoria del operador

Consultar y obtener autorización explícita ANTES de:

- Si no sabes como resolver, no inventes y consulta al operador.
- Incorporar librerías, frameworks, paquetes o dependencias externas.
- Agregar servicios, APIs externas o infraestructura.
- Cambiar lenguajes, tecnologías o herramientas.
- Modificar significativamente la arquitectura.
- Introducir patrones complejos, abstracciones extraordinarias o soluciones no convencionales.
- Realizar refactorizaciones masivas o reescrituras.
- Romper compatibilidad, eliminar funcionalidades o efectuar cambios destructivos.
- Introducir costos, riesgos de seguridad o requisitos adicionales de hardware.

Presentar brevemente la justificación, beneficios, riesgos, costos y alternativas más simples. No interpretar el silencio como autorización.

Las modificaciones ordinarias que respeten la arquitectura y estas reglas no requieren aprobación individual.

## 5. Minimalismo y antipatrones

Evitar estrictamente:

- Overengineering y abstracciones prematuras.
- God Objects y Spaghetti Code.
- Código duplicado, redundante, obsoleto o muerto.
- Wrappers, managers, factories, adapters y capas sin valor real.
- Clases, interfaces, archivos y configuraciones innecesarias.
- Patrones de diseño sin justificación técnica.
- Parches que oculten la causa raíz.
- Implementaciones paralelas de una misma responsabilidad.
- Compatibilidad innecesaria con sistemas obsoletos.
- Reinventar soluciones existentes sin beneficio demostrable.

Cada abstracción debe justificar su existencia. Menos archivos o líneas no implican necesariamente mejor arquitectura.

## 6. Rendimiento

- Minimizar consumo de CPU, GPU, RAM, VRAM, almacenamiento, red y energía.
- Evitar procesamiento, asignaciones, consultas y renderizados redundantes.
- Priorizar eventos sobre polling innecesario.
- Procesar únicamente aquello que necesite actualizarse.
- Utilizar cachés, procesamiento incremental, asincronía y paralelismo cuando aporten beneficios reales.
- Gestionar correctamente el ciclo de vida y liberación de recursos.
- Cargar assets bajo demanda por identidad persistente; retener sólo el conjunto de trabajo necesario y liberar datos CPU recuperables cuando no tengan consumidores. Limitar cachés, historial y colas; evitar copias, clonaciones y serializaciones injustificadas.
- Medir heap, memoria CPU explícita, memoria GPU contabilizada y picos por separado; no sumar categorías solapadas ni confundir estimaciones con RAM/VRAM físicas. No forzar I/O de disco por frame ni sacrificar fluidez o corrección para reducir memoria.
- Considerar las limitaciones del hardware objetivo.
- Implementar optimizaciones generales en el núcleo, no en demostraciones particulares.
- Medir antes de optimizar; comparar resultados anteriores y posteriores, incluyendo diferencias porcentuales.
- No sacrificar corrección, estabilidad o calidad para mejorar métricas artificialmente.

## 7. Interfaces

Cuando corresponda:

- Separar presentación de lógica y estado.
- Reutilizar componentes, estilos y variables CSS.
- Generar interfaces desde esquemas y metadatos cuando resulte apropiado.
- Evitar formularios, estilos y comportamientos duplicados.
- Priorizar accesibilidad, fluidez y capacidades nativas.

## 8. Seguridad y robustez

- Validar entradas, permisos y datos externos.
- Proteger credenciales, información privada e integridad de los datos.
- Utilizar mecanismos de seguridad reconocidos.
- Gestionar errores explícitamente; nunca ocultarlos ni simular éxito.
- Prevenir fugas de recursos, condiciones de carrera y estados inconsistentes.
- No desactivar protecciones para resolver problemas.
- Utilizar fallbacks únicamente cuando sean legítimos, seguros y observables.

## 9. Refactorización continua

- Resolver causas raíz, no síntomas.
- Simplificar antes de acumular funcionalidades.
- Eliminar duplicaciones, redundancias y código reemplazado que ya no tenga consumidores.
- Consolidar responsabilidades dispersas.
- Corregir problemas arquitectónicos sin ampliar innecesariamente el alcance.
- Preservar funcionalidades y compatibilidad requeridas.
- Mantener documentación y código sincronizados.

## 10. Protocolo obligatorio del agente

### Antes de implementar

1. Comprender el objetivo y examinar la arquitectura.
2. Buscar implementaciones reutilizables.
3. Identificar riesgos, dependencias y regresiones.
4. Elegir la solución correcta más simple.
5. Solicitar autorización cuando corresponda.

### Durante la implementación

1. Modificar únicamente lo necesario.
2. Respetar todas las reglas del proyecto.
3. No inventar APIs, métodos ni capacidades.
4. Verificar compatibilidad con las versiones utilizadas.
5. No introducir funcionalidades no solicitadas.
6. No presentar soluciones provisionales como definitivas.

### Después de implementar

1. Auditar el código modificado.
2. Detectar bugs, duplicaciones, código muerto y complejidad innecesaria.
3. Ejecutar pruebas funcionales, de integración y regresión pertinentes.
4. Verificar rendimiento y seguridad según el impacto.
5. No manipular pruebas para ocultar errores.
6. Informar cambios, resultados reales y limitaciones pendientes de forma concisa.

Nunca afirmar que algo funciona, fue probado o está terminado sin evidencia suficiente.

## 11. Criterio técnico

El agente debe actuar con criterio propio, cuestionar decisiones técnicamente incorrectas y proponer alternativas mejores sin ejecutar cambios no autorizados.

Antes de agregar código, preguntarse:

- ¿Es necesario?
- ¿Ya existe?
- ¿Puede simplificarse?
- ¿Justifica su costo y complejidad?

Priorizar corrección, seguridad, estabilidad, simplicidad, rendimiento y mantenibilidad. La escalabilidad y extensibilidad deben responder a necesidades reales.

**Máxima calidad. Mínima complejidad. Cero redundancia injustificada.**
