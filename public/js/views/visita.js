// Orden (0.8, «Rediseño de la orden»): encabezado compacto con la patente como protagonista, seguimiento de cinco
// etapas (hecha, actual, bloqueada, con borrador) separado de la etapa elegida, contenido de la etapa, contexto
// (próxima acción, pendientes, dinero, documentos, actividad) y una barra con la acción principal. La barra no llama
// a la API: acciona el mismo control de la sección, con sus permisos, confirmaciones e idempotencia.
// Las secciones son las de visita-partes.js; las rutas de siempre (#/visitas/:id/:seccion) siguen abriendo.
import { get, post, put, claveDeEnvio } from '../api.js?v=0.8.1';
import { esc, chipSituacion, cuando, fecha, fechaHora, km, pesos, campo, alEnviar, toast, confirmar, hayCambiosSinGuardar } from '../ui.js?v=0.8.1';
import { seccionRevision, seccionPresupuesto, seccionTrabajo, seccionEntrega, seccionArchivos } from './visita-partes.js?v=0.8.1';
import { resumenOrden } from '../orden-presentacion.js?v=0.8.1';
import { vistaEstadoIngreso } from '../estado-ingreso.js?v=0.8.1';
import { ic, placa, logoMarca, ibtn, ETAPAS_ORDEN } from '../diseno.js?v=0.8.1';
import { guardarBorradores, listarBorradores, restaurarBorradores, limpiarAlGuardar } from '../borradores-orden.js?v=0.8.1';

// Rutas por etapa. Trabajo incluye Repuestos y Entrega incluye Cobros: comparten pantalla.
const DESTINOS_ETAPA = ['resumen', 'revision', 'presupuesto', 'trabajo', 'control'];
const ICONOS_ETAPA = ['directions_car', 'search', 'receipt_long', 'build', 'key'];
const ETAPA_DE_RUTA = { resumen: 0, revision: 1, presupuesto: 2, trabajo: 3, repuestos: 3, control: 4, cobros: 4 };
const RUTAS = ['resumen', 'revision', 'presupuesto', 'trabajo', 'repuestos', 'control', 'cobros', 'archivos', 'historial'];
// Etapa real según la situación que calcula el servidor. Control, comprobado y listo son parte del cierre.
const ETAPA = { revision: 1, presupuesto: 2, autorizacion: 2, repuesto: 3, trabajo: 3, control: 4, controlada: 4, lista: 4 };
const resp = (l) => l.respuesta?.respuesta || (l.autorizada_ingreso ? 'autoriza' : null);
const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const seccionNatural = (v, app) => ({ revision: 'revision', presupuesto: 'presupuesto', autorizacion: 'presupuesto', repuesto: 'trabajo', trabajo: 'trabajo', control: 'control', controlada: 'control', lista: 'control' })[v.situacion.clave] || 'resumen';

// Quién puede hacer lo que sigue, cuando el usuario actual no puede.
function quienPuede(v, app) {
  const k = v.situacion.clave;
  const permiso = { revision: 'revision.registrar', presupuesto: 'presupuesto.preparar', autorizacion: 'presupuesto.respuesta', repuesto: 'repuestos.gestionar', trabajo: 'trabajo.ejecutar', control: 'control.registrar', controlada: 'visita.lista', lista: 'visita.entregar' }[k];
  const yo = app.sesion.usuario;
  const ajena = yo.rol === 'mecanico' && v.responsable_id && v.responsable_id !== yo.id && ['revision', 'trabajo', 'control'].includes(k);
  if (permiso && app.puede(permiso) && !ajena) return '';
  return ({ revision: 'Depende del mecánico asignado o el dueño', trabajo: 'Depende del mecánico asignado o el dueño', control: 'Depende del mecánico asignado o el dueño', presupuesto: 'Lo prepara recepción o administración', autorizacion: 'Lo registra recepción o administración', repuesto: 'Lo gestiona recepción o administración' })[k] || 'Depende de otro integrante del taller';
}

// Estado de cada etapa: hecha, actual, bloqueada, salteada o abierta. «Elegida» es otra cosa: solo es la que se ve.
function estadoEtapas(v, e) {
  const lineas = (v.presupuesto?.lineas || []).filter((l) => l.estado === 'vigente');
  const autorizadas = lineas.filter((l) => resp(l) === 'autoriza');
  const sinResp = lineas.filter((l) => !resp(l)).length;
  const porHacer = autorizadas.filter((l) => !l.realizado_at).length + v.tareas.filter((t) => t.estado === 'pendiente').length;
  const hayTrabajo = autorizadas.length > 0 || v.tareas.length > 0;
  return ETAPAS_ORDEN.map((nombre, i) => {
    if (v.anulada_at) return { clase: 'x', txt: 'interrumpida' };
    if (v.entregada_at || i < e) {
      if (i === 1 && !v.revision && !(v.hallazgos || []).length) return { clase: 'salteada', txt: 'sin registrar' };
      return { clase: 'hecha', txt: 'completada' };
    }
    if (i === e) {
      const n = i === 2 ? sinResp : i === 3 ? porHacer : 0;
      return { clase: 'actual', txt: 'etapa actual', n: n || '', alerta: i === 4 };
    }
    if ((i === 3 && !hayTrabajo) || i === 4) return { clase: 'bloqueada', txt: i === 3 ? 'bloqueada: sin trabajos autorizados' : 'bloqueada: faltan trabajos' };
    return { clase: 'abierta', txt: 'pendiente' };
  });
}

// Silueta lateral genérica: es decoración, no representa el modelo real.
const SILUETA = `<svg class="ov-silueta" viewBox="0 0 400 130" aria-hidden="true" focusable="false"><ellipse cx="200" cy="118" rx="190" ry="7" class="ov-s-sombra"/><path class="ov-s-cuerpo" d="M22 92c-6-2-8-8-6-15l6-15c3-6 9-9 16-10l60-8 52-30c10-6 20-8 31-8h76c13 0 25 4 35 11l40 27 42 6c12 2 20 10 21 22v12c0 6-4 10-10 10H22z"/><path class="ov-s-vidrio" d="M118 50l40-25c8-5 16-7 25-7h24v32zM217 18h40c10 0 19 3 27 9l28 21v2H217z"/><circle cx="96" cy="100" r="24" class="ov-s-rueda"/><circle cx="96" cy="100" r="11" class="ov-s-llanta"/><circle cx="308" cy="100" r="24" class="ov-s-rueda"/><circle cx="308" cy="100" r="11" class="ov-s-llanta"/><path class="ov-s-luz" d="M30 66h30M352 70h24"/></svg>`;

// Ingreso: tarjeta grafito con el vehículo y lo registrado al recibirlo; el detalle es el de siempre.
function vistaIngreso(v, app) {
  const ve = v.vehiculo;
  const lectura = v.lecturas[0];
  const kmTxt = !lectura ? 'Sin lectura' : lectura.km == null ? 'No se pudo leer' : km(lectura.km);
  const sub = [ve.anio, ve.color, v.contacto_nombre].filter(Boolean).map(esc).join(' · ');
  const base = resumenOrden(v, app);
  return {
    html: `<section class="ov-ing" aria-label="Vehículo recibido">
      <div class="ov-ing-cab">${logoMarca(ve.marca)}<div><b>${esc([ve.marca, ve.modelo, ve.version_txt].filter(Boolean).join(' ') || 'Vehículo sin datos')}</b>${sub ? `<small>${sub}</small>` : ''}</div></div>
      ${SILUETA}
      <div class="ov-ing-pie">${placa(ve.patente, { grande: true })}
        <dl><div><dt>Kilometraje</dt><dd>${esc(kmTxt)}${lectura?.km == null && lectura?.explicacion ? `<small>${esc(lectura.explicacion)}</small>` : ''}</dd></div><div><dt>Ingreso</dt><dd>${esc(fechaHora(v.ingreso_at))}</dd></div></dl>
        <span class="ov-ing-ok">${ic('check')}Ingreso registrado</span></div>
    </section>${base.html}`,
    enlazar: base.enlazar
  };
}

function planificacion(v, app, usuarios) {
  if (!app.puede('visita.editar') || v.entregada_at || v.anulada_at) return '';
  return `<details class="desp" data-planificacion><summary>${ic('edit')}Cambiar responsable, retiro o prioridad</summary><div class="desp-c"><form class="form" id="f-cabecera" novalidate><div class="fila-campos">
      ${campo({ nombre: 'responsableId', etiqueta: 'Responsable', tipo: 'select', valor: v.responsable_id || '', opciones: [['', 'Sin asignar'], ...usuarios.filter((u) => u.activo).map((u) => [u.id, `${u.nombre} · ${u.rolTexto}`])] })}
      ${campo({ nombre: 'retiro', etiqueta: 'Retiro acordado', tipo: 'datetime-local', valor: v.retiro_acordado || '', ayuda: 'Vacío = a confirmar.' })}
      ${campo({ nombre: 'prioridad', etiqueta: 'Prioridad', tipo: 'select', valor: v.prioridad, opciones: [['normal', 'Normal'], ['alta', 'Alta']] })}</div>
      ${campo({ nombre: 'retiroNota', etiqueta: 'Nota sobre el retiro', valor: v.retiro_nota || '' })}
      <button class="btn btn-primario" type="submit">${ic('check')}Guardar cambios</button></form></div></details>`;
}

// Acción principal según la situación real: [selector del control de la sección, verbo]. El primero presente gana.
function accionesPrincipales(v, app) {
  const t = v.totales;
  const lineas = (v.presupuesto?.lineas || []).filter((l) => l.estado === 'vigente');
  const sinLiq = lineas.filter((l) => resp(l) === 'autoriza' && l.realizado_at && !l.cargo_id).reduce((s, l) => s + l.importe, 0);
  return ({
    revision: [['[data-editar-rev]', v.revision ? 'Nueva versión de la revisión' : 'Registrar revisión'], ['[data-nuevo-hallazgo]', 'Agregar hallazgo']],
    presupuesto: [['[data-agregar]', 'Preparar presupuesto']],
    autorizacion: [['[data-abrir-respuesta]', 'Registrar respuesta']],
    repuesto: [['[data-etapa][data-a="pedido"]', 'Registrar pedido'], ['[data-etapa][data-a="llego"]:not(.btn-texto)', 'Registrar llegada'], ['[data-etapa][data-a="colocado"]', 'Registrar colocación']],
    trabajo: [['[data-etapa][data-a="colocado"]', 'Registrar colocación'], ['[data-realizado]:not([disabled])', 'Marcar realizado'], ['[data-tarea][data-e="hecho"]', 'Ir a las tareas', 'ir'], ['#f-producto', 'Registrar producto usado', 'form']],
    control: [['#f-control', 'Registrar control', 'form']],
    controlada: [['[data-lista]', 'Marcar listo para retirar']],
    lista: [['[data-liquidar]:not([disabled])', app.puede('ver.dinero') && sinLiq ? `Liquidar ${pesos(sinLiq)}` : 'Liquidar'], ['#f-pago', t?.liquidado ? 'Registrar pago' : 'Registrar anticipo', 'form'], ['#f-entrega', 'Registrar entrega', 'form']]
  })[v.situacion.clave] || [];
}

function resumenBarra(v, app) {
  const lineas = (v.presupuesto?.lineas || []).filter((l) => l.estado === 'vigente');
  const aut = lineas.filter((l) => resp(l) === 'autoriza');
  const t = v.totales;
  const k = v.situacion.clave;
  if (k === 'autorizacion') { const n = lineas.filter((l) => !resp(l)).length; return [`${n} sin respuesta`, 'Respuesta por concepto']; }
  if (k === 'presupuesto') return ['Sin presupuesto', 'Guardar no autoriza'];
  if (k === 'revision') return [v.revision ? `Revisión · versión ${v.revision.version_num}` : 'Revisión sin registrar', pl((v.hallazgos || []).length, 'hallazgo', 'hallazgos')];
  if (k === 'repuesto' || k === 'trabajo') return [`Realizado ${aut.filter((l) => l.realizado_at).length} de ${aut.length}`, v.repuestos.some((r) => r.etapa !== 'colocado') ? pl(v.repuestos.filter((r) => r.etapa !== 'colocado').length, 'repuesto sin colocar', 'repuestos sin colocar') : 'Llegó no es colocado'];
  if (k === 'control') return ['Falta comprobar', 'Control del resultado'];
  if (k === 'controlada') return ['Resultado comprobado', 'Listo no es entregado'];
  if (k === 'lista') return [!app.puede('ver.dinero') || !t ? 'Listo para retirar' : !t.liquidado ? 'Saldo sin fijar' : t.saldo > 0 ? `Saldo ${pesos(t.saldo)}` : 'Sin saldo', 'Listo no es entregado'];
  return [v.situacion.texto, ''];
}

export default async function visita({ params, app }) {
  const pedidos = [get(`/api/visitas/${params.id}`), get('/api/catalogos'), app.puede('stock.ver') ? get('/api/articulos') : Promise.resolve({ articulos: [] }), app.puede('stock.ver') ? get('/api/proveedores') : Promise.resolve({ proveedores: [] }), app.puede('avisos.preparar') ? get(`/api/avisos?visitaId=${params.id}`) : Promise.resolve({ avisos: [] }), get('/api/usuarios')];
  const [{ visita: v }, cat, { articulos }, { proveedores }, { avisos }, { usuarios }] = await Promise.all(pedidos);
  cat.proveedores = proveedores;
  const dinero = app.puede('ver.dinero');
  if (dinero && app.puede('calculadora.usar')) { const calculo = await get('/api/calculadora?horas=1'); cat.valorHora = calculo.valorHora; }
  cat.articulos = articulos;
  const cerrada = !!(v.entregada_at || v.anulada_at);
  const natural = cerrada ? (v.entregada_at ? 'control' : 'resumen') : seccionNatural(v, app);
  const ruta = RUTAS.includes(params.seccion) && (params.seccion !== 'cobros' || dinero) ? params.seccion : natural;
  const elegida = ETAPA_DE_RUTA[ruta] ?? -1;
  const e = v.anulada_at ? -1 : v.entregada_at ? 5 : ETAPA[v.situacion.clave] ?? 1;
  const estados = estadoEtapas(v, e);
  const borradores = listarBorradores(app, v.id);
  const conBorrador = new Set(borradores.map((b) => b.etapa));
  const quien = cerrada ? '' : quienPuede(v, app);

  const actividadLista = (lista) => `<ol class="tiempo">${lista.map((a) => `<li><time>${esc(cuando(a.fecha))}</time><span class="li-t"><b>${esc(a.accion)}</b><small>${esc(a.por || '')}${a.detalle ? ' · ' + esc(a.detalle) : ''}</small></span></li>`).join('')}</ol>`;
  let parte;
  if (ruta === 'resumen') parte = vistaIngreso(v, app);
  else if (ruta === 'revision') parte = seccionRevision(v, app);
  else if (ruta === 'presupuesto') parte = seccionPresupuesto(v, app, cat);
  else if (ruta === 'trabajo' || ruta === 'repuestos') parte = seccionTrabajo(v, app, cat, articulos.filter((a) => a.activo), { soloRepuestos: ruta === 'repuestos' });
  else if (ruta === 'control' || ruta === 'cobros') parte = seccionEntrega(v, app);
  else if (ruta === 'archivos') { parte = seccionArchivos(v, app, avisos); parte.html = vistaEstadoIngreso(v) + parte.html + `<section class="bloque"><h2>Actividad de la orden</h2>${actividadLista(v.actividad)}</section>`; }
  else parte = { html: `<section class="bloque"><h2>Historial de la orden</h2>${actividadLista(v.actividad)}</section><section class="bloque"><h2>Notas del equipo</h2>${app.puede('adjuntos.subir') && !cerrada && (app.sesion.usuario.rol !== 'mecanico' || !v.responsable_id || v.responsable_id === app.sesion.usuario.id) ? `<form class="form" id="f-nota" novalidate>${campo({ nombre: 'texto', etiqueta: 'Nota interna', tipo: 'textarea', requerido: true, attrs: 'maxlength="1000"', ayuda: 'Solo para el equipo del taller. No agrega trabajos, cargos ni autorizaciones.' })}<button class="btn btn-primario" type="submit">Guardar nota</button></form>` : '<p class="muted">Solo consulta.</p>'}</section>${vistaEstadoIngreso(v)}`, enlazar(raiz) { const f = raiz.querySelector('#f-nota'); if (f) alEnviar(f, async (d) => { await post(`/api/visitas/${v.id}/notas`, d, { idempotencia: claveDeEnvio(f) }); delete f.dataset.sucio; toast('Nota guardada en el historial.'); app.recargar(); }); } };

  const auto = [v.vehiculo.marca, v.vehiculo.modelo, v.vehiculo.version_txt].filter(Boolean).join(' ') || 'Vehículo sin datos';
  const bloqueos = cerrada ? [] : v.operacion?.bloqueos || [];
  const etapaTxt = v.anulada_at ? 'Orden anulada: el recorrido se interrumpió' : v.entregada_at ? 'Entregado: recorrido completo' : `Etapa actual: ${ETAPAS_ORDEN[e]}, ${e + 1} de 5`;
  const proxTxt = v.anulada_at ? `Anulada: ${v.anulada_motivo || ''}. Se conserva todo; solo consulta.` : v.entregada_at ? `Entregado ${cuando(v.entregada_at)}. Queda en el historial.` : v.situacion.paso;
  const irNatural = !cerrada && ETAPA_DE_RUTA[natural] !== elegida ? `<a class="btn btn-primario btn-full" href="#/visitas/${v.id}/${natural}">Ver ${esc(ETAPAS_ORDEN[ETAPA_DE_RUTA[natural]].toLowerCase())}</a>` : '';
  const t = v.totales;
  const saldoTxt = !t ? '' : !t.liquidado ? 'Sin fijar' : t.aFavor ? 'A favor ' + pesos(t.aFavor) : pesos(t.saldo);
  const TIPOS_DOC = { presupuesto: 'Presupuesto', informe: 'Informe de trabajo', entrega: 'Resumen de entrega', recibo: 'Recibo', venta: 'Comprobante de venta' };

  const contexto = `<aside class="ov-ctx" aria-label="Contexto de la orden">
    <section class="ov-ctx-b ov-ctx-prox"><h2>Próxima acción</h2><p class="ov-ctx-acc">${esc(proxTxt)}</p>${quien ? `<p class="ov-quien">${ic('lock')}${esc(quien)}</p>` : ''}${irNatural}</section>
    <section class="ov-ctx-b"><h2>Pendientes</h2>${bloqueos.length ? `<ul class="ov-pend">${bloqueos.map((b) => `<li><a href="#/visitas/${v.id}/${b.seccion}">${ic(b.tipo === 'autorizacion' ? 'warning' : b.tipo === 'repuesto' ? 'settings' : 'checklist')}<span>${esc(b.texto)}</span></a></li>`).join('')}</ul>` : '<p class="ov-nada">Nada pendiente.</p>'}</section>
    ${dinero && t ? `<section class="ov-ctx-b"><h2>Dinero</h2><dl class="ov-din"><div><dt>Autorizado</dt><dd>${pesos(t.autorizado)}</dd></div><div><dt>Realizado</dt><dd>${pesos(t.realizado)}</dd></div><div><dt>Liquidado</dt><dd>${t.liquidado ? pesos(t.liquidado) : 'Sin liquidar'}</dd></div><div><dt>Cobrado</dt><dd>${pesos(t.cobrado)}</dd></div><div class="ov-din-s"><dt>Saldo</dt><dd>${esc(saldoTxt)}</dd></div></dl></section>` : ''}
    <section class="ov-ctx-b"><h2>Documentos</h2>${v.documentos.length ? `<ul class="ov-docs">${v.documentos.map((d) => `<li><a href="#/documentos/${d.id}">${ic('description')}<span>${esc(TIPOS_DOC[d.tipo] || 'Documento')} N.º ${esc(d.numero)} · ${esc(fecha(d.creado_at))}${d.anulado_at ? ' · anulado' : ''}</span></a></li>`).join('')}</ul>` : `<p class="ov-nada">${ic('description')}Sin copias emitidas</p>`}</section>
    <section class="ov-ctx-b"><h2>Actividad</h2><ol class="ov-act">${v.actividad.slice(-4).reverse().map((a) => `<li><b>${esc(a.accion)}</b><small>${esc(cuando(a.fecha))}${a.por ? ' · ' + esc(a.por) : ''}</small></li>`).join('') || '<li class="ov-nada">Sin actividad.</li>'}</ol><a class="ov-enl" href="#/visitas/${v.id}/historial">Historial completo${ic('chevron_right')}</a></section>
    <section class="ov-ctx-b ov-mas"><h2>Más de esta orden</h2>
      <ul class="lista-d">
        <li><a class="li-b" href="#/visitas/${v.id}/archivos"><span class="li-ic">${ic('photo_library')}</span><span class="li-t"><b>Archivos y documentos</b><small>${pl(v.adjuntos.length, 'archivo', 'archivos')} · ${pl(v.documentos.length, 'documento', 'documentos')}</small></span>${ic('chevron_right')}</a></li>
        ${app.puede('avisos.preparar') ? `<li><a class="li-b" href="#/visitas/${v.id}/archivos#t-msj"><span class="li-ic">${ic('sms')}</span><span class="li-t"><b>Preparar mensaje</b><small>Se copia o se abre en WhatsApp; no se envía solo</small></span>${ic('chevron_right')}</a></li>` : ''}
        <li><a class="li-b" href="#/autos/${v.vehiculo.id}"><span class="li-ic">${ic('directions_car')}</span><span class="li-t"><b>Ficha del vehículo</b><small>Visitas anteriores y lecturas</small></span>${ic('chevron_right')}</a></li>
      </ul>
      ${planificacion(v, app, usuarios)}
      <details class="desp"><summary>${ic('move_to_inbox')}Datos de ingreso</summary><div class="desp-c"><p><b>Motivo:</b> ${esc(v.motivo)}</p><p class="nota">Ingreso ${esc(fecha(v.ingreso_at))} · ${v.lecturas[0] ? (v.lecturas[0].km == null ? 'Kilometraje: no se pudo leer' : esc(km(v.lecturas[0].km))) : 'Sin lectura'}</p>${v.autorizacion_ingreso ? `<p>${esc(v.autorizacion_ingreso)}</p>` : ''}${v.relacionada ? `<a href="#/visitas/${v.relacionada.id}">Vuelve por la orden N.º ${esc(v.relacionada.numero)}. La garantía la decide el taller.</a>` : ''}${v.relacionadas.map((x) => `<a href="#/visitas/${x.id}">Orden posterior vinculada N.º ${esc(x.numero)}</a>`).join('')}${v.turno ? `<p>Turno ${esc(v.turno.codigo)}</p>` : ''}</div></details>
      ${!cerrada && app.puede('adjuntos.subir') ? `<button type="button" class="btn btn-texto" data-registrar>${ic('add')}Registrar otra cosa…</button>` : ''}
      ${app.puede('visita.anular') && !cerrada ? `<button type="button" class="btn btn-peligro btn-chico" data-anular>${ic('block')}Anular orden</button>` : ''}
    </section>
  </aside>`;

  const [barraT, barraS] = resumenBarra(v, app);
  return {
    titulo: `${v.vehiculo.patente || 'Sin patente'} · Orden ${v.numero}`,
    html: `<div class="ov" data-ruta="${ruta}">
      <header class="ov-cab">
        ${ibtn('arrow_back', 'Volver a Taller', { href: '#/trabajos', attrs: 'data-volver', cls: 'ov-volver' })}
        ${logoMarca(v.vehiculo.marca)}
        <div class="ov-id">
          <div class="ov-id-1">${placa(v.vehiculo.patente)}<h1 tabindex="-1"><span class="sr">Orden N.º ${esc(v.numero)} · ${esc(v.vehiculo.patente || 'Sin patente')} · </span>${esc(auto)}</h1></div>
          <p class="ov-id-2">${v.anulada_at ? `<span class="chip err">${ic('block')}Anulada</span>` : chipSituacion(v.situacion)}${v.prioridad === 'alta' && !cerrada ? `<span class="chip err">${ic('priority_high')}Urgente</span>` : ''}<span class="ov-sep" aria-hidden="true">·</span><span>N.º ${esc(v.numero)}</span><span class="ov-sep" aria-hidden="true">·</span><span class="ov-resp">${ic('person')}${v.responsable ? esc(v.responsable) : '<span class="sindato">Sin responsable</span>'}</span>${v.retiro_acordado && !cerrada ? `<span class="ov-sep" aria-hidden="true">·</span><span class="ov-retiro">${ic('schedule')}Retiro ${esc(cuando(v.retiro_acordado))}</span>` : ''}</p>
        </div>
        ${ibtn('info', 'Ayuda de la orden', { attrs: 'data-ayuda="guia"', cls: 'ov-ayuda' })}
      </header>
      <nav class="ov-etapas" aria-label="Etapas de la orden. ${esc(etapaTxt)}"><ol>${ETAPAS_ORDEN.map((nombre, i) => { const s = estados[i]; const borr = conBorrador.has(i);
        return `<li><a class="ov-et ${s.clase}${borr ? ' borrador' : ''}" href="#/visitas/${v.id}/${DESTINOS_ETAPA[i]}" ${i === elegida ? 'aria-current="page"' : ''} aria-label="${esc(nombre)}: ${esc(s.txt)}${borr ? ', con borrador sin guardar' : ''}${i === elegida ? ', abierta' : ''}">
          <span class="ov-et-ic">${ic(ICONOS_ETAPA[i])}${s.clase === 'hecha' ? `<i class="ov-b ok">${ic('check')}</i>` : s.clase === 'bloqueada' ? `<i class="ov-b lock">${ic('lock')}</i>` : s.clase === 'salteada' ? '<i class="ov-b no">–</i>' : s.clase === 'actual' ? (s.alerta ? `<i class="ov-b warn">${ic('warning')}</i>` : s.n ? `<i class="ov-b n">${s.n}</i>` : '<i class="ov-b punto"></i>') : ''}${borr ? `<i class="ov-b borr">${ic('edit')}</i>` : ''}</span>
          <span class="ov-et-t">${esc(nombre)}</span></a></li>`; }).join('')}</ol></nav>
      <p class="ov-prox"><i aria-hidden="true"></i><span>${esc(proxTxt)}${quien ? ` <small>${esc(quien)}.</small>` : ''}${!cerrada && ETAPA_DE_RUTA[natural] !== elegida ? ` <a href="#/visitas/${v.id}/${natural}">Ir a ${esc(ETAPAS_ORDEN[ETAPA_DE_RUTA[natural]].toLowerCase())}</a>` : ''}</span></p>
      <div class="ov-cuerpo">
        <div class="ov-main">
          ${elegida === -1 ? `<p class="ov-ruta"><a href="#/visitas/${v.id}/${natural}">${ic('arrow_back')}Volver a la etapa ${esc(ETAPAS_ORDEN[ETAPA_DE_RUTA[natural]] || '').toLowerCase()}</a></p>` : ''}
          <div class="seccion-orden" data-seccion-cuerpo>${parte ? parte.html : ''}</div>
          <div class="ov-barra" data-barra hidden><span class="ov-barra-t"><b>${esc(barraT)}</b>${barraS ? `<small>${esc(barraS)}</small>` : ''}</span><button type="button" class="btn btn-primario" data-barra-accion></button></div>
        </div>
        ${contexto}
      </div>
    </div>`,
    despues(raiz) {
      const cuerpo = raiz.querySelector('[data-seccion-cuerpo]');
      parte?.enlazar?.(cuerpo);
      const ov = raiz.querySelector('.ov');
      // Borradores: se guardan al cambiar de etapa dentro de esta orden y al volver a dibujar tras otro guardado.
      const guardar = () => guardarBorradores(app, v.id, ov, elegida);
      app.conservarAlNavegar = (destino) => {
        if (!new RegExp(`^#/visitas/${v.id}(/|$)`).test(destino)) return false;
        guardar();
        const quedan = [...ov.querySelectorAll('form[data-sucio]')].filter((f) => !f.id || ['f-pago', 'f-devolucion'].includes(f.id) || f.dataset.enviando);
        if (quedan.length) return false;
        ov.querySelectorAll('form[data-sucio]').forEach((f) => delete f.dataset.sucio);
        return true;
      };
      app.alRedibujar = () => { if (ov.isConnected) guardar(); };
      const restaurados = restaurarBorradores(app, v.id, ov);
      limpiarAlGuardar(app, v.id, ov);

      // Barra de la acción principal: solo si el control real está en pantalla (permiso y etapa correctos).
      const barra = raiz.querySelector('[data-barra]');
      const boton = barra.querySelector('[data-barra-accion]');
      // En Entrega la acción vive en la tarjeta de saldo: la barra no la repite.
      const enTarjeta = !!cuerpo.querySelector('[data-card-accion]:not([hidden])');
      if (!cerrada && !enTarjeta) for (const [sel, verbo, modo] of accionesPrincipales(v, app)) {
        const objetivo = cuerpo.querySelector(sel);
        if (!objetivo) continue;
        boton.textContent = verbo;
        boton.onclick = () => {
          if (modo === 'form' || modo === 'ir') {
            const destino = modo === 'form' ? objetivo : objetivo.closest('.panel, section') || objetivo;
            destino.closest('details')?.setAttribute('open', '');
            destino.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
            (modo === 'form' ? objetivo.querySelector('input:not([type=hidden]):not([disabled]), select, textarea') : objetivo)?.focus({ preventScroll: true });
          } else objetivo.click();
        };
        barra.hidden = false;
        ov.dataset.barra = sel === '[data-abrir-respuesta]' ? 'respuesta' : 'si';
        // La respuesta del cliente con borrador se retoma: el texto sigue al de la sección.
        const txt = cuerpo.querySelector('[data-abrir-txt]');
        if (sel === '[data-abrir-respuesta]' && txt) { const copiar = () => { boton.textContent = txt.textContent; }; copiar(); new MutationObserver(copiar).observe(txt, { childList: true, characterData: true, subtree: true }); }
        break;
      }

      raiz.querySelector('[data-registrar]')?.addEventListener('click', () => {
        if (hayCambiosSinGuardar()) { toast('Terminá o cancelá el formulario abierto antes de registrar otra cosa.', { error: true }); return; }
        const origen = raiz.querySelector('[data-registrar]');
        const d = document.createElement('dialog'); d.className = 'dialogo'; d.setAttribute('aria-labelledby', 'registrar-titulo');
        const opciones = [...(app.puede('revision.registrar') ? [['revision', 'Hallazgo de revisión']] : []), ...(app.puede('repuestos.gestionar') ? [['trabajo', 'Repuesto que falta']] : []), ...(app.puede('adjuntos.subir') ? [['historial', 'Nota interna'], ['archivos', 'Foto o archivo']] : [])];
        d.innerHTML = `<div class="dialogo__cuerpo bloque"><h2 id="registrar-titulo">¿Qué querés registrar?</h2>${opciones.map(([sec, tx]) => `<a class="btn" href="#/visitas/${v.id}/${sec}">${tx}${ic('chevron_right')}</a>`).join('')}<button class="btn btn-texto" type="button">Volver</button></div>`;
        document.body.append(d); d.querySelectorAll('a').forEach((a) => { a.onclick = () => d.close(); }); d.querySelector('button').onclick = () => d.close();
        d.addEventListener('close', () => { d.remove(); if (origen.isConnected) origen.focus(); }, { once: true }); d.showModal();
      });
      const fc = raiz.querySelector('#f-cabecera');
      if (fc) alEnviar(fc, async (d) => { await put(`/api/visitas/${v.id}`, { ...d, responsableId: d.responsableId || null, retiro: d.retiro || null, version: v.version }); toast('Datos de la orden guardados.'); app.recargar(); });
      raiz.querySelector('[data-anular]')?.addEventListener('click', async () => {
        const r = await confirmar({ titulo: 'Anular la orden', texto: 'La orden queda registrada como anulada y solo se puede consultar. No se borra nada.', efecto: 'No se puede anular si tiene cobros o piezas colocadas.', aceptar: 'Anular la orden', peligro: true, pedir: { etiqueta: 'Motivo de la anulación' } });
        if (!r.ok) return;
        try { await post(`/api/visitas/${v.id}/anular`, { motivo: r.valor }); toast('Orden anulada.'); app.recargar(); } catch (err) { toast(err.message, { error: true }); }
      });
      if (location.hash.includes('#t-msj')) raiz.querySelector('#t-msj')?.scrollIntoView();
      if (ruta === 'cobros') return { restaurar: () => { const m = raiz.querySelector('#t-cob'); if (!m) return false; m.scrollIntoView(); m.closest('section')?.setAttribute('tabindex', '-1'); m.closest('section')?.focus({ preventScroll: true }); return true; } };
      if (restaurados.length) return { restaurar: () => { const f = ov.querySelector(`#${CSS.escape(restaurados[0])}`); f?.scrollIntoView({ block: 'start' }); f?.querySelector('[data-aviso-borrador]')?.setAttribute('tabindex', '-1'); f?.querySelector('[data-aviso-borrador]')?.focus({ preventScroll: true }); return true; } };
      return null;
    }
  };
}
