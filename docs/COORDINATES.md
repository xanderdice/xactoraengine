# Contrato permanente de coordenadas — 0.9.2

La API de mundo y de entidad adopta la convención espacial de Unity: sistema de mano izquierda (LH), X+ derecha, Y+ arriba, Z+ adelante/al fondo. Una unidad espacial = un metro. El plano horizontal es XZ y la gravedad apunta a -Y. No habrá dos sistemas de mundo seleccionables ni conversiones por vértice en el render.

## Transformaciones y cámara

- Posición local y global, jerarquía, matrices, colliders, físicas, navegación futura, animación, viento, agua, streaming, LOD, probes, gizmos y escenas futuras deben usar este contrato. El origen flotante desplaza posiciones, no cambia la base.
- Matrices column-major, vectores columna (`p_world = M * p_local`), composición padre * hijo. Cuaterniones `[x,y,z,w]`. Se conserva la API existente en radianes, Euler XYZ (`Rz * Ry * Rx`), no la API de ángulos en grados y orden ZXY de Unity. Una rotación Y de `Math.PI/2` lleva el frente local +Z a +X.
- Una cámara sin `target` mira a su +Z local; la luz direccional/spot sin `direction` también apunta por +Z local. Un `target` o `direction` explícito sigue siendo una coordenada/vector de mundo. La cámara actual usa +Y como referencia vertical; el roll independiente no está implementado (igual que en 0.9.1).
- El espacio privado de vista conserva -Z hacia delante (profundidad positiva = -view.z) y proyección WebGPU z NDC [0,1]. Para una cámara identidad, la vista es diag(1,1,-1,1). No se añade una matriz por objeto ni una segunda canalización. NDC Y+ arriba; CSS/píxeles Y+ abajo. Sombras, culling, clusters, skin LOD y streaming respetan la misma cámara.
- Conservar el producto vectorial numérico existente, y para geometría nativa la normal exterior coherente con `dot(cross(p1-p0,p2-p0),normal)>0`. En la vista LH una cara exterior así orientada se proyecta con winding horario. El renderer existente no descarta caras de malla por winding (`cullMode: none`); no se cambia esta política en 0.9.2. No confundir la convención de mundo con el espacio de vista o la orientación de textura.

## Fronteras de intercambio

- glTF/GLB 2.0 es RH, Y+ arriba, Z+ frente del asset y -X derecha. Convertir una sola vez en el importador con S=diag(-1,1,1,1): posición/normal/delta morph/traslación reflejan X; matriz local e inverse bind `S*M*S`; cuaternión `[x,-y,-z,w]`; también tangentes temporales de animación CUBICSPLINE. Invertir el orden de dos índices por triángulo antes de generar normales; UV y pesos no cambian. `parseGLB`/`accessor` conservan el dato fuente; `primitiveGeometry` y `nodeMatrix` entregan dato nativo. No aplicar una segunda reflexión en código de juego. Tangentes de malla authored y exportación GLB no implementados aún; el exportador futuro invierte la misma conversión (incluidos tangentes/handedness si se implementan).
- Baker offline y partición/streaming consumen las mismas funciones de importación; no duplican la conversión. Plan de lightmaps GLB versión semántica 2, conservando el contenedor binario WGLM1. Las versiones semánticas 1 (RH) se rechazan y dejan iluminación realtime; se deben regenerar los bakes del GLB original. No reutilizar matrices, layouts o iluminación calculados en otro sistema sin reconstrucción/validación.
- Web Audio usa coordenadas RH con -Z frontal: se refleja Z en posiciones y orientación del listener al escribir sus AudioParams; no en entidades. No se crean nuevos nodos ni se añade trabajo al frame de renderizado.

## Migración desde 0.9.1

Cambio de semántica espacial incompatible para contenido antiguo. Las escenas procedurales nativas mantienen sus valores de posición; al observar el mismo objetivo cambia la orientación horizontal respecto de la cámara RH anterior. Revisar cámaras/luces sin target/direction: si se desea conservar su dirección antigua, reorientarlas hacia el frente deseado (p. ej. yaw +π para una cámara horizontal). No hacer un espejo global de una escena que mezcla datos nativos y GLB. Reimportar GLB original sin modificarlo y regenerar WGLM versión 2. Escenas o datos externos antiguos requieren migración explícita de posiciones, rotaciones, direcciones, geometría y animaciones; todavía no existe un migrador genérico/exportador. El formato de subárbol de 0.9.3 marca explícitamente LH y versión 1 (ver SCENES_093.md); sigue siendo candidato, no API congelada. El editor futuro empleará gizmos X rojo, Y verde, Z azul y +Z frontal.

## Validación

Pruebas CPU de proyección (near/far y frustum), jerarquía/yaw, raycast, streaming/skin LOD, frontera de audio, GLB matrices/TRS/índices y animación cúbica, rechazo de WGLM legado. Run All incluye `World axes GPU audit JSON` dentro de la auditoría de materiales: color blanco al frente, rojo a derecha, verde arriba, azul con yaw +90°, magenta con target explícito hacia -Z. Mantener los checks anteriores sin ampliar tolerancias. Validación GPU nativa 0.9.2 aprobada: las tres escenas coinciden exactamente en World axes GPU; 233 aprobadas, cero bloqueantes, 3 experimentales UV2 conocidos. Pendientes Web Audio, input de hardware, sesión sostenida y móvil. Las pruebas CPU no certifican todos los efectos GPU. No se afirma una mejora de FPS sin medición comparable.

Referencias: Unity Manual, Rotation and orientation (https://docs.unity3d.com/Manual/QuaternionAndEulerRotationsInUnity.html); Khronos glTF 2.0, Coordinate System and Units (https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#coordinate-system-and-units).

## Gizmos de 0.9.5

Herramienta nativa opcional en `src/renderer/gizmos.js` con X rojo, Y verde, Z azul, grilla XZ y coordenadas CSS Y hacia abajo solo en proyección/picking. Reutiliza matrices de la cámara actual y Transform LH; no introduce una convención alternativa. Traslación world/local, rotación Euler/escala local; ver `EDITOR_095.md`.
