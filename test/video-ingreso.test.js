import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {levantar} from './entorno.js';
import {fotosPrueba} from '../scripts/fotos-prueba.js';
import {validarVideo, MAX_VIDEO} from '../public/js/video-ingreso.js';
import {enlazarFotosIngreso, registroIngreso, vistaEstadoIngreso} from '../public/js/estado-ingreso.js';

// Contenedor mínimo de prueba: comprueba metadatos y límites; no simula decodificación audiovisual.
function video({segundos=5, ancho=640, alto=360, version=0}={}) {
  const caja=(t,...partes)=>{const b=Buffer.concat([Buffer.alloc(8),...partes]);b.writeUInt32BE(b.length);b.write(t,4);return b;};
  const tk=Buffer.alloc(84);tk.writeUInt32BE(ancho*65536,76);tk.writeUInt32BE(alto*65536,80);
  const md=Buffer.alloc(version?36:24);md[0]=version;
  md.writeUInt32BE(1000,version?20:12);
  if(version)md.writeBigUInt64BE(BigInt(segundos*1000),24);else md.writeUInt32BE(segundos*1000,16);
  const hd=Buffer.alloc(12);hd.write('vide',8);
  const sm=Buffer.alloc(78);sm.writeUInt16BE(ancho,24);sm.writeUInt16BE(alto,26);
  const st=Buffer.alloc(8);st.writeUInt32BE(1,4);
  return Buffer.concat([caja('ftyp',Buffer.from('isom0000')),caja('moov',caja('trak',caja('tkhd',tk),caja('mdia',caja('mdhd',md),caja('hdlr',hd),caja('minf',caja('stbl',caja('stsd',st,caja('avc1',sm))))))),caja('mdat',crypto.randomBytes(8))]);
}
test('Video: hasta 30s, 720p horizontal/vertical; rechaza duración, resolución, contenedor truncado y tamaño',()=>{
  for(const cfg of [{},{segundos:30,ancho:1280,alto:720},{version:1,ancho:720,alto:1280}])assert.ok(validarVideo(video(cfg)).duracion>0);
  for(const cfg of [{segundos:31},{ancho:1920,alto:1080},{segundos:0}])assert.throws(()=>validarVideo(video(cfg)));
  const b=video();assert.throws(()=>validarVideo(b.subarray(0,b.length-3)));
  assert.throws(()=>validarVideo(Buffer.alloc(MAX_VIDEO+1)),/10 MB/);
  assert.throws(()=>validarVideo(Buffer.from('un archivo falso')));
});
let E, c, otro;
before(async()=>{E=await levantar();c=await E.cliente('dueno');otro=await E.cliente('norte');});
after(async()=>E?.cerrar());
const subir=(cliente,clave,buf=video(),tipo='video',mime='video/mp4',id=crypto.randomUUID())=>cliente.pedir('POST',`/api/recepcion/fotos?clave=${clave}&tipo=${tipo}&token=${id}`,undefined,{crudo:buf,idempotencia:id,cabeceras:{'Content-Type':mime,'X-Nombre-Archivo':'ingreso.mp4'}});
test('Video de ingreso: privado, idempotente, recuperable y vinculado sin reemplazar fotos obligatorias',async()=>{
  const e=await fotosPrueba(c), id=crypto.randomUUID(), b=video();
  const a=await subir(c,e.clave,b,'video','video/mp4',id);assert.equal(a.estado,200);
  const r=await subir(c,e.clave,b,'video','video/mp4',id);assert.equal(r.datos.id,a.datos.id);assert.equal(r.datos.repetido,true);
  assert.ok((await c.get('/api/recepcion/fotos?clave='+e.clave)).fotos.some(f=>f.id===a.datos.id));
  assert.deepEqual((await otro.get('/api/recepcion/fotos?clave='+e.clave)).fotos,[]);
  assert.equal((await otro.pedir('GET','/api/adjuntos/'+a.datos.id)).estado,404);
  const estadoIngreso={...e,fotos:[...e.fotos,{id:a.datos.id,tipo:'video',descripcion:'Ruido al ingresar'}]};
  const cuerpo={tipo:'revision',vehiculo:{patente:'VID'+crypto.randomBytes(3).toString('hex')},contacto:{nombre:'Cliente ficticio'},motivo:'Video de ingreso',sinKm:true,estadoIngreso};
  assert.equal((await c.pedir('POST','/api/visitas',{...cuerpo,estadoIngreso:{...estadoIngreso,fotos:[estadoIngreso.fotos[0],estadoIngreso.fotos[2]]}})).estado,400);
  const creado=await c.post('/api/visitas',cuerpo);
  assert.equal(creado.visita.recepcion.estadoIngreso.fotos.at(-1).tipo,'video');
  assert.equal((await c.pedir('POST',`/api/adjuntos/${a.datos.id}/archivar`,{motivo:'Prueba'})).estado,400);
  const parcial=await c.pedir('GET',`/api/adjuntos/${a.datos.id}`,undefined,{cabeceras:{Range:'bytes=0-15'}});
  assert.equal(parcial.estado,206);
});
test('Video de ingreso: límites verificados antes de guardar, MIME cruzado y más de dos seleccionados rechazados',async()=>{
  const e=await fotosPrueba(c),antes=E.servidor.db.prepare('SELECT COUNT(*) n FROM adjuntos').get().n;
  for(const [buf,tipo,mime] of [[video({segundos:31}),'video','video/mp4'],[video({ancho:1920,alto:1080}),'video','video/quicktime'],[video(),'tablero','video/mp4'],[Buffer.from('falso'),'video','video/mp4']])assert.equal((await subir(c,e.clave,buf,tipo,mime)).estado,400);
  assert.equal(E.servidor.db.prepare('SELECT COUNT(*) n FROM adjuntos').get().n,antes);
  const ids=[];for(let n=0;n<3;n++)ids.push((await subir(c,e.clave)).datos.id);
  const body={tipo:'revision',vehiculo:{patente:'VID'+crypto.randomBytes(3).toString('hex')},contacto:{nombre:'Ficticio'},motivo:'Prueba',sinKm:true,estadoIngreso:{...e,fotos:[...e.fotos,...ids.map(id=>({id,tipo:'video',descripcion:'Video'}))]}};
  assert.equal((await c.pedir('POST','/api/visitas',body)).estado,400);
});
test('Video en paso 2: rechazo antes de enviar, dos clips, fotos obligatorias y visor sin carga anticipada',async()=>{
  const original=globalThis.fetch, doc=globalThis.document;
  globalThis.document={getElementById:()=>null};
  const box={isConnected:true,innerHTML:'',querySelectorAll:()=>[],querySelector:()=>null};
  const pedidos=[];globalThis.fetch=async(url)=>{pedidos.push(url);return new Response(JSON.stringify({id:100+pedidos.length}),{headers:{'Content-Type':'application/json'}});};
  const esperar=()=>new Promise(r=>setImmediate(r));
  try{
    const f=enlazarFotosIngreso(box,{clave:crypto.randomUUID(),guardar:()=>{}});
    f.cargar('video',[new File([video({segundos:31})],'largo.mp4',{type:'video/mp4'})]);await esperar();await esperar();
    assert.equal(pedidos.length,0);assert.match(box.innerHTML,/30 segundos/);
    f.reiniciar();
    f.cargar('video',[new File([video()],'clip.mp4',{type:'video/mp4'})]);await esperar();await esperar();
    assert.equal(f.estado().videos,1);assert.equal(f.estado().miniaturas.length,0,'un video no se trata como imagen');
    assert.throws(()=>f.validar('sin_danos'),/foto/,'el video no reemplaza las fotos');
    f.cargar('video',[new File([video()],'otro.mov',{type:'video/quicktime'})]);await esperar();await esperar();
    assert.equal(f.estado().videos,2);assert.doesNotMatch(box.innerHTML,/data-fuente-nueva="video"/);
    const e=registroIngreso({carroceria:'sin_danos',tableroEstado:'sin_testigos',ingresoConfirmado:true},f.datos().filter(x=>x.id),'clave-ficticia-video');
    const html=vistaEstadoIngreso({recepcion:{estadoIngreso:{...e,registradoAt:new Date().toISOString(),registradoPor:'Prueba',fotos:e.fotos.map(x=>({...x,fecha:new Date().toISOString()}))}}});
    assert.match(html,/<video controls playsinline preload="none"/);assert.doesNotMatch(html,/<img/);
  }finally{globalThis.fetch=original;globalThis.document=doc;}
});
