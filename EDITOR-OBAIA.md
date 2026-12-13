# Editor visual de OBAIA

El editor de Inicio, Brunch y Carta de Açaí abre en [/admin](http://127.0.0.1:4193/admin) y usa la cuenta anterior. Al navegar a otra página, guarda los cambios aplicados en el borrador. Si falla el guardado, conserva la página de origen y los cambios pendientes. Los dos catálogos tienen fichas, fotos, suplementos y tamaños independientes. Publicar muestra los cambios agrupados por página.

La página carta.html conserva el diseño existente y consulta su catálogo publicado. Las vistas previas de Inicio, Brunch y Carta requieren autenticación. Los idiomas y el español de respaldo proceden de los diccionarios del sitio para cada superficie. Consulta la [auditoría visual y comercial](AUDITORIA-EDITOR-CARTA.md).

## Revisión en Windows

Con Node 22.16 o posterior, ejecuta npm.cmd ci. Define OBAIA_DATABASE con la ruta absoluta de la copia privada preparada por la migración y PORT con 4193. Ejecuta npm.cmd start y abre /admin. La base anterior permanece disponible aparte. Publicar en esta instancia cambia el catálogo activo de esta instancia. Las pruebas usan bases independientes y cuentas desechables.

Para comprobar una entrega limpia, ejecuta npm.cmd run check, npm.cmd test, npm.cmd run test:browser, npm.cmd run test:editing, npm.cmd run test:modules, npm.cmd run test:navigation, npm.cmd run test:carta y npm.cmd run build. Las pruebas de navegador abren Edge y guardan capturas en review/. OBAIA_BROWSER permite usar otro canal instalado de Chromium. Las pruebas de navegador no necesitan credenciales de OBAIA.

## Migración

1. Confirma la rama y el último despliegue. El punto de partida comprobado en Git y Pages es 6330971aefa1e93962ffc0ec3735b2b37a9f848e. Compara los cinco archivos comprobados en esta revisión si el despliegue cambia antes de publicar.
2. Mantén la carpeta anterior y sus archivos media. Con Node y la instalación de Sharp del panel anterior, ejecuta el comando siguiente con una carpeta nueva, privada y exterior a ambos proyectos.

   ~~~powershell
   $legacy = 'C:\Users\rainer\Downloads\obaia_website-main\OBAIA-categorias-mejoras'
   $env:OBAIA_SHARP_PATH = Join-Path $legacy 'node_modules\sharp'
   node tools/migrate.mjs $legacy 'C:\ruta-privada\obaia-migracion'
   ~~~

3. La migración toma un backup consistente de SQLite, conserva la derivación de la contraseña y las sesiones vigentes, y verifica la importación SQL en otra base SQLite. Copia el histórico y conserva el borrador y la publicación antiguos como versiones nombradas. Inicializa el editor y la publicación con el catálogo de la web aprobada. Así se puede comparar y recuperar la carta del panel anterior antes de publicarla.
4. Custodia obaia-anterior.sqlite, obaia-editor.sqlite e importar-d1.sql fuera del repositorio y de la carpeta de sitio. Los dos últimos contienen credenciales derivadas y datos privados, por lo que su acceso debe limitarse a quien realiza la migración. El catálogo publicado mantiene Overnight a 9,50 €. La documentación del panel antiguo mencionaba «Consulta en barra», pero la base SQLite activa consultada tenía 9,50 € tanto en borrador como en publicado.

## Publicación en Cloudflare Pages

El proyecto existente se llama obaia y está conectado a GitHub. Las bases D1 de producción y revisión son independientes. La aplicación usa D1 para datos, sesiones y fotografías.

1. Después de aprobar el cambio y el destino, configura una base D1 dedicada al entorno autorizado. Para revisar una versión preliminar, usa una base independiente de la definitiva y un conjunto de datos desechable.
2. En una base nueva aplica server/001-auth-and-content.sql y server/002-editor.sql e importa los datos iniciales. Aplica server/003-retention.sql tanto en producción como en revisión antes de desplegar esta versión. Los catálogos antiguos que carecen de Take Away conservan la carta actual al recuperarlos.
3. En Pages, configura el comando de compilación npm run build, la carpeta de salida dist, Node 22.16 o posterior y el runtime con fecha de compatibilidad 2026-07-01 y nodejs_compat. Vincula OBAIA_DB a la base del entorno y configura OBAIA_ORIGIN con el origen HTTPS exacto donde iniciará sesión la propietaria, sin barra final. Conserva configuración independiente en producción y vista previa.
4. Tras la aprobación para enviar la rama, despliega primero en el entorno acordado. Verifica login, cookie Secure, respuesta privada a rutas anónimas y el contenido de Inicio y los catálogos de Brunch y Carta. Prueba guardar, publicar, recuperar texto y foto en el entorno independiente. En la web pública, compara el catálogo inicial y confirma la revisión antes de editar datos reales.
5. Para revertir una publicación de contenido, usa Ajustes → Historial y recuperación de cambios → Deshacer última publicación. Para revertir código, restaura el despliegue anterior de Pages, identificado como 6330971. El sitio anterior volverá a servir su catálogo estático. Conserva D1 para recuperar cualquier trabajo posterior y exporta su estado antes de una restauración de infraestructura.

La copia de Ajustes incluye la web publicada, el borrador y sus fotografías subidas. Al recuperarla se elige qué contenido cargar como borrador. Las copias anteriores también permiten seleccionar una de sus versiones o revisiones. Las fotografías originales del diseño se distribuyen con el sitio. El editor admite siete versiones guardadas y conserva la selección predeterminada hasta que se elija otra o se elimine. Usar la predeterminada carga un borrador para revisar.

El límite de la copia es de 24 MiB. El borrador y la web publicada pueden referenciar en conjunto hasta 20 MiB de fotos codificadas en base64, para que la copia siga cabiendo con los catálogos. El conjunto de fotos subidas está limitado a 200 MiB para reservar espacio en D1. Las fotos se aceptan como JPG, PNG o WebP de hasta 10 MiB y se guardan en WebP de hasta 1600 px por lado y 1,45 MB por foto.

El Worker server/retention-worker.toml ejecuta la limpieza diariamente con la base de producción. Una foto empieza a contar siete días de gracia la primera vez que se detecta sin uso. Se comprueba de nuevo que siga sin referencias antes de retirarla. Se tienen en cuenta la publicación, el borrador, la publicación anterior, el historial y las versiones guardadas. Si se revierte este despliegue, pausa primero el Worker de limpieza para mantener el comportamiento de la versión anterior.

Referencias técnicas. [SQLite en Node 22](https://nodejs.org/download/release/latest-jod/docs/api/sqlite.html) · [Bindings en Pages](https://developers.cloudflare.com/pages/functions/bindings/) · [Límites de D1](https://developers.cloudflare.com/d1/platform/limits/)
