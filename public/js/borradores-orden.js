// Borradores de formularios de una orden, separados por taller, usuario, orden y formulario.
// Misma política que el borrador de recepción: viven en esta pestaña (sessionStorage) durante 24 horas y no se
// sincronizan con otros equipos. Se guardan al cambiar de etapa dentro de la misma orden y se ofrecen al volver.
// Nunca se guardan formularios de dinero (cobros, devoluciones): un cobro incierto tiene su propio resguardo.
const PREFIJO = 'inyecar-orden-borrador';
const VIGENCIA = 86400000;
const EXCLUIDOS = new Set(['f-pago', 'f-devolucion']);

const prefijo = (app, visita) => `${PREFIJO}:${app.sesion.taller.id}:${app.sesion.usuario.id}:${visita}:`;

function almacen() { try { return window.sessionStorage; } catch { return null; } }

// Lee los campos con nombre en el orden del formulario; los repetidos (líneas del presupuesto) llevan su índice.
function leerCampos(form) {
  const vistos = new Map();
  const campos = [];
  for (const el of form.elements) {
    if (!el.name || el.disabled || ['file', 'submit', 'button', 'search', 'password'].includes(el.type)) continue;
    const i = vistos.get(el.name) || 0;
    vistos.set(el.name, i + 1);
    if (el.type === 'radio' || el.type === 'checkbox') campos.push({ n: el.name, i, c: el.checked, v: el.value });
    else campos.push({ n: el.name, i, v: el.value });
  }
  return campos;
}

export function guardarBorradores(app, visita, raiz, etapa) {
  const s = almacen();
  if (!s || !raiz) return 0;
  let n = 0;
  for (const f of raiz.querySelectorAll('form[data-sucio][id]')) {
    // Uno que se está enviando no es borrador: su resultado lo decide el servidor.
    if (EXCLUIDOS.has(f.id) || f.dataset.sinBorrador != null || f.dataset.enviando) continue;
    try {
      s.setItem(prefijo(app, visita) + f.id, JSON.stringify({ schema: 1, fecha: Date.now(), etapa, lineas: f.querySelectorAll('[data-linea]').length, clave: f.dataset.clave || '', campos: leerCampos(f) }));
      n++;
    } catch { /* Sin espacio en la pestaña: queda el aviso de cambios sin guardar. */ }
  }
  return n;
}

export function listarBorradores(app, visita) {
  const s = almacen();
  if (!s) return [];
  const p = prefijo(app, visita);
  const lista = [];
  for (let k = 0; k < s.length; k++) {
    const clave = s.key(k);
    if (!clave?.startsWith(p)) continue;
    try {
      const d = JSON.parse(s.getItem(clave));
      if (d?.schema === 1 && Date.now() - d.fecha < VIGENCIA) lista.push({ id: clave.slice(p.length), ...d });
      else s.removeItem(clave);
    } catch { s.removeItem(clave); }
  }
  return lista;
}

export function descartarBorrador(app, visita, id) {
  try { almacen()?.removeItem(prefijo(app, visita) + id); } catch { /* nada que limpiar */ }
}

// Vuelve a poner lo escrito en los formularios presentes y los marca sin guardar. Devuelve los que restauró.
export function restaurarBorradores(app, visita, raiz) {
  const restaurados = [];
  for (const b of listarBorradores(app, visita)) {
    const f = raiz.querySelector(`form#${CSS.escape(b.id)}`);
    if (!f) continue;
    // Formularios con líneas agregadas (presupuesto): se agregan las que faltan con su propio botón.
    const otra = f.querySelector('[data-otra]');
    for (let k = f.querySelectorAll('[data-linea]').length; otra && k < b.lineas; k++) otra.click();
    const contador = new Map();
    const porNombre = new Map();
    for (const el of f.elements) {
      if (!el.name) continue;
      const i = contador.get(el.name) || 0;
      contador.set(el.name, i + 1);
      porNombre.set(`${el.name}#${i}`, el);
    }
    for (const c of b.campos) {
      if (c.c !== undefined) {
        const el = [...f.elements].find((x) => x.name === c.n && x.value === c.v && (x.type === 'radio' || x.type === 'checkbox'));
        if (el) el.checked = c.c;
        continue;
      }
      const el = porNombre.get(`${c.n}#${c.i}`);
      if (el && !el.disabled) el.value = c.v;
    }
    // Un formulario oculto (editor del presupuesto, revisión) se abre para que el borrador se vea.
    if (f.hidden) f.hidden = false;
    f.closest('[hidden]')?.removeAttribute('hidden');
    f.closest('details')?.setAttribute('open', '');
    for (const el of f.elements) if (el.name) { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    // La clave de idempotencia viaja con el borrador: un envío incierto se reintenta sin duplicar.
    if (b.clave) f.dataset.clave = b.clave;
    f.dataset.sucio = '1';
    if (!f.querySelector('[data-aviso-borrador]')) {
      f.insertAdjacentHTML('afterbegin', `<p class="ov-borrador" data-aviso-borrador role="status"><span><b>Borrador sin guardar</b> · lo escribiste antes en esta pestaña. Se registra recién al guardar.</span><button type="button" class="btn btn-texto btn-chico" data-descartar-borrador>Descartar</button></p>`);
      f.querySelector('[data-descartar-borrador]').addEventListener('click', () => { descartarBorrador(app, visita, b.id); delete f.dataset.sucio; app.recargar(); });
    }
    restaurados.push(b.id);
  }
  return restaurados;
}

// Al guardar con éxito un formulario, su borrador deja de tener sentido.
export function limpiarAlGuardar(app, visita, raiz) {
  raiz.addEventListener('submit', (e) => {
    const f = e.target;
    if (!(f instanceof HTMLFormElement) || !f.id) return;
    // Se limpia cuando el formulario deja de estar sucio (alEnviar lo marca al confirmar el servidor).
    const id = f.id;
    const quitar = () => { if (!f.isConnected || !f.dataset.sucio) descartarBorrador(app, visita, id); };
    setTimeout(quitar, 0);
    new MutationObserver((_, o) => { quitar(); if (!f.isConnected || !f.dataset.sucio) o.disconnect(); }).observe(f, { attributes: true, attributeFilter: ['data-sucio'] });
  }, true);
}
