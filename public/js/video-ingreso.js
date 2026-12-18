// Política compartida por navegador y servidor. Sin transcodificar ni cargar librerías de video.
export const MAX_VIDEO = 10 * 1024 * 1024;
export const TIPOS_VIDEO = ['video/mp4', 'video/quicktime'];
export const AYUDA_VIDEO = 'MP4 o MOV · hasta 30 segundos, 720p y 10 MB · máximo 2 videos';

export function validarVideo(bytes) {
  const mal = () => { throw new Error('No se pudo comprobar el video. Exportalo como MP4 o MOV y volvé a elegirlo.'); };
  if (!bytes?.byteLength || bytes.byteLength > MAX_VIDEO) throw new Error('El video supera los 10 MB o está vacío. Grabá un clip corto en 720p.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tipo = p => String.fromCharCode(...bytes.subarray(p, p + 4));
  const cajas = (desde, hasta) => {
    const r = [];
    for (let p = desde; p < hasta;) {
      if (r.length >= 256 || p + 8 > hasta) return mal();
      let n = v.getUint32(p), cab = 8;
      if (n === 1) { if (p + 16 > hasta) return mal(); n = Number(v.getBigUint64(p + 8)); cab = 16; }
      else if (n === 0) n = hasta - p;
      if (!Number.isSafeInteger(n) || n < cab || p + n > hasta) return mal();
      r.push({ t: tipo(p + 4), p: p + cab, fin: p + n }); p += n;
    }
    return r;
  };
  const hijo = (c, t) => cajas(c.p, c.fin).find(x => x.t === t);
  const raiz = cajas(0, bytes.length), moov = raiz.find(c => c.t === 'moov');
  if (!raiz.some(c => c.t === 'ftyp' && c.fin - c.p >= 8) || !raiz.some(c => c.t === 'mdat' && c.fin > c.p) || !moov) return mal();
  let pistas = 0, duracion = 0;
  for (const trak of cajas(moov.p, moov.fin).filter(c => c.t === 'trak')) {
    const mdia = hijo(trak, 'mdia'); if (!mdia) return mal();
    const h = hijo(mdia, 'hdlr'); if (!h || h.p + 12 > h.fin) return mal();
    if (tipo(h.p + 8) !== 'vide') continue;
    pistas++;
    const m = hijo(mdia, 'mdhd'), tk = hijo(trak, 'tkhd');
    if (!m || !tk || tk.fin - tk.p < 84 || m.p + 24 > m.fin) return mal();
    const version = bytes[m.p]; if (version > 1 || (version === 1 && m.p + 36 > m.fin)) return mal();
    const escala = v.getUint32(m.p + (version === 1 ? 20 : 12));
    const ticks = version === 1 ? Number(v.getBigUint64(m.p + 24)) : v.getUint32(m.p + 16);
    const segundos = ticks / escala;
    if (!escala || !Number.isFinite(segundos) || segundos <= 0 || segundos > 30) throw new Error('El video debe durar hasta 30 segundos. Grabá un clip más corto.');
    const w = v.getUint32(tk.fin - 8) / 65536, hgt = v.getUint32(tk.fin - 4) / 65536;
    const minf = hijo(mdia, 'minf'), stbl = minf && hijo(minf, 'stbl'), stsd = stbl && hijo(stbl, 'stsd');
    if (!stsd || stsd.p + 8 > stsd.fin || !v.getUint32(stsd.p + 4)) return mal();
    const muestras = cajas(stsd.p + 8, stsd.fin);
    if (muestras.length !== v.getUint32(stsd.p + 4)) return mal();
    for (const muestra of muestras) {
      if (muestra.p + 28 > muestra.fin) return mal();
      const ancho = v.getUint16(muestra.p + 24), alto = v.getUint16(muestra.p + 26);
      if (![w, hgt, ancho, alto].every(n => n > 0) || Math.max(w, hgt, ancho, alto) > 1280 || Math.min(w, hgt) > 720 || Math.min(ancho, alto) > 720) throw new Error('El video supera 720p. Exportalo en 1280 × 720 (o vertical) antes de subirlo.');
    }
    duracion = Math.max(duracion, segundos);
  }
  if (pistas !== 1) return mal();
  return { duracion };
}
