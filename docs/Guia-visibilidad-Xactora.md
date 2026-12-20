# Cómo dar a conocer Xactora Engine

**Objetivo del primer mes** — Que alguien que busca un motor 3D para JavaScript encuentre Xactora, entienda qué ofrece y pueda abrir una escena. Empezá por GitHub y una demostración que puedas compartir. Usá el inglés como idioma principal para llegar a desarrolladores de distintos países.

## 1. Configurá el repositorio

GitHub busca por defecto en nombre, descripción y temas. El contenido del README se puede consultar con `in:readme`. Por eso, completá **About** aunque el README ya esté publicado.

**Nombre sugerido si creás un repositorio nuevo** — `xactora-engine`. Si ya existe uno con enlaces y usuarios, conservá su dirección salvo que tengas una razón concreta para cambiarla.

**Description** — Copiá este texto en el engranaje de About.

> JavaScript 3D game engine for the web with native WebGPU, WGSL shaders and a visual editor. Import GLB models, run physics in a Web Worker and export browser games.

**Topics** — Agregalos como temas individuales. GitHub permite hasta 20. Estos 15 describen capacidades del motor.

```text
webgpu javascript game-engine 3d-engine wgsl game-development browser-games 3d-graphics web-workers gltf glb gpu-instancing occlusion-culling gaussian-splatting level-of-detail
```

**Website** — Usá la dirección pública de la demo o de la documentación cuando esté disponible. Las direcciones 127.0.0.1 del README sirven únicamente para quien ya arrancó el servidor en su computadora.

**README** — Guardá una copia del anterior en Git y colocá el nuevo README.md en la raíz, junto a package.json. Conservá el logo en `editor/public/xactoraengine.webp`. Verificá los enlaces desde GitHub. Si tenés una captura real del editor en el repositorio, insertala debajo del primer párrafo con esta línea, ajustando la ruta al archivo real.

```md
![Xactora WebGPU editor showing a GLB scene, hierarchy and triangle counters](screenshots/screenshot01.webp)
```

Mantené la exclusión de screenshots/ del ZIP de código. Si usás el mismo README en el ZIP, evitá rutas a imágenes ausentes. Una URL pública estable es otra opción.

**Vista previa al compartir** — En Settings → General → Social preview, subí una imagen de 1280 × 640 px. Usá una captura real, el nombre Xactora Engine y una frase corta como “Build 3D browser games with JavaScript and WebGPU”. Antes de publicarla, ocultá rutas personales y datos de proyectos.

**Licencia** — La distribución 0.10.62 revisada carece de licencia general. Decidí qué usos querés permitir y documentalos antes de anunciar el proyecto como open source. Si en el repositorio público ya existe una licencia, ajustá la sección final del README para que coincida. Revisá los permisos de modelos y texturas antes de compartir una demo.

## 2. Publicá una prueba que se entienda en 20 segundos

Grabá el panel de triángulos mientras la cámara sale de detrás de una pared y vuelve. Dejá visibles los contadores. Para citar los resultados del laboratorio, usá el recorrido exacto del informe, donde se mueve la pared. Si grabás otra escena, mostrale al público sus propias cifras.

| Tiempo | Plano | Texto sugerido |
| --- | --- | --- |
| 0–4 s | Escena con GLB visibles | 676 GLB instances · 1,038,348 triangles |
| 4–10 s | Pared delante de las instancias | Hybrid occlusion · 12 main-pass triangles |
| 10–15 s | Una instancia visible | 1 visible GLB + wall · 1,548 triangles |
| 15–20 s | Recuperación de la escena y nombre | Xactora Engine · JavaScript + WebGPU |

El tercer plano pertenece a la prueba de lote mixto. Rotulalo como tal si editás ambas pruebas en un solo video. Evitá convertir el porcentaje de triángulos descartados en una promesa de FPS. La prueba usa copias de una misma malla.

**Título para YouTube o un artículo**

> WebGPU occlusion culling in JavaScript — 676 GLB instances in Xactora Engine

**Texto para GitHub Releases, LinkedIn o comunidades de desarrollo**

> I’m building Xactora, a JavaScript 3D game engine with a visual editor and a WebGPU renderer. In the 0.10.62 test scene, a wall hides 676 GLB instances. Main-pass geometry drops from 1,038,348 triangles to 12 and returns when the wall moves away. The repo includes the test scene and a local lab. I’d love to hear how it runs on integrated GPUs. Please include your browser and GPU if you try it.

Agregá al final los enlaces reales al repositorio y a la demostración. Publicá en comunidades que permitan mostrar proyectos. En cada una, explicá una decisión técnica y pedí una prueba concreta. Evitá repetir el mismo anuncio en muchos lugares.

## 3. Prepará una página para Google y Bing

Usá una página pública HTTPS de un dominio que controles o GitHub Pages. Para Pages, publicá una carpeta dedicada con la portada y una demo estática exportada. Evitá exponer proyectos privados. El editor completo requiere el servidor local de Node.js. Probá la demo en el alojamiento definitivo, incluidos los Workers, los archivos multimedia, las rutas relativas y las cabeceras que necesite el proyecto.

**HTML sugerido para la portada en inglés**

```html
<title>Xactora Engine — JavaScript 3D game engine for WebGPU</title>
<meta name="description" content="Build 3D browser games with Xactora. Explore the visual editor, import GLB models and try WebGPU occlusion culling in a JavaScript scene.">
```

Incluí un H1 claro, una captura con texto alternativo y una explicación en HTML que se pueda leer aunque WebGPU no esté disponible. Cuando existan, enlazá con enlaces HTML normales a la demo, el repositorio, la documentación y las pruebas. Añadí el enlace inverso desde About y el README. No uses etiquetas de palabras clave ni repitas términos artificialmente.

**Tres páginas útiles para búsquedas concretas**

| Título en inglés | Contenido que debe resolver |
| --- | --- |
| Build your first WebGPU game scene with JavaScript | Código completo, requisitos, resultado esperado y solución de errores comunes |
| Import GLB models into a browser game | Importación en el editor, escala, materiales y una escena descargable con permisos |
| How WebGPU occlusion culling works in Xactora | Prueba con pared, diferencia entre instancias y malla única, conteo de triángulos y límites |

**Indexación**

1. Abrí la página en una ventana privada. Comprobá que no pida iniciar sesión, devuelva HTTP 200 y muestre texto y enlaces sin depender de la GPU.
2. Verificá la propiedad de tu sitio en [Google Search Console](https://search.google.com/search-console/). Inspeccioná la URL de la portada y solicitá su indexación. Aplicalo al sitio que controlás, no a github.com.
3. Si publicás varias páginas, generá un sitemap con sus URL públicas definitivas y envialo en Search Console y [Bing Webmaster Tools](https://www.bing.com/webmasters/). Evitá listar recursos internos, localhost o páginas sin publicar.
4. Revisá si hay bloqueos por robots.txt o noindex. La solicitud de rastreo no garantiza indexación ni posición. No hace falta repetirla cada día.

## 4. Medí antes de cambiar de estrategia

Anotá una línea base al publicar y repetí la medición cada siete días. GitHub muestra tráfico de los últimos 14 días. Guardá los valores semanales para evitar perder el histórico. Compará ventanas de igual duración sin sumar períodos solapados.

| Señal | Dónde verla | Decisión |
| --- | --- | --- |
| Visitantes únicos, clones y sitios de referencia | GitHub → Insights → Traffic | Detectá qué publicaciones atraen visitas y pruebas |
| Impresiones, clics y consultas | Search Console → Rendimiento | Si hay impresiones y pocos clics, revisá el título y el texto de la portada |
| Consultas con y sin “Xactora” | Search Console | Si solo aparece la marca, priorizá tutoriales que respondan búsquedas técnicas |
| Informes de usuarios con navegador y GPU | Issues o Discussions, si están habilitados | Identificá obstáculos de instalación y compatibilidad |

Comprobá que el repositorio sea público buscando `xactora in:name`, `Xactora in:readme` y `topic:webgpu topic:game-engine language:JavaScript` en GitHub. Estos filtros sirven para comprobar la presencia del proyecto. La posición puede variar.

## Referencias oficiales

- GitHub — [Búsqueda de repositorios](https://docs.github.com/en/search-github/searching-on-github/searching-for-repositories), [temas](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics), [vista previa](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview), [tráfico](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository), [Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) y [licencias](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository).
- Google — [Guía de SEO](https://developers.google.com/search/docs/fundamentals/seo-starter-guide), [solicitar rastreo](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl) y [sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
- Bing — [Envío de sitemaps](https://www.bing.com/webmasters/help/sitemaps-3b5cf6ed).
