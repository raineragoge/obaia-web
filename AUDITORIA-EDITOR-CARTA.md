# Auditoría y pruebas del editor de Carta

La intervención parte de la rama feature/obaia-editor-visual en 2fae19d. Antes de editar se hizo una copia en caliente de SQLite fuera del repositorio. SQLite devolvió ok en la comprobación de integridad. La ampliación usa el mismo esquema, autenticación, sesiones, almacenamiento de imágenes y control de revisiones. El campo Carta se incorpora a borradores, publicaciones y versiones cuando se guardan. Recuperar un documento anterior sin Carta conserva el catálogo independiente actual.

## Comparación con la web oficial

| Página | Resultado |
| --- | --- |
| Inicio | Coinciden los recursos de tipografía, CSS, fotografías y movimiento referenciados y la secuencia de secciones principales. Se conservaron la galería editable y el orden inclusivo acordado para el proyecto. El logotipo y los enlaces de las cartas conservan el modo dentro del editor. |
| Brunch | El catálogo oficial tenía el mismo hash Git que el del proyecto. El HTML difiere en las versiones de las referencias al renderizador y la hoja de estilos. Se conservaron las seis categorías, fotografías, precios y navegación. |
| Carta | El contenido inicial coincide con las cinco secciones de la web oficial, en el mismo orden. Se comprobaron los nombres, las descripciones y los precios de los 19 productos, la navegación y el contenido del HTML inicial. |

## Corrección de Carta después de 2b07b1f

La primera integración había conservado tres categorías adicionales del proyecto anterior. Se retiraron Tostadas, Yogur y fruta y Café y más de Carta, junto con sus 19 productos, tres suplementos y referencias fotográficas exclusivas. Se corrigieron tanto el catálogo editable como la navegación, la descripción y el HTML que aparece antes de cargar los datos. Brunch conserva sus seis categorías y sus 41 productos.

Antes del ajuste se hizo una copia íntegra de SQLite y del catálogo de Carta. La revisión 30 todavía usaba el catálogo inicial de Carta, por lo que bastó con corregir los archivos. No se modificaron los borradores, las sesiones ni el historial. Las pruebas comprueban las cinco categorías, 19 productos y cinco suplementos al abrir el editor, la vista previa y la página pública. También se comprueba la página sin JavaScript y la separación respecto a Brunch.


Edge comprobó a 390 y 1440 px que los encabezados de las tres páginas usan Montserrat, tinta granate #751b38 y fondo crema #fffbf0. La comparación conserva héroes, imágenes, reglas responsive y la navegación horizontal de Carta. Se conservaron los motores de animación y se ejercitó la navegación con movimiento activado. Las capturas son de Edge en Windows. [Inicio oficial](https://obaia.net/) · [Brunch oficial](https://obaia.net/brunch.html) · [Carta oficial](https://obaia.net/carta.html)

## Pruebas ejecutadas

| Prueba | Resultado |
| --- | --- |
| npm run check y npm test | PASS. Cuatro pruebas de servidor cubren acceso privado, origen, CSRF, caducidad, validación, concurrencia, persistencia, independencia y revisión de cambios de las tres páginas. |
| npm run test:browser y npm run test:carta | PASS en Edge a 320, 390, 768, 1024 y 1440 px. La prueba de Carta incluye altas, cambios y bajas de producto y suplemento, tamaños, textos de 350 caracteres, fotografías vertical y horizontal, visor, navegación, publicación y controles ausentes en vistas públicas. |
| npm run test:navigation, npm run test:editing y npm run test:modules | PASS. Navegación entre editores y vistas previas, conservación de cambios ante un conflicto, cierre de diálogos y devolución del foco. |
| Copias y versiones | PASS. Versión nombrada de los dos catálogos, copia con una foto subida y recuperación en otra base; verificación de la privacidad de la foto antes de publicar y después de revertir. |
| Pages Functions con D1 emulado | PASS. Compilación, autenticación, Carta en editor y vista previa, guardado, publicación, copia y reversión. |

La prueba de navegación anterior esperaba una Carta de solo lectura y se actualizó para verificar sus controles contextuales. El visor se adaptó para vincular las fichas creadas después de cargar la página. La navegación por categorías ahora consulta las secciones vigentes cada vez que cambia el catálogo y conserva la sección activa.

Queda pendiente la validación bajo HTTPS en el futuro destino autorizado de Cloudflare. El límite de las copias descargables sigue siendo de 24 MB. La web oficial permanece intacta y el editor se sirve en el puerto 4193.
