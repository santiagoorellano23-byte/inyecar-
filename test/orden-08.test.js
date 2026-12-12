// Orden 0.8: etapa Entrega integrada y borradores por taller, usuario, orden y formulario.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { levantar } from './entorno.js';
import { seccionEntrega } from '../public/js/views/visita-partes.js';
import { guardarBorradores, listarBorradores } from '../public/js/borradores-orden.js';

let e, c, d;
before(async () => {
  e = await levantar();
  c = await e.cliente('recepcion');
  d = await e.cliente('dueno');
});
after(async () => { await e.cerrar(); });

function conVentana(fn, extra = {}) {
  const anterior = globalThis.window;
  try { globalThis.window = { INYECAR_CATALOGOS: { metodosControl: [] }, ...extra }; return fn(); }
  finally { if (anterior === undefined) delete globalThis.window; else globalThis.window = anterior; }
}
const texto = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const app = (rol, puede = () => true) => ({ sesion: { usuario: { rol, id: 1 }, taller: { id: 1, entregaSaldo: { regla: 'recepcion', puedo: true } } }, puede });

async function lista(patente, importe) {
  const { visita: v } = await c.recibir({
    vehiculo: { patente }, contacto: { nombre: 'Cliente ficticio' }, tipo: 'service', motivo: 'Prueba 0.8', km: '1000',
    autorizacion: { persona: 'Cliente ficticio', importe, canal: 'presencial' }
  });
  for (const l of v.presupuesto.lineas) await d.post(`/api/visitas/${v.id}/lineas/${l.id}/realizado`, {});
  await d.post(`/api/visitas/${v.id}/control`, { resultado: 'resuelto', como: 'Comprobacion ficticia' });
  return (await c.post(`/api/visitas/${v.id}/lista`, {})).visita;
}

test('Entrega 0.8: saldo de lo liquidado menos el anticipo, y cierre con pasos separados', async () => {
  const v0 = await lista('ORD801', '140500');
  await c.post(`/api/visitas/${v0.id}/pagos`, { importe: '50000', medio: 'efectivo' }, { idempotencia: 'ord801-anticipo' });
  const sinLiquidar = (await c.get(`/api/visitas/${v0.id}`)).visita;
  let t = texto(conVentana(() => seccionEntrega(sinLiquidar, app('dueno')).html));
  assert.match(t, /Saldo Sin fijar/, 'antes de liquidar el saldo no se inventa');
  assert.match(t, /Liquidación A liquidar: \$\s?140\.500/);
  await c.post(`/api/visitas/${v0.id}/liquidar`, {});
  const v = (await c.get(`/api/visitas/${v0.id}`)).visita;
  assert.equal(v.totales.saldo, 9050000);
  t = texto(conVentana(() => seccionEntrega(v, app('dueno')).html));
  assert.match(t, /Saldo \$\s?90\.500/);
  for (const paso of ['Control del resultado', 'Listo para retirar', 'Liquidación', 'Cobro', 'Entrega']) assert.ok(t.includes(paso), paso);
  assert.match(t, /Saldo pendiente: \$\s?90\.500/);
  assert.ok(!t.includes('Entregado'), 'listo no es entregado');
  // El mecánico no ve importes en Entrega.
  const mec = texto(conVentana(() => seccionEntrega(v, app('mecanico', (p) => !['ver.dinero', 'visita.entregar', 'cobros.registrar', 'visita.liquidar'].includes(p))).html));
  assert.ok(!mec.includes("$"), "sin importes para quien no ve dinero: " + mec.slice(Math.max(0, mec.indexOf("$") - 160), mec.indexOf("$") + 40));
});

test('Borradores de la orden: separados por taller, usuario, orden y formulario; nunca los de dinero', () => {
  const datos = new Map();
  const ss = { get length() { return datos.size; }, key: (i) => [...datos.keys()][i], getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k) };
  const form = (id, valor, extra = {}) => ({ id, dataset: { sucio: '1', ...extra }, elements: [{ name: 'nota', type: 'textarea', value: valor }], querySelectorAll: () => [] });
  const raiz = (forms) => ({ querySelectorAll: () => forms });
  conVentana(() => {
    const a = app('recepcion');
    guardarBorradores(a, 10, raiz([form('f-revision', 'orden 10'), form('f-pago', '20000'), form('f-control', 'enviando', { enviando: '1' })]), 1);
    guardarBorradores(a, 11, raiz([form('f-revision', 'orden 11')]), 1);
    const de10 = listarBorradores(a, 10);
    assert.deepEqual(de10.map((b) => b.id), ['f-revision'], 'ni cobros ni formularios en envío');
    assert.equal(de10[0].campos[0].v, 'orden 10');
    assert.equal(listarBorradores(a, 11)[0].campos[0].v, 'orden 11');
    const otroUsuario = { ...a, sesion: { ...a.sesion, usuario: { rol: 'recepcion', id: 2 } } };
    const otroTaller = { ...a, sesion: { ...a.sesion, taller: { id: 2 } } };
    assert.equal(listarBorradores(otroUsuario, 10).length, 0);
    assert.equal(listarBorradores(otroTaller, 10).length, 0);
  }, { sessionStorage: ss });
});
