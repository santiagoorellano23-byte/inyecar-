# Orden 0.8 · Rediseño de la orden (referencia «INYECAR · Rediseño de la orden.html»)

Base: `tarea/inyecar-v3` @ bac4bbf (0.7.2, publicada). Rama: `tarea/orden-rediseno`.
La referencia es un prototipo React con datos ficticios: gobierna composición y jerarquía. Permisos, importes,
validaciones y transiciones siguen siendo los del servidor.

## Matriz: referencia → existente → diferencia → dónde

| Elemento de la referencia | Existente (0.7.2) | Diferencia pendiente | Archivo / API |
|---|---|---|---|
| Encabezado compacto: logo, patente protagonista, modelo, estado · N.º · responsable, ayuda | Título «Orden N.º» + tarjeta con logo, patente, modelo, cliente y chips | Unificar en una fila compacta; la patente pasa a ser el título visual | `views/visita.js`, `css/propuesta-a.css` (bloque «Orden 0.8») |
| Seguimiento de cinco etapas con hecha ✓ / actual con contador / bloqueada 🔒 / borrador | Cinco pasos con clases h/a | Estados diferenciados: seleccionada ≠ actual ≠ hecha ≠ bloqueada ≠ con borrador | `views/visita.js` (`estadoEtapas`) |
| Línea «próxima acción» (móvil) y columna de contexto (escritorio): próxima acción, pendientes, dinero, documentos, actividad | «Ahora» + tira de dinero + «Toda la orden» + columna extra | Reordenar en contexto lateral; en móvil va debajo del contenido | `views/visita.js` |
| Barra fija con resumen y acción principal con verbo concreto | Botón dentro de cada sección | Barra que acciona el mismo control de la sección (sin duplicar lógica); se oculta con teclado y formularios con su propia barra | `views/visita.js`, CSS |
| Ingreso: tarjeta grafito con vehículo, patente, km, «Ingreso confirmado», fotos, motivo, autorización, estado | `resumenOrden` + `vistaEstadoIngreso` | Tarjeta grafito nueva; el resto se reutiliza | `views/visita.js` (`vistaIngreso`), `estado-ingreso.js` sin cambios |
| Revisión: dos accesos (Agregar hallazgo / Registrar revisión), aviso de permiso, vacío | Tres tarjetas de estado + hallazgos + revisión técnica | Accesos de acción al tope; hallazgos y revisión técnica se conservan | `views/visita-partes.js` (`seccionRevision`) |
| Presupuesto: tarjeta grafito con total, barra, leyenda, Catálogo / Versiones / Documento; Mano de obra / Repuesto / Otros; conceptos con meta y respuesta | Tarjeta grafito + 4 mosaicos + líneas desplegables | Leyenda en la tarjeta, accesos dentro, filas con tipo, cantidad × precio, estado y quién respondió | `seccionPresupuesto` |
| Trabajo: Realizado x/y, Repuestos sin colocar, Responsable; tarjetas por concepto con recorrido Falta pedir → Pedido → Llegó → Colocado y acción directa | Resumen en texto + paneles | Mosaicos, recorrido visual del repuesto, botón con el verbo de la etapa | `seccionTrabajo` |
| Entrega: tarjeta grafito de saldo con Autorizado/Realizado/Liquidado/Cobrado y acción; «Cierre de la orden» (Control, Listo, Liquidación, Entrega); Movimientos | Control y Cobros en secciones separadas | Etapa Entrega une ambas sin duplicar resúmenes | `seccionEntrega` (compone `seccionControl` + `seccionCobros`) |
| Borradores por orden y formulario | Solo aviso al salir; revisión en memoria | Al cambiar de etapa dentro de la misma orden, el formulario sin guardar se conserva por taller/usuario/orden/formulario en la pestaña | `borradores-orden.js`, `app.js` (gancho de navegación) |
| Panel «Demo», datos ficticios, N.º 1048/1049, temporizadores y guardados simulados | — | No se trasladan | — |

## Decisiones

- Etapas: Ingreso=`resumen`, Revisión=`revision`, Presupuesto=`presupuesto`, Trabajo=`trabajo` (y `repuestos`), Entrega=`control` (y `cobros`). Las rutas viejas siguen abriendo.
- Situaciones `control`, `controlada` y `lista` pasan a la etapa Entrega (antes Trabajo): el control del resultado es parte del cierre, como en la referencia.
- Bloqueada es informativa: se puede abrir para consultar; navegar no completa nada.
- La barra fija nunca llama a la API por sí sola: activa el control real de la sección (mismo manejador, mismas confirmaciones e idempotencia).

## Avance

Estado al cerrar la rama (12/12/2026), versión 0.8.0:

- **Estructura** (`views/visita.js`): encabezado compacto (logo, patente, situación, N.º, responsable, retiro), seguimiento de cinco etapas con estados distintos (hecha, actual con contador o aviso, bloqueada, salteada, con borrador; la seleccionada lleva la línea roja), línea de próxima acción, cuerpo y contexto lateral fijo desde 1024 px (próxima acción y quién, pendientes, dinero, documentos, actividad, más de esta orden).
- **Barra contextual**: un verbo concreto por situación (Registrar respuesta, Registrar pedido/llegada/colocación, Marcar realizado, Registrar control…). Acciona el control real de la sección; nunca llama sola a la API. Se oculta con el teclado abierto, con el editor del presupuesto o la revisión abiertos, y en Entrega (la acción vive en la tarjeta de saldo).
- **Ingreso**: tarjeta grafito con vehículo, patente grande, kilometraje real («No se pudo leer» con su explicación) y fecha; debajo, el resumen de siempre. La recepción de 7 pasos no se tocó.
- **Revisión**: accesos «Agregar hallazgo» y «Registrar revisión / Nueva versión» que accionan los controles existentes; aviso de permiso cuando no corresponde.
- **Presupuesto**: tarjeta grafito con total, barra, leyenda de los cuatro estados con importe, vigencia y accesos Catálogo / Versiones / Documento; conceptos con ícono de tipo, «Tipo · cantidad × precio», respuesta y quién respondió. «Sin cargo» sigue siendo un cero explícito.
- **Trabajo**: mosaicos (realizados, repuestos colocados, tareas, responsable), tarjetas por concepto, recorrido Falta pedir → Pedido → Llegó → Colocado con verbos concretos, motivo de bloqueo real (pendientes antes que «sin autorización»).
- **Entrega** (`seccionEntrega`): saldo («Sin fijar» hasta liquidar), cuatro dimensiones, «Cierre de la orden» con Control del resultado, Listo para retirar, Liquidación, Cobro y Entrega separados; debajo los formularios reales de control y cobros sin resúmenes duplicados.
- **Borradores** (`borradores-orden.js`): sessionStorage por taller/usuario/orden/formulario, 24 h; se guardan al cambiar de etapa en la misma orden y antes de redibujar tras otro guardado; nunca cobros ni devoluciones ni formularios en envío; conservan la clave de idempotencia.
- **Pruebas**: 121/121 (`npm test`), incluye `test/orden-08.test.js` (saldo 140.500 − 50.000 = 90.500 en Entrega, sin importes para el mecánico, aislamiento de borradores). El reintento del pago de 20.000 con respuesta perdida (un solo movimiento, saldo 70.500, otra orden sin cambios) ya lo cubre `test/correcciones.test.js`.
- **Revisión visual**: 360/390/430/768/1024/1440, claro y oscuro, cinco etapas: sin desborde horizontal ni controles menores a 44 px. La emulación no prueba cámara ni teclado físico.

Pendiente: publicación (solo con orden explícita), prueba en teléfono real con cámara, y revisión con el equipo del taller.
