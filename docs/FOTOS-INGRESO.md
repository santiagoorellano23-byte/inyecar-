# Estado y fotos al ingresar · versión 0.6.0

## Video opcional (0.8.1)

Paso 2 incorpora «Videos del ingreso», con cámara/galería y hasta dos clips MP4/MOV. No reemplazan las fotos obligatorias ni las de cada daño. Límite por clip: 10 MiB, 30 segundos y 1280×720 (también vertical). La interfaz y el servidor comprueban tamaño y metadatos del contenedor; no transcodifican ni certifican el contenido. Grabar/exportar en 720p antes de elegir un clip de mayor resolución. La reproducción depende del códec soportado por el dispositivo; se ofrece descarga privada como alternativa.

Se reutilizan claves de carga, recuperación del borrador, vinculación transaccional e historial original. La migración 007 agrega una columna, sin reconstruir adjuntos ni alterar el CHECK histórico de fotos. Máximo seis cargas preparadas de video por borrador para limitar el espacio de reemplazos/descartes; no se purgan archivos automáticamente. Los clips seleccionados se conservan como evidencia privada y entran en respaldos. Ningún video se trata como una miniatura JPG, se reproduce automáticamente o se descarga al abrir el historial (`preload=none`). Soporte HTTP Range autenticado para reproducción parcial. Los límites de video también rigen para nuevas cargas de archivos de la orden; los anteriores no se modifican.

Pruebas en `test/video-ingreso.test.js`: contenedor, duración, resolución horizontal/vertical, tamaño, privacidad, reintento, vínculo, fotos obligatorias y presentación. Los contenedores sintéticos prueban validación y API; no acreditan decodificación audiovisual, cámara ni reproducción en un teléfono físico. Pendiente la comprobación visual y de reproducción por bloqueo del navegador integrado; no publicada en esta intervención.

Pedido del 11/11/2026: registrar el estado previo para poder consultarlo al entregar el auto. Implementación local sobre la candidata de movimiento; no publicada en Hostinger ni GitHub en esta intervención.

## Uso

Recepción pasa a siete pasos: Auto → Estado al ingresar → Motivo → Kilometraje → Autorización → Datos opcionales → Revisión.

El segundo paso requiere foto del tablero y foto del exterior, descripción de cada foto, decisión sobre testigos y daños, observación general y confirmación de que las fotos corresponden a este ingreso. Si hay daños previos exige también foto de detalle. Si hay testigos o el tablero no enciende exige aclaración; aun sin encender se fotografía el tablero. Agregar tantas vistas como hagan falta para cubrir los daños observados (máximo 12 fotos). No se infiere un diagnóstico de las imágenes.

Originales JPG/PNG/WEBP hasta 15 MB por archivo, sin compresión ni edición automática. El selector nativo permite elegir fotos; las opciones de cámara dependen del dispositivo. Falta comprobar cámara y teclado en teléfono físico; no se declara validada esa parte por emulación.

## «¿Cómo llega?» (0.7.0, diseño de Growth Labs Talleres)

Desde 0.7.0 el paso 2 usa la pantalla de Growth Labs Talleres (ver `docs/MEJORAS-GROWTH-0.7.md`): tablero y exterior con foto 4:3, más vistas del exterior, una tarjeta por daño con su descripción y su foto, hoja de origen (cámara o galería), reemplazo seguro (la anterior sigue hasta que el servidor confirma la nueva), cancelar, reintentar, quitar con «Deshacer», resumen de lo que falta y verificación que se vuelve a pedir solo ante un cambio. Las reglas de abajo siguen vigentes: formato 2, testigos opcionales con «Con testigos encendidos», «No enciende» siempre explicado, motor opcional (encendido o solo en contacto). El registro lo arma `registroIngreso()`; tablero y exterior guardan qué muestra cada foto (o el texto por defecto). Lo que sigue describe la pantalla anterior (0.6.2 a 0.6.5) y queda como historia.

## Panel rápido (propuesta A, 12/11/2026)

El paso 2 pasó al diseño A: tres controles fijos (Tablero, Exterior, Daños) con cámara y alternativa «Galería», miniaturas de 52 × 52 px por categoría con espacio reservado, y dos comprobaciones sin respuesta preseleccionada.

- Tablero: «Sin alertas observadas», «Con testigos encendidos» (qué testigos y el estado del motor, encendido o solo en contacto, son opcionales desde 0.6.4) o «No enciende» (pide qué pasa al dar contacto; la foto del tablero sigue siendo obligatoria). Que el tablero no encienda no se registra como que el motor no arranca. Los registros anteriores con «No arranca» se siguen mostrando.
- «Continuar» con datos pendientes (0.6.4): cada control marca lo suyo («Falta», «Elegí una opción.», «Falta describir dónde está el daño.», «Marcá la verificación para continuar.»), la barra inferior dice el primero y cuántos más hay, «Ir» lleva hasta él y la pantalla va al primero. Antes de intentar, la barra resume lo pendiente sin rojo.
- Contadores por fila: Tablero «0 de 1», Exterior «N de 4 vistas», Daños «Si hay» u «Obligatoria». «+» aparece cuando la fila ya tiene fotos.
- Carrocería e interior: «Sin daños visibles observados» queda registrado sin escribirlo. «Con daños previos» muestra un registro por daño, con descripción y sus fotos. Tocar «Daños» marca «Con daños previos» y crea el daño. Si se cancela la cámara, se deshace esa declaración automática.
- Pasar a «Sin daños» con daños cargados no borra nada: avisa y no deja continuar hasta resolverlo.
- Exterior exige al menos una foto. Frente, atrás y laterales solo se sugieren; no se afirma qué ángulo muestra cada imagen.
- La observación general es opcional («Aclarar zona no revisada»).
- Reemplazar se hace desde el visor de la foto. La anterior se conserva hasta que el servidor confirma la nueva.
- Quitar ofrece «Deshacer» durante 6 segundos y no borra nada del servidor.
- Reintentar repite solo la foto fallida, con su misma clave de idempotencia.
- Una foto subiendo o con error no cuenta como guardada.

**Formato 2 del registro** (`version: 2`):
- `danos: [{n, descripcion, fotos:[ids]}]`;
- cada foto de daño lleva `dano` (posición) y su descripción se arma en el servidor;
- `motor` solo con testigos, y puede quedar vacío (`null`); `testigos` es opcional con testigos y obligatorio con «No enciende»;
- `observaciones` puede quedar vacía.

El servidor rechaza:
- un daño sin foto;
- una foto de daño sin daño;
- daños con «Sin daños».

El formato 1 se sigue aceptando para pestañas que tengan la versión anterior en caché. Las órdenes viejas se muestran igual que antes.

**Causa del salto al principio:**
1. Cuando el teléfono descartaba la pestaña con la cámara abierta, la recepción se restauraba en el paso 2 pero la navegación hacía `scrollTo(0,0)` y enfocaba el título.
2. Cada carga redibujaba todo el bloque de fotos, de modo que el control enfocado desaparecía y la imagen grande empujaba el contenido hacia abajo.

**Corrección:**
- Al abrir la cámara, el borrador guarda el control de origen y la posición. Tras una recarga, la vista vuelve a ese control y avisa que, si la foto no aparece, hay que tomarla de nuevo. Sin recarga, no se mueve nada.
- Cada foto tiene una clave estable y solo se actualiza su miniatura, su fila y su control.
- El foco vuelve al botón de origen al elegir, cancelar o cerrar el visor.
- Al volver desde el paso 3 se retoma la posición anterior.
- Los errores al continuar se muestran junto al dato y llevan hasta él.

No se guardan imágenes en el navegador: si la pestaña se recarga antes de que una foto llegue al servidor, esa foto se pierde y se pide tomarla de nuevo.

## Persistencia y seguridad

- La carga va a archivos privados existentes, fuera de public. El borrador en sessionStorage guarda referencias y descripciones, nunca los binarios.
- Cada carga tiene su propia idempotencia y pertenece al usuario/taller y clave del borrador. Reintentar la misma carga no crea otro adjunto. Al recargar se comprueban las referencias contra el servidor.
- Confirmar una recepción nueva exige el registro también en la API, incluso sin `recepcion` de la interfaz guiada. Clientes antiguos deben actualizarse; no existe un bypass por omitir el objeto moderno.
- La transacción vincula las fotos, crea la orden y conserva el registro en `visitas.recepcion_json.estadoIngreso`. Un error no deja vehículo/contacto/orden parciales ni consume las fotos preparadas.
- Se comprueban propietario, taller, borrador, categoría real del adjunto, existencia del archivo, huella y referencias distintas. No reutiliza fotos de otra orden ni acepta el mismo archivo como tablero y exterior.
- Fecha de carga, autor y SHA-256 proceden del servidor. No se presenta esa fecha como certificación de cuándo se tomó la imagen ni se promete autenticación pericial del contenido.
- Consulta en Resumen, Historial, Archivos y Control y entrega. Acceso privado con sesión del taller. El estado original no se pisa con cambios de cabecera ni se archivan esas fotos desde la API; correcciones posteriores se añaden como notas del historial.
- Las órdenes anteriores conservan sus datos: muestran que no tienen registro fotográfico de ingreso. No se fabrican fotos retroactivas.
- Cambiar la identidad del auto en el borrador exige fotos nuevas, incluidas las cargas aún en curso. Cambiar fotos o descripciones vuelve a pedir la confirmación.
- Fotos descartadas de un borrador no se adjuntan a la orden y permanecen como cargas privadas preparadas; no hay una purga automática en este cambio. Límite de 36 cargas por clave de borrador y 12 seleccionadas por orden. Contemplar su almacenamiento en la administración de respaldos.

Migración aditiva: `006_fotos_ingreso.sql`, columnas de preparación sobre adjuntos e índice por taller/usuario/clave. Sin dependencias nuevas. Los respaldos existentes incluyen las fotos registradas; la prueba restaura una base nueva y verifica que fotos y registro coinciden.

## QA y demo

`evidence/fotos-ingreso-2026-11-11/pruebas.log` y `resultado-pruebas.json` son la evidencia automatizada final. Pruebas específicas cubren permisos, cruce de talleres/usuarios/borradores, datos faltantes, daño sin detalle, testigos sin aclaración, duplicados, archivos alterados, confirmación idempotente, conservación del original y respaldo/restauración. Pruebas de UI controladas cubren hidratación, falta de conexión y respuesta tardía después de cambiar de auto.

Prueba manual en la demo aislada: patente ficticia FOTO061QA, orden número 9, id 10, tres capturas ficticias (no fotos reales), bloqueo sin fotos, bloqueo de daño sin detalle, recuperación tras recarga, confirmación única y consulta en historial. Capturas y matriz de tamaños en la misma carpeta de evidencia. No se escribieron datos en producción.

Demo: `http://127.0.0.1:3137/?v=0.6.0#/recibir`. Lanzador local: ABRIR-DEMO-MOVIMIENTO.cmd; reutiliza los datos ficticios. Producción/GitHub mantienen el último estado confirmado 0.5.0, no comprobado de nuevo en esta tarea. La candidata incluye también el movimiento local previo.

Antes de publicar: respaldo real nuevo y restauración aislada, paquete verificado, conservación de variables de entorno y carpeta externa de datos, prueba tras despliegue. Mantener los cinco administradores y el cron temporal por minuto por decisión explícita del usuario. No copiar seed, fixtures, evidencia ni bases de la demo al alojamiento.
