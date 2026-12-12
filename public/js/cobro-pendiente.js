// Una operación incierta pertenece a una orden, persona y taller concretos, y conserva su clave al reintentar.
const clave = ({ taller, usuario, visita }) => {
  if (![taller, usuario, visita].every((x) => Number.isSafeInteger(Number(x)) && Number(x) > 0)) throw new Error('No se pudo identificar la orden y la sesión para proteger el cobro.');
  return `inyecar-cobro:${taller}:${usuario}:${visita}`;
};

export function leerCobro(storage, identidad) {
  const valor = storage.getItem(clave(identidad));
  if (valor == null) return null;
  let op;
  try { op = JSON.parse(valor); } catch { throw new Error('No se puede leer el cobro pendiente. Revisá sus movimientos antes de repetirlo.'); }
  if (!op || typeof op.clave !== 'string' || !op.clave || !op.cuerpo || typeof op.cuerpo !== 'object' || typeof op.cuerpo.importe !== 'string' || typeof op.cuerpo.medio !== 'string') throw new Error('No se puede leer el cobro pendiente. Revisá sus movimientos antes de repetirlo.');
  return op;
}

export function guardarCobro(storage, identidad, op) {
  if (leerCobro(storage, identidad)) throw new Error('Hay un cobro pendiente de verificar en esta orden.');
  const valor = JSON.stringify(op);
  storage.setItem(clave(identidad), valor);
  if (storage.getItem(clave(identidad)) !== valor) throw new Error('No se pudo proteger el cobro en esta pestaña. No se envió.');
}

export function borrarCobro(storage, identidad, id) {
  const op = leerCobro(storage, identidad);
  if (op?.clave === id) storage.removeItem(clave(identidad));
}
