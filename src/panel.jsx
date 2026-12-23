/* ============================================================================
   PANEL DE DOTACIÓN — Supertiendas Cañaveral S.A.S. · Gestión Humana
   ----------------------------------------------------------------------------
   Página para la gestora de dotación. Trabaja directamente sobre la carpeta
   "Dotacion" sincronizada con OneDrive en el computador (igual que el panel de
   hojas de vida y el de incapacidades).

   QUÉ HACE (PROTOTIPO, PARTE 1):
     1. ARRANQUE: elegir la carpeta "Dotacion" y escribir quién la usa.
        Si faltan subcarpetas, las crea.
     2. BANDEJA: muestra lo que llegó a "Recibidos" (las solicitudes y novedades
        que manda la app de solicitud como .json) y las procesa: cada una pasa a
        Solicitudes/ o Novedades/ y el archivo original a Recibidos/Procesados.
     3. SOLICITUDES: Compra, SST/SGA y Cambio de talla y deterioro, CADA UNO con
        su menú y su lista (cada proceso muestra lo que le importa).
        En la ficha ella decide con botones: Aprobar / Rechazar (motivo),
        Citar (presencial o envío a sede + fecha), Ver formato (PDF) y
        Entregada. Todo queda en el .json de la solicitud y en la bitácora.
     4. CONEXIONES (lo que hoy se cruza a mano):
        - Un cambio de talla aprobado ACTUALIZA las tallas guardadas de la persona.
        - Una entrega queda en el historial de la persona (ya no hay que ir al ERP).
        - La ficha avisa si la talla no existe para la prenda, si se pasa del tope,
          si la cédula no está en Personas o si falta el usuario de cliente (compra).
     5. NOVEDADES: lo que reportan las sedes al recibir los paquetes. Ella decide:
        Resolver aquí / Reclamar al proveedor / Resuelta.
     6. PEDIDOS: lo que hay que pedir (Fuentes/pedido.json) y los reclamos al
        proveedor que salen de Novedades. Se descargan en CSV.
     7. PERSONAS: buscar a alguien y ver sus tallas y todo lo que ha pedido.
     8. CATÁLOGO: la base de todo. Cada prenda con su nombre simple (lo que ve el
        colaborador), su código del ERP, proveedor, tallas válidas y las reglas
        cargo → prenda. Se carga la primera vez desde EXCEL_DE_DOTACION y se
        actualiza subiendo el reporte de inventario del ERP (Fuentes/catalogo.json).

   CORREOS: el panel NO envía correos. Deja un .json en Correos/Pendientes y un
   flujo de Power Automate lo envía y lo pasa a Enviados (o a Errores). El panel
   sabe el estado de cada correo por la carpeta donde está (mismo contrato que
   los correos de Carnets en el panel de Gestión Humana).

   PRIVACIDAD: no hay servidor. Lee y escribe solo en la carpeta elegida en
   ESTE computador. El navegador recuerda solo cuál carpeta y quién la usa.

   REQUISITO: Chrome o Edge en computador (File System Access API).

   CARPETA DE EJEMPLO: "Abrir carpeta de ejemplo" crea una carpeta EN MEMORIA
   con datos inventados (no toca el computador). Abajo sale el selector
   Normal / Peor caso / Vacío / Uno.

   MAPA DEL CÓDIGO (en este orden):
     1. UTILIDADES      Textos, fechas, plurales.
     2. RECORDAR        Cuál carpeta y quién usa el panel (IndexedDB).
     3. ARCHIVOS        Leer, escribir y mover archivos en la carpeta.
     4. EXPEDIENTES     Solicitudes, novedades, personas y fuentes (.json).
     5. REGLAS          Estados, tallas válidas, topes y avisos automáticos.
     6. CORREOS         Contrato con Power Automate (Correos/Pendientes).
     7. BANDEJA         Leer Recibidos y procesar cada archivo.
     8. EJEMPLO         Carpeta falsa en memoria con datos inventados.
     9. PANTALLAS       Arranque, Bandeja, Lista de cada proceso + Ficha, Novedades,
                        Pedidos, Personas, Formato.
     9B. CATÁLOGO       (src/catalogo.jsx) Prendas, reglas por cargo, vista del
                        colaborador y actualización desde el ERP.
    10. APP PRINCIPAL   Decide qué pantalla mostrar.
   ============================================================================ */

const { useState, useEffect, useMemo, useCallback, useRef } = React;
const CONFIG = window.CONFIG_DOTACION;
const LOGO = window.LOGO_CANAVERAL;
const C = CONFIG.carpetas;
const MS_POR_DIA = 24 * 60 * 60 * 1000;
const VERSION_PANEL = '2026-12-23.6';

/* ==========================================================================
   1. UTILIDADES (las mismas del panel de Gestión Humana)
   ========================================================================== */

/** Texto sin tildes y en minúscula, para buscar sin importar cómo se escribió. */
function paraBuscar(texto) {
  return (texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** "LAURA GÓMEZ" → "Laura Gómez" (solo si vino todo en mayúsculas). */
function nombreBonito(texto) {
  const t = (texto || '').trim();
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

/** Primer nombre para los correos: "GOMEZ RUIZ LAURA" no se puede adivinar, así que usa el nombre bonito. */
const nombreCorreo = (t) => nombreBonito(t);

/** Plural correcto: plural(1,'día','días') → "1 día". */
function plural(n, uno, varios) {
  return `${Number(n).toLocaleString('es-CO')} ${n === 1 ? uno : varios}`;
}

/** Fecha con hora: "9 nov. 2026, 2:33 p. m." */
function fechaCorta(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** Solo la fecha: "12 de diciembre de 2026". Acepta "2026-12-12". */
function fechaLarga(valor) {
  if (!valor) return '—';
  const f = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(`${valor}T12:00:00`) : new Date(valor);
  return f.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Días completos entre una fecha y hoy (0 = hoy). */
function diasDesde(valor) {
  if (!valor) return 0;
  const inicio = new Date(valor); inicio.setHours(0, 0, 0, 0);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((hoy - inicio) / MS_POR_DIA));
}

/** Hoy en formato "2026-12-02" (para los campos de fecha). */
function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Quita el "DOTA." del nombre de la prenda para mostrarlo más limpio. */
const prendaCorta = (p) => String(p || '').replace(/^DOTA\./i, '').trim();

/** Escapa texto para meterlo en HTML (correos). */
function escaparHtml(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Descarga un texto como archivo (CSV del pedido, por ejemplo). */
function descargarTexto(nombre, texto, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿' + texto], { type: tipo })); // ﻿: Excel lee bien las tildes
  const a = document.createElement('a'); a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Convierte filas en CSV con punto y coma (como lo abre Excel en Colombia). */
function aCsv(filas) {
  return filas.map((f) => f.map((v) => {
    const s = String(v == null ? '' : v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');
}

/* ==========================================================================
   2. RECORDAR LA CARPETA Y EL USUARIO
   El navegador guarda (en IndexedDB) SOLO: el acceso a la carpeta elegida y
   el nombre de quien usa el panel. Ningún dato de colaboradores.
   ========================================================================== */
const BD_NOMBRE = 'panel-dotacion';
const BD_TABLA = 'ajustes';

function abrirBd() {
  return new Promise((resolver, rechazar) => {
    const pedido = indexedDB.open(BD_NOMBRE, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(BD_TABLA);
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rechazar(pedido.error);
  });
}
async function recordar(clave, valor) {
  try {
    const bd = await abrirBd();
    await new Promise((ok, mal) => {
      const t = bd.transaction(BD_TABLA, 'readwrite');
      t.objectStore(BD_TABLA).put(valor, clave);
      t.oncomplete = ok; t.onerror = () => mal(t.error);
    });
  } catch (e) { console.warn('No se pudo recordar', clave, e); }
}
async function recuperar(clave) {
  try {
    const bd = await abrirBd();
    return await new Promise((ok, mal) => {
      const p = bd.transaction(BD_TABLA).objectStore(BD_TABLA).get(clave);
      p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error);
    });
  } catch (e) { return undefined; }
}

/* ==========================================================================
   3. ARCHIVOS (sobre la carpeta elegida)
   Funcionan igual con la carpeta real y con la carpeta de ejemplo en memoria
   (sección 8), porque las dos tienen las mismas funciones.
   ========================================================================== */
const puedeAbrirCarpetas = typeof window.showDirectoryPicker === 'function';

/** Abre (o crea) una subcarpeta. */
function subcarpeta(carpeta, nombre, crear = true) {
  return carpeta.getDirectoryHandle(nombre, { create: crear });
}

/** Lista lo que hay dentro de una carpeta: [{ nombre, handle, tipo }]. */
async function listar(carpeta) {
  const lista = [];
  for await (const [nombre, handle] of carpeta.entries()) lista.push({ nombre, handle, tipo: handle.kind });
  return lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** ¿Existe un archivo o carpeta con ese nombre? */
async function existe(carpeta, nombre) {
  for await (const [n] of carpeta.entries()) if (n === nombre) return true;
  return false;
}

/** Escribe un archivo (texto o Blob), reemplazándolo si ya existe. */
async function escribir(carpeta, nombre, contenido) {
  const handle = await carpeta.getFileHandle(nombre, { create: true });
  const escritor = await handle.createWritable();
  await escritor.write(contenido);
  await escritor.close();
  return handle;
}

/** Lee un .json; si no existe o está dañado devuelve null. */
async function leerJson(carpeta, nombre) {
  try {
    const h = await carpeta.getFileHandle(nombre);
    return JSON.parse(await (await h.getFile()).text());
  } catch (e) { return null; }
}
const escribirJson = (carpeta, nombre, datos) => escribir(carpeta, nombre, JSON.stringify(datos, null, 2));

/** Busca un nombre libre: si "x.json" existe, devuelve "x (2).json". */
async function nombreLibre(carpeta, nombre) {
  if (!(await existe(carpeta, nombre))) return nombre;
  const punto = nombre.lastIndexOf('.');
  const base = punto > 0 ? nombre.slice(0, punto) : nombre;
  const ext = punto > 0 ? nombre.slice(punto) : '';
  for (let i = 2; i < 1000; i++) {
    const intento = `${base} (${i})${ext}`;
    if (!(await existe(carpeta, intento))) return intento;
  }
  return `${base}_${Date.now()}${ext}`;
}

/** Mueve un archivo a otra carpeta (si el navegador no sabe "mover", copia y borra). */
async function moverArchivo(handle, carpetaOrigen, carpetaDestino) {
  const destino = await nombreLibre(carpetaDestino, handle.name);
  if (typeof handle.move === 'function') {
    try { await handle.move(carpetaDestino, destino); return destino; } catch (e) { /* se copia */ }
  }
  await escribir(carpetaDestino, destino, await handle.getFile());
  await carpetaOrigen.removeEntry(handle.name);
  return destino;
}

/** Crea las subcarpetas que falten y devuelve cuáles creó. */
async function prepararEstructura(raiz) {
  const creadas = [];
  for (const nombre of [C.recibidos, C.solicitudes, C.novedades, C.personas, C.fuentes, C.correos, C.rondas, C.adjuntos, C.facturas]) {
    if (!(await existe(raiz, nombre))) creadas.push(nombre);
    await subcarpeta(raiz, nombre);
  }
  await subcarpeta(await subcarpeta(raiz, C.recibidos), C.procesados);
  await subcarpeta(await subcarpeta(raiz, C.recibidos), C.adjuntos); // aquí deja la app las fotos y PDF que acompañan cada .json
  const correos = await subcarpeta(raiz, C.correos);
  for (const x of ['Pendientes', 'Enviados', 'Errores']) await subcarpeta(correos, x);
  return creadas;
}

/* ==========================================================================
   4. EXPEDIENTES (.json dentro de la carpeta)
   Solicitudes/<ID>.json · Novedades/<ID>.json · Personas/<cédula>.json
   Fuentes/pedido.json · Fuentes/tallas_validas.json
   Cada guardado sube "rev". Si al guardar la versión en disco es más nueva
   (otra persona la cambió), se avisa en vez de pisarla.
   ========================================================================== */
class ErrorChoque extends Error {}

/** Lee todos los .json de una carpeta: [{ archivo, datos }]. Los dañados salen con datos = null. */
async function leerTodos(raiz, nombreCarpeta) {
  const carpeta = await subcarpeta(raiz, nombreCarpeta);
  const salida = [];
  for (const x of await listar(carpeta)) {
    if (x.tipo !== 'file' || !/\.json$/i.test(x.nombre)) continue;
    let datos = null;
    try { datos = JSON.parse(await (await x.handle.getFile()).text()); } catch (e) { /* dañado */ }
    salida.push({ archivo: x.nombre, datos });
  }
  return salida;
}

/** Guarda un expediente con control de choques (mismo principio que expediente.json). */
async function guardarConRev(raiz, nombreCarpeta, archivo, datos, usuario) {
  const carpeta = await subcarpeta(raiz, nombreCarpeta);
  const enDisco = await leerJson(carpeta, archivo);
  if (enDisco && (enDisco.rev || 0) > (datos.rev || 0)) {
    throw new ErrorChoque(`${enDisco.modificadoPor || 'Otra persona'} cambió este registro hace un momento. Se cargó la versión nueva: revisa y vuelve a intentarlo.`);
  }
  const nuevo = { ...datos, rev: (datos.rev || 0) + 1, modificado: new Date().toISOString(), modificadoPor: usuario };
  await escribirJson(carpeta, archivo, nuevo);
  return nuevo;
}

const archivoSolicitud = (sol) => `${sol.id}.json`;
const archivoNovedad = (nov) => `${nov.id}.json`;
const archivoPersona = (cedula) => `${String(cedula).replace(/\D/g, '')}.json`;

/** Anota una acción en la bitácora del registro. */
function anotar(registro, usuario, accion) {
  registro.bitacora = [...(registro.bitacora || []), { fecha: new Date().toISOString(), usuario, accion }];
}

/** Lee una "fuente" (catálogo, pedido...). Si no existe devuelve el valor por defecto. */
async function leerFuente(raiz, nombre, porDefecto) {
  const datos = await leerJson(await subcarpeta(raiz, C.fuentes), nombre);
  return datos == null ? porDefecto : datos;
}

/* ==========================================================================
   5. REGLAS
   ========================================================================== */

/** Tipo de talla según el nombre de la prenda (igual que Tipo_Talla en CAT_Item). */
function tipoDeTalla(prenda) {
  const p = paraBuscar(prenda);
  if (/overol/.test(p)) return 'overol';
  if (/saco|chaqueta/.test(p)) return 'saco';
  if (/bota|zapato/.test(p)) return 'calzado';
  if (/jean|pantalon/.test(p)) return 'inferior';
  if (/camibuso|camisa|blusa|batola/.test(p)) return 'superior';
  return 'unica';
}
const NOMBRES_TALLA = { superior: 'Superior', inferior: 'Inferior', calzado: 'Calzado', overol: 'Overol', saco: 'Saco', unica: 'Única' };

/** ¿La talla existe para esa prenda? null = la prenda no está en el catálogo (no se puede saber). */
function tallaValida(prenda, talla, tallasValidas) {
  const lista = tallasValidas[String(prenda || '').trim().toUpperCase()];
  if (!lista) return null;
  return lista.includes(String(talla || '').trim().toUpperCase());
}

/**
 * AJUSTE AL UNIFORME (Compra y Cambio de talla/deterioro).
 * El formulario no pregunta la sección: el colaborador elige entre las prendas que su CARGO
 * usa en cualquier sección. Aquí, con el MAESTRO (Personas/<cédula>.json: cargo, sede,
 * centro de costo y género) y las reglas del catálogo, cada prenda se cambia por la exacta
 * de SU uniforme, con la misma talla y cantidad:
 *   1. Si la prenda ya es de su uniforme, queda igual.
 *   2. Si no, la de su uniforme con el mismo nombre simple ("Camibuso" → el camibuso de su sección).
 *   3. Si no, la de su uniforme del mismo tipo de talla (superior / inferior / calzado).
 *   4. Si no hay nada parecido, queda igual y se marca para que la gestora decida.
 * Devuelve { items, cambios: [{ tipo, texto }] }: 'info' si es la misma prenda de su sección,
 * 'aviso' si se cambió por otra prenda, 'error' si no es de su uniforme.
 * Sin persona en el maestro o sin catálogo no cambia nada.
 */
function ajustarAlUniforme(items, persona, catalogo) {
  if (!persona || !catalogo || !persona.idCargo) return { items, cambios: [] };
  const uniforme = prendasDelColaborador(catalogo, { idCargo: persona.idCargo, idSede: persona.idSede, idCcosto: persona.idCcosto, genero: persona.genero });
  if (!uniforme.length) return { items, cambios: [] };
  const usados = new Set();
  const cambios = [];
  const nuevos = items.map((it) => {
    const elegir = (x) => { usados.add(x.prenda.cod); return x; };
    const libre = (x) => !usados.has(x.prenda.cod);
    const exacta = uniforme.find((x) => x.prenda.cod === it.cod);
    if (exacta) { usados.add(exacta.prenda.cod); return it; }
    const tipo = (catalogo.prendas.find((p) => p.cod === it.cod) || {}).tipoTalla;
    const otra = uniforme.find((x) => libre(x) && x.prenda.nombre === it.nombre)
      || (tipo && tipo !== 'UNICA' ? uniforme.find((x) => libre(x) && x.prenda.tipoTalla === tipo) : null);
    if (!otra) {
      cambios.push({ tipo: 'error', texto: `${it.nombre || prendaCorta(it.prenda)} no es de su uniforme según el maestro (${persona.cargo || ''}${persona.ccosto ? `, ${persona.ccosto}` : ''}). Revísala antes de aprobar.` });
      return it;
    }
    elegir(otra);
    cambios.push(otra.prenda.nombre === it.nombre
      ? { tipo: 'info', texto: `${it.nombre}: se tomó la de su uniforme, ${prendaCorta(otra.prenda.nombreErp)} (talla ${it.talla}).` }
      : { tipo: 'aviso', texto: `Pidió ${it.nombre || prendaCorta(it.prenda)}; según el maestro su uniforme lleva ${prendaCorta(otra.prenda.nombreErp)}. Se cambió con la misma talla (${it.talla}).` });
    return { ...it, cod: otra.prenda.cod, prenda: otra.prenda.nombreErp, nombre: otra.prenda.nombre, color: otra.regla.color || '', pidio: it.prenda };
  });
  return { items: nuevos, cambios };
}

/**
 * Revisiones automáticas de una solicitud: lo que hoy ella revisa a ojo.
 * Devuelve [{ tipo: 'error'|'aviso'|'info', texto }].
 */
/**
 * IDENTIDAD (opción A): ¿quien llenó el link es la persona? Se compara con el maestro (Personas/<cédula>.json):
 *  - el mes y año de ingreso que escribió ("2021-03") contra la fecha de ingreso del maestro;
 *  - el nombre que escribió contra el del maestro (al menos 2 palabras en común, sin importar el orden ni tildes).
 * Solo avisa, no bloquea: la gestora decide. Si no hay maestro, o el .zip es viejo y no trae ingreso, no dice nada.
 */
const palabrasNombre = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-ZÑ]+/).filter((w) => w.length > 1);
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesAnio = (f) => { const m = /^(\d{4})-(\d{2})/.exec(f || ''); return m ? `${MESES_LARGOS[Number(m[2]) - 1]} de ${m[1]}` : '—'; };
function verificarIdentidad(enviada, persona) {
  const r = [];
  if (!persona || !enviada) return r;
  if (enviada.ingreso && persona.fechaIngreso && String(persona.fechaIngreso).slice(0, 7) !== enviada.ingreso) {
    r.push({ tipo: 'error', texto: `El mes de ingreso que escribió (${mesAnio(enviada.ingreso)}) no coincide con el maestro (${mesAnio(persona.fechaIngreso)}). Puede que no lo haya llenado la persona: confirma antes de seguir.` });
  }
  const escrito = palabrasNombre(enviada.nombre);
  const delMaestro = new Set(palabrasNombre(persona.nombre));
  if (escrito.length && delMaestro.size && escrito.filter((w) => delMaestro.has(w)).length < Math.min(2, escrito.length)) {
    r.push({ tipo: 'aviso', texto: `El nombre que escribió (${enviada.nombre}) no se parece al del maestro (${nombreBonito(persona.nombre)}).` });
  }
  return r;
}

function revisarSolicitud(sol, persona, tallasValidas) {
  const r = [];
  if (!persona) r.push({ tipo: 'error', texto: `La cédula ${sol.persona.cedula} no está en Personas (maestro). Revisa que esté bien escrita antes de aprobar.` });
  verificarIdentidad(sol.persona, persona).forEach((x) => r.push(x));   // mes de ingreso y nombre vs. el maestro
  // Lo que se ajustó al uniforme al procesarla (ver ajustarAlUniforme)
  (sol.ajusteUniforme || []).forEach((c) => r.push(c));
  sol.items.forEach((it) => {
    const v = tallaValida(it.prenda, it.talla, tallasValidas);
    if (v === false) r.push({ tipo: 'error', texto: `La talla ${it.talla} no existe para ${prendaCorta(it.prenda)}.` });
  });
  if (sol.proceso === 'cambio') {
    sol.items.forEach((it) => {
      const tope = tipoDeTalla(it.prenda) === 'calzado' ? CONFIG.topesCambio.botas : CONFIG.topesCambio.porPrenda;
      if (Number(it.cant) > tope) r.push({ tipo: 'error', texto: `${prendaCorta(it.prenda)}: pide ${it.cant} y el tope es ${tope}.` });
    });
    if (!sol.adjuntos || !sol.adjuntos.length) r.push({ tipo: 'aviso', texto: 'No trae foto de evidencia (etiqueta de la talla o deterioro).' });
  }
  if (sol.proceso === 'compra') {
    if (persona && persona.usuarioCliente === false) r.push({ tipo: 'aviso', texto: 'No tiene creado el usuario de cliente. Hay que pedir que lo creen para el descuento por nómina.' });
    if (!sol.adjuntos || !sol.adjuntos.length) r.push({ tipo: 'error', texto: 'Falta el formato de autorización de descuento por nómina (SC-ERP-GHU-FOR-025).' });
  }
  if (sol.proceso === 'sst_sga' && sol.datos && sol.datos.recibioAntes === 'SI') {
    const previas = persona ? (persona.entregas || []).length : 0;
    r.push({ tipo: 'info', texto: previas ? `Dice que ya recibió antes: tiene ${plural(previas, 'entrega', 'entregas')} en su historial (abajo).` : 'Dice que ya recibió antes, pero no hay entregas en su historial del panel. Verifica en el ERP.' });
  }
  return r;
}

/** Qué tallas cambian si se aprueba un cambio de talla: [{ tipo, antes, despues }]. */
function tallasQueCambian(sol, persona) {
  if (sol.proceso !== 'cambio') return [];
  const actuales = (persona && persona.tallas) || {};
  return sol.items
    .map((it) => ({ tipo: tipoDeTalla(it.prenda), despues: String(it.talla || '').toUpperCase() }))
    .filter((x) => x.tipo !== 'unica' && x.despues && actuales[x.tipo] !== x.despues)
    .map((x) => ({ ...x, antes: actuales[x.tipo] || '—' }));
}

/** Días que lleva una solicitud abierta (o que duró, si ya se cerró). */
function diasSolicitud(sol) {
  const fin = sol.fechas.entregada || sol.fechas.rechazada;
  if (!fin) return diasDesde(sol.fechas.recibida);
  return Math.max(0, Math.round((new Date(fin) - new Date(sol.fechas.recibida)) / MS_POR_DIA));
}

/** Pestañas de la vista Solicitudes: [id, texto, regla]. */
const PESTANAS_SOL = [
  ['recibida', 'Por decidir', (s) => s.estado === 'recibida'],
  ['aprobada', 'Por citar', (s) => s.estado === 'aprobada'],
  ['citada', 'Citadas', (s) => s.estado === 'citada'],
  ['cerradas', 'Cerradas', (s) => s.estado === 'entregada' || s.estado === 'rechazada'],
];
const PESTANAS_NOV = [
  ['sin_revisar', 'Sin revisar'], ['aqui', 'Resolver aquí'], ['reclamos', 'Reclamos al proveedor'], ['resuelta', 'Resueltas'],
];

/* ==========================================================================
   6. CORREOS CON POWER AUTOMATE (el panel NO envía correos)
   --------------------------------------------------------------------------
   Contrato (igual que Carnets en el panel de Gestión Humana):
   Al citar o rechazar, el panel deja Correos/Pendientes/<id>_<tipo>_<n>.json =
     { version, id, solicitud, tipo, para, asunto, cuerpoHtml, creado, creadoPor }
   Un flujo de Power Automate lo envía y lo pasa a Correos/Enviados (agregando
   "enviado": fecha) o a Correos/Errores (agregando "error").
   El panel sabe el estado de cada correo por la carpeta donde está su archivo.
   Reemplaza los 3 flujos "Correo de Entrega" de hoy (Compra, SST/SGA, Cambio).
   ========================================================================== */
const TIPOS_CORREO = { citacion_presencial: 'Citación presencial', envio_sede: 'Envío a la sede', rechazo: 'Rechazo', factura_compra: 'Factura de la compra' };

/** Arma asunto y cuerpo con la plantilla de CONFIG.correos. */
function textoCorreo(sol, tipo) {
  const p = CONFIG.correos[tipo];
  const valores = {
    nombre: nombreCorreo(sol.persona.nombre),
    nombreCompleto: nombreBonito(sol.persona.nombre),
    cedula: sol.persona.cedula,
    factura: (sol.factura && sol.factura.numero) || '',
    valor: sol.valorFactura ? `$${Number(sol.valorFactura).toLocaleString('es-CO')}` : '',
    cargo: sol.persona.cargo || '',
    id: sol.id,
    proceso: CONFIG.procesos[sol.proceso].nombre.toLowerCase(),
    fecha: sol.cita ? fechaLarga(sol.cita.fecha) : '',
    sede: sol.persona.sede || '',
    motivo: sol.rechazo ? [sol.rechazo.motivo, sol.rechazo.detalle].filter(Boolean).join(' — ') : '',
    prendas: sol.items.map((it) => `- ${prendaCorta(it.prenda)} talla ${it.talla} (${it.cant || 1})`).join('\n'),
  };
  const cuerpo = p.cuerpo.replace(/\{([a-zA-Z]+)\}/g, (t, k) => (k in valores ? valores[k] : t));
  const cuerpoHtml = cuerpo.split(/\n{2,}/).map((par) => `<p>${escaparHtml(par).replace(/\n/g, '<br>')}</p>`).join('');
  // El asunto también acepta los mismos {campos} que el texto
  return { asunto: p.asunto.replace(/\{([a-zA-Z]+)\}/g, (t, k) => (k in valores ? valores[k] : t)), cuerpoHtml };
}

/** Anota el correo en la solicitud y devuelve el .json que se deja para Power Automate. */
/** A quién va un correo al colaborador: el correo escrito en el link y el del maestro, sin repetir ("a; b"). */
function destinatarios(persona) {
  const lista = [persona.correo, persona.correoMaestro].map((c) => String(c || '').trim().toLowerCase()).filter(Boolean);
  return [...new Set(lista)].join('; ');
}

function registrarCorreo(sol, tipo, usuario) {
  const n = (sol.correos || []).filter((x) => x.tipo === tipo).length + 1;
  const id = `${sol.id}_${tipo}_${n}`;
  const { asunto, cuerpoHtml } = textoCorreo(sol, tipo);
  const creado = new Date().toISOString();
  const para = destinatarios(sol.persona);
  sol.correos = [...(sol.correos || []), { id, tipo, creado, para }];
  return { version: 1, id, solicitud: sol.id, tipo, para, asunto, cuerpoHtml, creado, creadoPor: usuario };
}

/** Estado de cada correo según su carpeta: { [id]: { estado, enviado?, error? } }. */
async function leerEstadosCorreos(raiz) {
  const estados = {};
  const correos = await subcarpeta(raiz, C.correos);
  for (const [carpeta, estado] of [['Pendientes', 'pendiente'], ['Errores', 'error'], ['Enviados', 'enviado']]) {
    for (const x of await listar(await subcarpeta(correos, carpeta))) {
      if (x.tipo !== 'file' || !/\.json$/i.test(x.nombre)) continue;
      const info = { estado };
      if (estado !== 'pendiente') {
        try {
          const j = JSON.parse(await (await x.handle.getFile()).text());
          info.enviado = j.enviado || null;
          info.error = j.error ? String(j.error).slice(0, 200) : '';
        } catch (e) { /* cuenta la carpeta */ }
      }
      estados[x.nombre.replace(/\.json$/i, '')] = info;
    }
  }
  return estados;
}

/* ==========================================================================
   7. BANDEJA: lo que llega a "Recibidos"
   --------------------------------------------------------------------------
   Contrato con la app de solicitud (la que reemplaza los 5 Forms):
   el formulario arma un .zip con "solicitud.json" y las fotos/PDF adentro, y el
   colaborador lo sube a Recibidos (link de "Solicitar archivos" de OneDrive).
   También se acepta un .json suelto (con sus adjuntos en Recibidos/Adjuntos/).
   El .json tiene
     { "version": 1, "tipo": "solicitud", "proceso": "compra"|"sst_sga"|"cambio",
       "subtipo": "...", "enviado": fecha, "persona": { cedula, nombre, cargo, sede, ccosto, correo, ingreso: "AAAA-MM" },
       "items": [{ prenda, talla, cant, tallaActual? }], "datos": {...}, "adjuntos": [...] }
   o { "version": 1, "tipo": "novedad", "novedad": "sobrante"|"faltante"|"rotulo"|"cargo", ..., "adjuntos": [...] }
   o { "version": 1, "tipo": "tallas", "persona": { cedula, nombre, genero, ingreso, idCargo, cargo, idSede, sede },
       "tallas": { superior, inferior, calzado, overol, saco }, "requiereMaterna", "observacion" }
     (la opción "Actualizar mis tallas": reemplaza la encuesta DOTACIÓN de Forms)
   Los archivos que nombra "adjuntos" (fotos, PDF) los deja la app en Recibidos/Adjuntos/;
   al procesar pasan a Adjuntos/<número>/ (CT-0012, NV-0004…).
   ========================================================================== */

/** Revisa un archivo de Recibidos y dice qué es. */
async function analizarRecibido(handle) {
  const r = { tipo: 'invalido', errores: [], datos: null, zip: null };
  const esZip = /\.zip$/i.test(handle.name);
  if (!esZip && !/\.json$/i.test(handle.name)) { r.errores.push('No es un archivo del formulario de solicitud (.zip o .json).'); return r; }
  let j;
  try {
    if (esZip) {
      // El .zip del formulario: adentro viene solicitud.json y los archivos que nombra en "adjuntos"
      r.zip = await JSZip.loadAsync(await handle.getFile());
      const dentro = r.zip.file('solicitud.json');
      if (!dentro) { r.errores.push('El .zip no trae solicitud.json (no es del formulario).'); return r; }
      j = JSON.parse(await dentro.async('string'));
      const faltan = (j.adjuntos || []).filter((a) => !r.zip.file(a));
      if (faltan.length) r.errores.push(`Al .zip le faltan archivos: ${faltan.join(', ')}.`);
    } else {
      j = JSON.parse(await (await handle.getFile()).text());
    }
  } catch (e) { r.errores.push('El archivo está dañado (no se puede leer).'); return r; }
  r.datos = j;
  if (j.tipo === 'solicitud') {
    if (!CONFIG.procesos[j.proceso]) r.errores.push(`Proceso desconocido: ${j.proceso || '(vacío)'}.`);
    if (!j.persona || !j.persona.cedula) r.errores.push('No trae la cédula del colaborador.');
    if (!Array.isArray(j.items) || !j.items.length) r.errores.push('No trae prendas.');
    if (!r.errores.length) r.tipo = 'solicitud';
  } else if (j.tipo === 'novedad') {
    if (!CONFIG.tiposNovedad[j.novedad]) r.errores.push(`Tipo de novedad desconocido: ${j.novedad || '(vacío)'}.`);
    if (!r.errores.length) r.tipo = 'novedad';
  } else if (j.tipo === 'tallas') {
    if (!j.persona || !j.persona.cedula) r.errores.push('No trae la cédula del colaborador.');
    if (!j.tallas || !Object.keys(j.tallas).length) r.errores.push('No trae tallas.');
    if (!r.errores.length) r.tipo = 'tallas';
  } else {
    r.errores.push('El archivo no dice si es una solicitud o una novedad.');
  }
  return r;
}

/** Saca del .zip los adjuntos y los deja en Adjuntos/<id>/. Devuelve los que no estaban. */
async function sacarDelZip(raiz, id, zip, nombres) {
  const faltan = [];
  if (!nombres || !nombres.length) return faltan;
  const destino = await subcarpeta(await subcarpeta(raiz, C.adjuntos), id);
  for (const nombre of nombres) {
    const f = zip.file(nombre);
    if (!f) { faltan.push(nombre); continue; }
    await escribir(destino, nombre, await f.async('blob'));
  }
  return faltan;
}

/** Siguiente número libre para un prefijo: "CT" → "CT-0013". */
function siguienteId(prefijo, existentes) {
  const max = existentes.reduce((m, id) => {
    const x = new RegExp(`^${prefijo}-(\\d+)$`).exec(id || '');
    return x ? Math.max(m, Number(x[1])) : m;
  }, 0);
  return `${prefijo}-${String(max + 1).padStart(4, '0')}`;
}

/**
 * Procesa un archivo de Recibidos: crea la solicitud o novedad, actualiza los
 * datos básicos de la persona y mueve el archivo a Recibidos/Procesados.
 */
/**
 * REPETIDOS: si el mismo .zip llega dos veces a Recibidos no se crea otra solicitud.
 * Una solicitud es la misma si coinciden trámite + cédula + fecha "enviado" del formulario;
 * una novedad, si coinciden tipo + cédula del colaborador (o la sede, en sobrantes) + "enviado".
 * claveDeRecibido sale del .json que llegó; claveDeGuardada, de lo que ya está en Solicitudes/Novedades.
 * Las de "tallas" no se marcan: procesarlas otra vez no crea nada nuevo.
 */
function claveDeRecibido(analisis) {
  const j = analisis && analisis.datos;
  if (!j || !j.enviado) return '';
  if (analisis.tipo === 'solicitud') return `sol|${j.proceso}|${(j.persona && j.persona.cedula) || ''}|${j.enviado}`;
  if (analisis.tipo === 'novedad') return `nov|${j.novedad}|${(j.colaborador && j.colaborador.cedula) || j.sede || ''}|${j.enviado}`;
  return '';
}
function claveDeGuardada(x, esNovedad) {
  const enviado = x.fechas && x.fechas.recibida;
  if (!enviado) return '';
  return esNovedad ? `nov|${x.tipo}|${(x.colaborador && x.colaborador.cedula) || x.sede || ''}|${enviado}`
    : `sol|${x.proceso}|${(x.persona && x.persona.cedula) || ''}|${enviado}`;
}
/** Las claves de todo lo ya guardado (para saber qué de la Bandeja está repetido). */
function clavesGuardadas(solicitudes, novedades) {
  return new Set([...solicitudes.map((x) => claveDeGuardada(x, false)), ...novedades.map((x) => claveDeGuardada(x, true))].filter(Boolean));
}

/**
 * Procesa un archivo de Recibidos. "claves" son las de lo ya guardado (y se le suman las que se crean aquí):
 * si el archivo es repetido, solo se mueve a Procesados y devuelve 'repetida'.
 */
async function procesarRecibido(raiz, item, usuario, idsExistentes, catalogo, claves = new Set()) {
  const j = item.analisis.datos;
  const clave = claveDeRecibido(item.analisis);
  if (clave && claves.has(clave)) {
    const recibidosR = await subcarpeta(raiz, C.recibidos);
    await moverArchivo(item.handle, recibidosR, await subcarpeta(recibidosR, C.procesados));
    return 'repetida';
  }
  if (clave) claves.add(clave);
  const ahora = new Date().toISOString();
  const recibidos = await subcarpeta(raiz, C.recibidos);
  if (item.analisis.tipo === 'tallas') {
    await guardarTallasDelLink(raiz, j, usuario);
  } else if (item.analisis.tipo === 'solicitud') {
    let id = siguienteId(CONFIG.procesos[j.proceso].prefijo, idsExistentes);
    // Otro computador pudo crear ese número hace poco (OneDrive sincroniza con demora): si ya está en la carpeta, se toma el siguiente
    const carpetaSol = await subcarpeta(raiz, C.solicitudes);
    while (await existe(carpetaSol, `${id}.json`)) { idsExistentes.push(id); id = siguienteId(CONFIG.procesos[j.proceso].prefijo, idsExistentes); }
    const sol = {
      version: 1, id, proceso: j.proceso, subtipo: j.subtipo || CONFIG.procesos[j.proceso].nombre,
      persona: j.persona, items: j.items, datos: j.datos || {}, adjuntos: j.adjuntos || [],
      estado: 'recibida', fechas: { recibida: j.enviado || ahora }, correos: [], bitacora: [],
      origen: item.handle.name,
    };
    anotar(sol, usuario, `Procesó la solicitud (archivo ${item.handle.name})`);
    const maestro = await leerJson(await subcarpeta(raiz, C.personas), archivoPersona(j.persona.cedula));
    // El correo del maestro de nómina: los correos al colaborador (citación, envío, rechazo) van a este y al del link
    if (maestro && maestro.correo) sol.persona = { ...sol.persona, correoMaestro: maestro.correo };
    // Compra y Cambio llegan sin sección: se ajustan a la prenda exacta de su uniforme con el maestro
    if (j.proceso === 'compra' || j.proceso === 'cambio') {
      const { items, cambios } = ajustarAlUniforme(sol.items, maestro, catalogo);
      sol.items = items;
      if (cambios.length) { sol.ajusteUniforme = cambios; cambios.forEach((c) => anotar(sol, usuario, c.texto)); }
    }
    // Las fotos y PDF que mandó el colaborador pasan a Adjuntos/<número>/
    const faltan = item.analisis.zip ? await sacarDelZip(raiz, id, item.analisis.zip, sol.adjuntos) : await moverAdjuntosRecibidos(raiz, id, sol.adjuntos);
    if (faltan.length) anotar(sol, usuario, `No llegaron estos adjuntos: ${faltan.join(', ')}`);
    await escribirJson(await subcarpeta(raiz, C.solicitudes), archivoSolicitud(sol), { ...sol, rev: 1 });
    idsExistentes.push(id);
  } else {
    let id = siguienteId('NV', idsExistentes);
    const carpetaNov = await subcarpeta(raiz, C.novedades);   // igual que arriba: no pisar una novedad que ya existe
    while (await existe(carpetaNov, `${id}.json`)) { idsExistentes.push(id); id = siguienteId('NV', idsExistentes); }
    const nov = {
      version: 1, id, tipo: j.novedad, sede: j.sede, reporta: j.reporta, prenda: j.prenda || {},
      color: j.color || '', talla: j.talla || '', cantidad: j.cantidad || 1, colaborador: j.colaborador || null,
      detalle: j.detalle || {}, adjuntos: j.adjuntos || [], estado: 'sin_revisar', fechas: { recibida: j.enviado || ahora }, bitacora: [],
      origen: item.handle.name,
    };
    anotar(nov, usuario, `Procesó la novedad (archivo ${item.handle.name})`);
    const faltan = item.analisis.zip ? await sacarDelZip(raiz, id, item.analisis.zip, nov.adjuntos) : await moverAdjuntosRecibidos(raiz, id, nov.adjuntos);
    if (faltan.length) anotar(nov, usuario, `No llegaron estos adjuntos: ${faltan.join(', ')}`);
    await escribirJson(await subcarpeta(raiz, C.novedades), archivoNovedad(nov), { ...nov, rev: 1 });
    idsExistentes.push(id);
  }
  await moverArchivo(item.handle, recibidos, await subcarpeta(recibidos, C.procesados));
  return 'procesada';
}

/**
 * "Actualizar mis tallas": guarda las tallas en Personas/<cédula>.json, como la encuesta.
 * Quedan en el historial con origen "link de tallas"; como son más nuevas, una encuesta
 * vieja de Forms que se suba después no las pisa (ver tallasAplicables).
 * Si la persona aún no está en Personas (no se ha cargado el maestro), se crea con lo que
 * escribió en el link; al cargar el maestro se completa (o queda retirada si no está).
 */
async function guardarTallasDelLink(raiz, j, usuario) {
  const carpeta = await subcarpeta(raiz, C.personas);
  const cedula = String(j.persona.cedula).replace(/\D/g, '');
  const antes = await leerJson(carpeta, archivoPersona(cedula));
  const p = antes ? JSON.parse(JSON.stringify(antes)) : {
    version: 1, rev: 0, cedula, nombre: j.persona.nombre || '', genero: j.persona.genero || '',
    idCargo: j.persona.idCargo || '', cargo: j.persona.cargo || '', idSede: j.persona.idSede || '', sede: j.persona.sede || '',
    activo: true, soloDelLink: true, tallas: {}, entregas: [], historialTallas: [], bitacora: [],
  };
  const ahora = new Date().toISOString();
  const cambiadas = [];
  Object.entries(j.tallas || {}).forEach(([tipo, valor]) => {
    if (!valor || (p.tallas || {})[tipo] === valor) return;
    p.historialTallas = [...(p.historialTallas || []), { fecha: j.enviado || ahora, tipo, antes: (p.tallas || {})[tipo] || '—', despues: valor, origen: 'link de tallas' }];
    p.tallas = { ...(p.tallas || {}), [tipo]: valor };
    cambiadas.push(`${NOMBRES_TALLA[tipo] || tipo} ${valor}`);
  });
  p.tallasEncuesta = { fecha: String(j.enviado || ahora).slice(0, 10), id: 'link' };
  p.requiereMaterna = !!j.requiereMaterna;
  if (j.observacion) p.observacionTallas = j.observacion;
  anotar(p, usuario, `${antes ? '' : 'Creada desde el link de tallas (falta cargar el maestro) · '}Tallas del link: ${cambiadas.join(', ') || 'sin cambios'}`);
  verificarIdentidad(j.persona, antes).forEach((x) => anotar(p, usuario, `Ojo (link de tallas): ${x.texto}`));
  p.bitacora = (p.bitacora || []).slice(-50);
  await escribirJson(carpeta, archivoPersona(cedula), { ...p, rev: (p.rev || 0) + 1, modificado: ahora, modificadoPor: usuario });
}

/* ==========================================================================
   8. CARPETA DE EJEMPLO (en memoria, con datos inventados)
   Imita una carpeta del computador con las mismas funciones. No toca nada.
   ========================================================================== */
function errorNoExiste(nombre) { return new DOMException(`No existe: ${nombre}`, 'NotFoundError'); }

class ArchivoMemoria {
  constructor(name, blob, fecha) { this.kind = 'file'; this.name = name; this.blob = blob; this.fecha = fecha || Date.now(); }
  async getFile() { return new File([this.blob], this.name, { lastModified: this.fecha }); }
  async createWritable() {
    const partes = [];
    return { write: async (d) => { partes.push(d); }, close: async () => { this.blob = new Blob(partes); this.fecha = Date.now(); } };
  }
}
class CarpetaMemoria {
  constructor(name) { this.kind = 'directory'; this.name = name; this.hijos = new Map(); }
  async getDirectoryHandle(n, op = {}) {
    const h = this.hijos.get(n);
    if (h && h.kind === 'directory') return h;
    if (!op.create) throw errorNoExiste(n);
    const nueva = new CarpetaMemoria(n); this.hijos.set(n, nueva); return nueva;
  }
  async getFileHandle(n, op = {}) {
    const h = this.hijos.get(n);
    if (h && h.kind === 'file') return h;
    if (!op.create) throw errorNoExiste(n);
    const nuevo = new ArchivoMemoria(n, new Blob([])); this.hijos.set(n, nuevo); return nuevo;
  }
  async removeEntry(n) { if (!this.hijos.delete(n)) throw errorNoExiste(n); }
  async *entries() { for (const par of [...this.hijos.entries()]) yield par; }
  async queryPermission() { return 'granted'; }
  async requestPermission() { return 'granted'; }
}

/* Tallas válidas reales (copiadas de CAT_ItemTalla) para las prendas del ejemplo. */
const TALLAS_EJEMPLO = {
  'DOTA.CAMIBUSO CABALLERO TIPO POLO': ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'],
  'DOTA.CAMIBUSO DAMA TIPO POLO': ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'],
  'DOTA.CAMIBUSO TIPO POLO MATERNO CANAVERA': ['XS', 'S', 'M', 'L', 'XL', '2XL'],
  'DOTA.JEAN CABALLERO CLASICO CNVERL CLARO': ['28', '30', '32', '34', '36', '38'],
  'DOTA.JEAN DAMA CLASICO CANAVERAL CLARO': ['6', '8', '10', '12', '14', '16', '18', '20', '24'],
  'DOTA.JEAN DAMA MATERNO': ['6', '8', '10', '12', '14', '16', '18', '20', '22', '24'],
  'DOTA.BOTA CUERO INDSTR CBLLERO NGRA PUNT': ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45'],
  'DOTA.BOTA CUERO INDUSTRIA NGRA DAMA PUNT': ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44'],
  'DOTA.BOTA PLASTICA INDUSTRIAL BLNCA PUNT': ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44'],
  'DOTA.OVEROL CARNES BLANCO CANAVERAL': ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'],
  'DOTA.COFIA CARNES BLANCA': ['U'],
  'DOTA.CAMISA CHEF PANADERIA MANGA CORTA': ['S', 'M', 'L', 'XL', '2XL'],
  'DOTA.PANTALON CABALLERO PANADERIA': ['28', '30', '32', '34', '36', '38', '40'],
  'DOTA.BLUSA OFICINA': ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'],
  'DOTA.CAMISA OFICINA': ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'],
};

/** Personas inventadas (nombres, cédulas y correos falsos). */
const GENTE_EJEMPLO = [
  { cedula: '1144001122', nombre: 'GOMEZ RUIZ LAURA MARCELA', idCargo: '187', cargo: 'ASESOR DE EXPERIENCIA', idSede: '024', sede: 'SC PASOANCHO', idCcosto: '200207', ccosto: 'CAJAS Y SERVICIO AL CLIENTE', genero: 'F', tallas: { superior: 'M', inferior: '10', calzado: '37' }, usuarioCliente: true },
  { cedula: '94551234', nombre: 'TORRES PEÑA JHON FREDY', idCargo: '111', cargo: 'AUXILIAR DE PROTEINAS JUNIOR', idSede: '006', sede: 'SC LA PRIMERA', idCcosto: '200303', ccosto: 'CARNES ROJAS', genero: 'M', tallas: { overol: 'L', inferior: '34', calzado: '41' }, usuarioCliente: true },
  { cedula: '1112778899', nombre: 'MOSQUERA VALENCIA YURANI', idCargo: '135', cargo: 'PANADERO', idSede: '019', sede: 'SC CENTENARIO', idCcosto: '200406', ccosto: 'PANADERIA Y RESTAURANTE', genero: 'F', tallas: { superior: 'L', inferior: '12', calzado: '38' }, usuarioCliente: false },
  { cedula: '16788990', nombre: 'RAMIREZ CASTRO LUIS EDUARDO', idCargo: '187', cargo: 'ASESOR DE EXPERIENCIA', idSede: '015', sede: 'SC ZARZAL', idCcosto: '200203', ccosto: 'SURTIDO', genero: 'M', tallas: { superior: 'XL', inferior: '36', calzado: '42' }, usuarioCliente: true },
  { cedula: '1006443210', nombre: 'OSPINA MURILLO KAREN DAYANA', idCargo: '187', cargo: 'ASESOR DE EXPERIENCIA', idSede: '018', sede: 'SC PANCE', idCcosto: '200207', ccosto: 'CAJAS Y SERVICIO AL CLIENTE', genero: 'F', tallas: { superior: 'S', inferior: '8', calzado: '36' }, usuarioCliente: true },
  { cedula: '1130665544', nombre: 'CAICEDO LOZANO ANDRES FELIPE', idCargo: '112', cargo: 'COORDINADOR DE PROTEINAS JUNIOR', idSede: '901', sede: 'SEDE ADMINISTRATIVA', idCcosto: '200303', ccosto: 'CARNES ROJAS', genero: 'M', tallas: { superior: 'L', inferior: '32', calzado: '40' }, usuarioCliente: true, entregas: [{ fecha: '2026-04-15', origen: 'Entrega masiva abril', prendas: 'BOTA CUERO INDSTR CBLLERO NGRA PUNT 40' }] },
  { cedula: '31998877', nombre: 'ARANGO BETANCUR MARIA CRISTINA', idCargo: '308', cargo: 'SUPERVISOR CINEMA', idSede: '502', sede: 'CC SANTIAGO PLAZA CARTAGO', idCcosto: '202001', ccosto: 'ADMINISTRACION CINEMAS', genero: 'F', tallas: { superior: 'S', inferior: '10', calzado: '37' }, usuarioCliente: false },
  { cedula: '1059887766', nombre: 'HURTADO RIASCOS BRAYAN STIVEN', idCargo: '187', cargo: 'ASESOR DE EXPERIENCIA', idSede: '303', sede: 'SC CEDI YUMBO', idCcosto: '200204', ccosto: 'BODEGA', genero: 'M', tallas: { superior: 'M', inferior: '30', calzado: '40' }, usuarioCliente: true },
];

/** Fecha ISO de hace n días (para que el ejemplo tenga solicitudes viejas y nuevas). */
const haceDias = (n, hora = 9) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(hora, 15, 0, 0); return d.toISOString(); };
const enDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/** Arma la carpeta de ejemplo. modo: normal | peor | vacio | uno */
async function carpetaDeEjemplo(modo, usuario) {
  const raiz = new CarpetaMemoria('Dotacion (ejemplo)');
  await prepararEstructura(raiz);
  if (modo === 'vacio') return raiz;

  const quien = (i) => GENTE_EJEMPLO[i];
  const per = (i) => { const p = quien(i); return { cedula: p.cedula, nombre: p.nombre, cargo: p.cargo, sede: p.sede, ccosto: p.ccosto, correo: `colaborador${i + 1}@ejemplo.com` }; };
  const bit = (fecha, accion) => ({ fecha, usuario: 'Gestora de ejemplo', accion });

  /* --- Personas (lo que hoy es el maestro + las tallas de la encuesta DOTACIÓN) --- */
  const personas = await subcarpeta(raiz, C.personas);
  for (const p of GENTE_EJEMPLO) {
    await escribirJson(personas, archivoPersona(p.cedula), {
      version: 1, rev: 1, cedula: p.cedula, nombre: p.nombre, idCargo: p.idCargo, cargo: p.cargo, idSede: p.idSede, sede: p.sede,
      idCcosto: p.idCcosto, ccosto: p.ccosto, activo: true, fechaIngreso: '2025-03-10', correo: `colaborador${GENTE_EJEMPLO.indexOf(p) + 1}@ejemplo.com`,
      genero: p.genero, tallas: p.tallas, usuarioCliente: p.usuarioCliente, entregas: p.entregas || [], historialTallas: [],
    });
  }

  /* --- Fuentes: tallas válidas y el cálculo del pedido (hoy: Compra_vs_Existencias) --- */
  const fuentes = await subcarpeta(raiz, C.fuentes);
  await escribirJson(fuentes, 'tallas_validas.json', TALLAS_EJEMPLO);
  // Catálogo y existencias REALES (prendas, tallas, reglas por cargo; no hay datos de personas)
  // Unas fotos de muestra en las prendas más comunes, para ver cómo se ven en el catálogo
  const catEjemplo = JSON.parse(JSON.stringify(window.CATALOGO_EJEMPLO));
  const carpetaFotos = await subcarpeta(fuentes, 'Fotos');
  const conFoto = catEjemplo.prendas.filter((p) => p.activa && /^(Camibuso|Jean|Botas|Gorra|Overol|Delantal)$/i.test(p.nombre)).slice(0, 10);
  for (const p of conFoto) {
    await escribir(carpetaFotos, `${p.cod}.jpg`, await fotoDeEjemplo(p.nombre, p.nombre === 'Jean' ? '#2B4C7E' : p.nombre === 'Botas' ? '#4A3426' : '#1C5A2A'));
    p.foto = { archivo: `${p.cod}.jpg`, fecha: haceDias(5) };
  }
  await escribirJson(fuentes, ARCHIVO_CATALOGO, { ...catEjemplo, rev: 1 });
  await escribirJson(fuentes, ARCHIVO_EXISTENCIAS, window.EXISTENCIAS_EJEMPLO);
  await escribirJson(fuentes, 'pedido.json', {
    calculado: haceDias(1), origen: 'EXCEL_DE_DOTACION · Compra_vs_Existencias',
    filas: [
      ['0029017', 'DOTA.BATOLA DONA LUPE AZUL', 'Azul', 'M', 2, 0],
      ['0029017', 'DOTA.BATOLA DONA LUPE AZUL', 'Azul', 'XL', 2, 0],
      ['0029044', 'DOTA.CAMIBUSO DAMA TIPO POLO', 'Blanco', 'S', 46, 20],
      ['0029044', 'DOTA.CAMIBUSO DAMA TIPO POLO', 'Blanco', 'M', 88, 31],
      ['0029044', 'DOTA.CAMIBUSO DAMA TIPO POLO', 'Blanco', 'L', 61, 64],
      ['0029043', 'DOTA.CAMIBUSO CABALLERO TIPO POLO', 'Blanco', 'L', 52, 18],
      ['0029043', 'DOTA.CAMIBUSO CABALLERO TIPO POLO', 'Blanco', 'XL', 40, 9],
      ['0029052', 'DOTA.JEAN DAMA CLASICO CANAVERAL CLARO', 'Azul', '10', 70, 22],
      ['0029052', 'DOTA.JEAN DAMA CLASICO CANAVERAL CLARO', 'Azul', '12', 55, 60],
      ['0029051', 'DOTA.JEAN CABALLERO CLASICO CNVERL CLARO', 'Azul', '34', 39, 12],
      ['0029034', 'DOTA.BOTA CUERO INDSTR CBLLERO NGRA PUNT', 'Negro', '41', 25, 30],
      ['0029035', 'DOTA.BOTA CUERO INDUSTRIA NGRA DAMA PUNT', 'Negro', '37', 33, 8],
      ['0029063', 'DOTA.OVEROL CARNES BLANCO CANAVERAL', 'Blanco', 'L', 14, 3],
    ].map(([cod, prenda, color, talla, necesita, existencia]) => ({ cod, prenda, color, talla, necesita, existencia })),
  });

  /* --- Solicitudes ya procesadas --- */
  const solicitudes = await subcarpeta(raiz, C.solicitudes);
  const it = (prenda, talla, cant = 1, extra = {}) => ({ prenda, talla, cant, ...extra });
  const lista = [
    { id: 'CT-0001', proceso: 'cambio', subtipo: 'Cambio de talla', persona: per(0), dias: 4,
      items: [it('DOTA.CAMIBUSO DAMA TIPO POLO', 'L', 2, { tallaActual: 'M' })], adjuntos: ['etiqueta_camibuso.jpg'], datos: { observacion: 'Me queda muy apretada' } },
    { id: 'CT-0002', proceso: 'cambio', subtipo: 'Deterioro', persona: per(1), dias: 2,
      items: [it('DOTA.OVEROL CARNES BLANCO CANAVERAL', 'L', 1), it('DOTA.BOTA PLASTICA INDUSTRIAL BLNCA PUNT', '41', 1)], adjuntos: ['overol_roto.jpg'], datos: {} },
    { id: 'CO-0001', proceso: 'compra', subtipo: 'Compra', persona: per(2), dias: 1,
      items: [it('DOTA.CAMISA CHEF PANADERIA MANGA CORTA', 'L', 2), it('DOTA.PANTALON CABALLERO PANADERIA', '32', 1)], adjuntos: ['autorizacion_descuento.pdf'], datos: {} },
    { id: 'SS-0001', proceso: 'sst_sga', subtipo: 'SST', persona: per(5), dias: 0,
      items: [it('DOTA.BOTA CUERO INDSTR CBLLERO NGRA PUNT', '40', 1)], adjuntos: ['bota_desgastada.jpg'], datos: { recibioAntes: 'SI' } },
    { id: 'CT-0003', proceso: 'cambio', subtipo: 'Cambio de talla', persona: per(3), dias: 6, estado: 'aprobada',
      items: [it('DOTA.JEAN CABALLERO CLASICO CNVERL CLARO', '38', 2, { tallaActual: '36' })], adjuntos: ['etiqueta_jean.jpg'], datos: {} },
    { id: 'CO-0002', proceso: 'compra', subtipo: 'Compra', persona: per(6), dias: 9, estado: 'citada', cita: { tipo: 'envio_sede', fecha: enDias(2) },
      items: [it('DOTA.BLUSA OFICINA', 'S', 1)], adjuntos: ['autorizacion_descuento.pdf'], datos: {}, correo: ['envio_sede', 'Enviados'] },
    { id: 'CT-0004', proceso: 'cambio', subtipo: 'Cambio de talla', persona: per(4), dias: 12, estado: 'rechazada',
      rechazo: { motivo: CONFIG.motivosRechazo[4], detalle: '' }, items: [it('DOTA.JEAN DAMA CLASICO CANAVERAL CLARO', '6', 1, { tallaActual: '8' })], adjuntos: ['etiqueta.jpg'], datos: {}, correo: ['rechazo', 'Enviados'] },
    { id: 'SS-0002', proceso: 'sst_sga', subtipo: 'SGA', persona: per(1), dias: 15, estado: 'entregada', cita: { tipo: 'citacion_presencial', fecha: enDias(-8) },
      items: [it('DOTA.COFIA CARNES BLANCA', 'U', 2)], adjuntos: ['cofia.jpg'], datos: { recibioAntes: 'NO' }, correo: ['citacion_presencial', 'Enviados'] },
  ];
  const usar = modo === 'uno' ? lista.slice(0, 1) : lista;
  for (const s of usar) {
    const recibida = haceDias(s.dias, 8 + (s.dias % 5));
    const sol = {
      version: 1, rev: 1, id: s.id, proceso: s.proceso, subtipo: s.subtipo, persona: s.persona, items: s.items, datos: s.datos,
      adjuntos: s.adjuntos, estado: s.estado || 'recibida', fechas: { recibida }, correos: [], bitacora: [bit(recibida, 'Procesó la solicitud')],
    };
    if (['aprobada', 'citada', 'entregada'].includes(sol.estado)) { sol.fechas.aprobada = haceDias(Math.max(0, s.dias - 1)); sol.bitacora.push(bit(sol.fechas.aprobada, 'Aprobó la solicitud')); }
    if (s.cita) { sol.cita = s.cita; sol.fechas.citada = haceDias(Math.max(0, s.dias - 1), 15); sol.bitacora.push(bit(sol.fechas.citada, `Citó: ${TIPOS_CORREO[s.cita.tipo]} el ${fechaLarga(s.cita.fecha)}`)); }
    if (sol.estado === 'entregada') { sol.fechas.entregada = haceDias(8, 11); sol.bitacora.push(bit(sol.fechas.entregada, 'Marcó la dotación como entregada')); }
    if (s.rechazo) { sol.rechazo = s.rechazo; sol.fechas.rechazada = haceDias(s.dias - 2); sol.bitacora.push(bit(sol.fechas.rechazada, `Rechazó: ${s.rechazo.motivo}`)); }
    if (s.correo) {
      const correo = registrarCorreo(sol, s.correo[0], 'Gestora de ejemplo');
      await escribirJson(await subcarpeta(await subcarpeta(raiz, C.correos), s.correo[1]), `${correo.id}.json`, { ...correo, estado: 'enviado', enviado: sol.fechas.citada || sol.fechas.rechazada });
    }
    await escribirJson(solicitudes, archivoSolicitud(sol), sol);
    await adjuntosDeEjemplo(raiz, sol.id, sol.adjuntos);
  }
  // La entrega de SS-0002 ya está en el historial de la persona
  if (modo !== 'uno') {
    const p = await leerJson(personas, archivoPersona(GENTE_EJEMPLO[1].cedula));
    p.entregas.push({ fecha: haceDias(8, 11), origen: 'SS-0002', prendas: 'COFIA CARNES BLANCA U (2)' });
    await escribirJson(personas, archivoPersona(p.cedula), p);
  }

  /* --- Novedades ya procesadas --- */
  const novedades = await subcarpeta(raiz, C.novedades);
  const novs = [
    { id: 'NV-0001', tipo: 'sobrante', sede: 'SC PASOANCHO', prenda: { codigo: '0029044', nombre: 'DOTA.CAMIBUSO DAMA TIPO POLO' }, color: 'Blanco', talla: 'M', cantidad: 2, dias: 3, adjuntos: ['sobrante_camibuso.jpg'] },
    { id: 'NV-0006', tipo: 'rotulo', sede: 'SC PALMITEX', prenda: { codigo: '0029044', nombre: 'DOTA.CAMIBUSO DAMA TIPO POLO' }, colaborador: { cedula: GENTE_EJEMPLO[0].cedula, nombre: GENTE_EJEMPLO[0].nombre }, detalle: { error: 'Error de color', colorLlego: 'Azul', colorReq: 'Blanco' }, dias: 0, adjuntos: ['rotulo_color.jpg', 'prenda_color.jpg'] },
    { id: 'NV-0002', tipo: 'faltante', sede: 'SC LA PRIMERA', prenda: { codigo: '0029063', nombre: 'DOTA.OVEROL CARNES BLANCO CANAVERAL' }, talla: 'L', cantidad: 1, colaborador: { cedula: GENTE_EJEMPLO[1].cedula, nombre: GENTE_EJEMPLO[1].nombre }, dias: 2 },
    { id: 'NV-0003', tipo: 'rotulo', sede: 'SC ZARZAL', prenda: { codigo: '0029051', nombre: 'DOTA.JEAN CABALLERO CLASICO CNVERL CLARO' }, colaborador: { cedula: GENTE_EJEMPLO[3].cedula, nombre: GENTE_EJEMPLO[3].nombre }, detalle: { error: 'Error de talla', tallaLlego: '32', tallaReq: '36' }, dias: 1, adjuntos: ['rotulo_talla.jpg'] },
    { id: 'NV-0004', tipo: 'cargo', sede: 'SC CEDI YUMBO', prenda: { codigo: '0029043', nombre: 'DOTA.CAMIBUSO CABALLERO TIPO POLO' }, colaborador: { cedula: GENTE_EJEMPLO[7].cedula, nombre: GENTE_EJEMPLO[7].nombre }, detalle: { cargoActual: 'AUXILIAR DE BODEGA', cargoVino: 'ASESOR DE EXPERIENCIA' }, dias: 5, estado: 'proveedor' },
    { id: 'NV-0005', tipo: 'rotulo', sede: 'SC PANCE', prenda: { codigo: '0029052', nombre: 'DOTA.JEAN DAMA CLASICO CANAVERAL CLARO' }, colaborador: { cedula: GENTE_EJEMPLO[4].cedula, nombre: GENTE_EJEMPLO[4].nombre }, detalle: { error: 'Calidad', observacion: 'Costura abierta en la pierna' }, dias: 7, estado: 'resuelta' },
  ];
  for (const n of (modo === 'uno' ? novs.slice(0, 1) : novs)) {
    const recibida = haceDias(n.dias, 10);
    await escribirJson(novedades, `${n.id}.json`, {
      version: 1, rev: 1, id: n.id, tipo: n.tipo, sede: n.sede, reporta: `Servicio al Cliente ${nombreBonito(n.sede.replace(/^SC |^CC /, ''))}`,
      prenda: n.prenda, color: n.color || '', talla: n.talla || '', cantidad: n.cantidad || 1, colaborador: n.colaborador || null,
      detalle: n.detalle || {}, adjuntos: n.adjuntos || [], estado: n.estado || 'sin_revisar', fechas: { recibida }, bitacora: [bit(recibida, 'Procesó la novedad')],
    });
    await adjuntosDeEjemplo(raiz, n.id, n.adjuntos);
  }

  /* --- Recibidos: lo que acaba de mandar la app de solicitud (sin procesar) --- */
  const recibidos = await subcarpeta(raiz, C.recibidos);
  if (modo !== 'uno') {
    await escribirJson(recibidos, 'solicitud_cambio_1144001122_20261202.json', {
      version: 1, tipo: 'solicitud', proceso: 'cambio', subtipo: 'Cambio de talla', enviado: haceDias(0, 8), persona: per(0),
      items: [it('DOTA.JEAN DAMA CLASICO CANAVERAL CLARO', '12', 2, { tallaActual: '10' })], adjuntos: ['etiqueta_jean_1144001122.jpg'], datos: {},
    });
    await escribir(await subcarpeta(recibidos, C.adjuntos), 'etiqueta_jean_1144001122.jpg', await fotoDeEjemplo('etiqueta del jean'));
    await escribirJson(recibidos, 'novedad_sobrante_PANCE_20261202.json', {
      version: 1, tipo: 'novedad', novedad: 'sobrante', enviado: haceDias(0, 9), sede: 'SC PANCE', reporta: 'Servicio al Cliente Pance',
      prenda: { codigo: '0029035', nombre: 'DOTA.BOTA CUERO INDUSTRIA NGRA DAMA PUNT' }, color: 'Negro', talla: '37', cantidad: 1,
    });
  }

  /* --- PEOR CASO: lo difícil que tiene que aguantar el panel --- */
  /* --- Una cuenta de ejemplo en Facturas (de la compra citada de Arango Betancur) --- */
  if (modo !== 'uno') await escribir(await subcarpeta(raiz, C.facturas), `${GENTE_EJEMPLO[6].cedula}-FVC-981.pdf`,
    pdfDeEjemplo(`Factura Electronica de Venta No: 901V981  Cliente ${GENTE_EJEMPLO[6].cedula}  SUBTOTAL $109,104  TOTAL A PAGAR $129,834`));
  // Otra cuenta de ejemplo para CO-0001 (la compra por decidir), así el flujo completo se puede probar con las dos compras
  if (modo !== 'uno') await escribir(await subcarpeta(raiz, C.facturas), `${GENTE_EJEMPLO[2].cedula}-FVC-982.pdf`,
    pdfDeEjemplo(`Factura Electronica de Venta No: 901V982  Cliente ${GENTE_EJEMPLO[2].cedula}  SUBTOTAL $98,000  TOTAL A PAGAR $116,620`));

  /* --- Entrega masiva: ~160 personas inventadas y una ronda a medio entregar --- */
  if (modo !== 'uno') await ejemploEntregaMasiva(raiz, usuario);

  if (modo === 'peor') {
    const largo = { cedula: '1000000001', nombre: 'DE LA CRUZ VILLAQUIRAN MARIA DE LOS ANGELES DEL PILAR', cargo: 'AUXILIAR DE ASEO Y MANTENIMIENTO DE INSTALACIONES', sede: 'SC VILLAGORGONA 20 DE JULIO', ccosto: 'ASEO Y MANTENIMIENTO', correo: 'correo.muy.largo.de.ejemplo.para.probar@ejemplo.com' };
    await escribirJson(solicitudes, 'CT-0005.json', {
      version: 1, rev: 1, id: 'CT-0005', proceso: 'cambio', subtipo: 'Deterioro', persona: largo, estado: 'recibida', fechas: { recibida: haceDias(11) },
      items: [it('DOTA.CAMIBUSO DAMA TIPO POLO', '7XL', 3), it('DOTA.BOTA CUERO INDUSTRIA NGRA DAMA PUNT', '37', 2), it('DOTA.PRENDA QUE NO ESTA EN EL CATALOGO', 'M', 1)],
      adjuntos: [], datos: { observacion: 'Texto muy largo de observación '.repeat(8) }, correos: [], bitacora: [bit(haceDias(11), 'Procesó la solicitud')],
    });
    await escribir(recibidos, 'archivo_raro.txt', 'esto no es de la app');
    await escribir(recibidos, 'solicitud_danada.json', '{ "tipo": "solicitud", "persona": ');
    await escribir(recibidos, 'solicitud_sin_cedula.json', JSON.stringify({ version: 1, tipo: 'solicitud', proceso: 'compra', persona: { nombre: 'SIN CEDULA' }, items: [] }));
    // Un correo que Power Automate no pudo enviar
    const s = await leerJson(solicitudes, 'CT-0003.json');
    s.estado = 'citada'; s.cita = { tipo: 'citacion_presencial', fecha: enDias(1) }; s.fechas.citada = haceDias(1);
    const correo = registrarCorreo(s, 'citacion_presencial', 'Gestora de ejemplo');
    await escribirJson(await subcarpeta(await subcarpeta(raiz, C.correos), 'Errores'), `${correo.id}.json`, { ...correo, error: 'The specified mailbox was not found' });
    await escribirJson(solicitudes, 'CT-0003.json', s);
  }
  return raiz;
}

/* ==========================================================================
   9. PANTALLAS
   ========================================================================== */

/** Íconos dibujados a mano (los mismos del panel de Gestión Humana + prenda y camión). */
const Icono = ({ nombre, tamano = 20 }) => {
  const trazos = {
    bandeja: <><path d="M3 12h4l2 3h6l2-3h4" /><path d="M5 5h14l2 7v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z" /></>,
    personas: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 19c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5" /><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c1.8.7 3 2.3 3.5 4.6" /></>,
    archivo: <><path d="M6 3h8l5 5v13H6z" /><path d="M14 3v5h5" /></>,
    paquete: <><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></>,
    alerta: <><path d="M12 4 2.5 20h19z" /><path d="M12 10v4M12 17v.5" /></>,
    ajustes: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>,
    carpeta: <><path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" /></>,
    recargar: <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>,
    cerrar: <><path d="M6 6l12 12M18 6 6 18" /></>,
    listo: <><path d="M5 12.5l4.5 4.5L19 7" /></>,
    cargando: <><path d="M12 3a9 9 0 1 0 9 9" /></>,
    casa: <><path d="M3 11 12 3l9 8" /><path d="M5 10v10h5v-6h4v6h5V10" /></>,
    prenda: <><path d="M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z" /></>,
    camion: <><path d="M2 6h11v10H2zM13 9h4l4 4v3h-8z" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
    lista: <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>,
  };
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{trazos[nombre]}</svg>
  );
};

/** Cerrar hojas y diálogos con la tecla Escape (igual que el panel de Gestión Humana). */
function useCerrarConEscape(alCerrar, activo = true) {
  useEffect(() => {
    if (!activo) return undefined;
    const alTeclear = (ev) => { if (ev.key === 'Escape') { ev.stopImmediatePropagation(); alCerrar(); } };
    window.addEventListener('keydown', alTeclear, true);
    return () => window.removeEventListener('keydown', alTeclear, true);
  }, [alCerrar, activo]);
}

/* ---------- Arranque: elegir carpeta y escribir quién usa el panel ---------- */
function PantallaArranque({ onCarpeta, onEjemplo, carpetaRecordada, onReabrir, error }) {
  const [usuario, setUsuario] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { recuperar('usuario').then((u) => u && setUsuario(u)); }, []);

  async function elegir() {
    if (!usuario.trim()) return;
    setOcupado(true);
    try {
      const carpeta = await window.showDirectoryPicker({ id: 'dotacion', mode: 'readwrite' });
      await onCarpeta(carpeta, usuario.trim());
    } catch (e) {
      if (e.name !== 'AbortError') onCarpeta(null, usuario.trim(), e);
    } finally { setOcupado(false); }
  }

  return (
    <main className="inicio">
      <section className="portada">
        <img className="logo" src={LOGO} alt="Supertiendas Cañaveral" />
        <h1>Panel de dotación</h1>
        <p>Compra, SST/SGA, cambio de talla y novedades de las sedes, en un solo lugar. Decides con botones y todo queda conectado.</p>
      </section>

      {carpetaRecordada ? (
        <section className="grupo">
          <h3 className="grupo-titulo">Seguir donde ibas</h3>
          <button className="boton boton-principal boton-grande" onClick={onReabrir}><Icono nombre="carpeta" /> Abrir “{carpetaRecordada}”</button>
          <p className="grupo-pie">Por seguridad, el navegador pide permiso cada vez que se abre el panel.</p>
          <div style={{ textAlign: 'center', marginTop: 10 }}>
            <button className="boton boton-texto" onClick={() => onReabrir('otra')}>Usar otra carpeta</button>
          </div>
        </section>
      ) : (
        <>
          <section className="grupo">
            <h3 className="grupo-titulo">Para empezar</h3>
            <ol className="pasos-arranque tarjeta">
              <li><span aria-hidden="true" /><span>Abre la carpeta <strong>Dotacion</strong> de OneDrive en este computador y verifica que esté sincronizada.</span></li>
              <li><span aria-hidden="true" /><span>Escribe tu nombre: queda en la bitácora de cada cosa que hagas.</span></li>
              <li><span aria-hidden="true" /><span>Toca <strong>Elegir carpeta</strong>, busca “Dotacion” y acepta el permiso para ver y editar.</span></li>
            </ol>
          </section>
          <section className="grupo">
            <h3 className="grupo-titulo">Quién usa el panel</h3>
            <div className="tarjeta fila-campo">
              <label htmlFor="usuario">Tu nombre</label>
              <input id="usuario" value={usuario} maxLength={60} autoComplete="name" onChange={(e) => setUsuario(e.target.value)} placeholder="Ej. Natalia Restrepo" />
            </div>
          </section>
          {puedeAbrirCarpetas ? (
            <button className="boton boton-principal boton-grande" disabled={!usuario.trim() || ocupado} onClick={elegir}><Icono nombre="carpeta" /> Elegir carpeta</button>
          ) : (
            <div className="alerta aviso">Este navegador no puede abrir carpetas. Abre el panel en <strong>Chrome</strong> o <strong>Edge</strong> desde un computador.</div>
          )}
        </>
      )}
      {error && <div className="alerta error">{error}</div>}
      <p className="nota">
        ¿Solo quieres conocerlo?{' '}
        <button className="boton boton-texto" style={{ padding: 0, minHeight: 0, fontSize: 13 }} onClick={() => onEjemplo(usuario.trim() || 'Gestora de ejemplo')}>Abrir carpeta de ejemplo</button>{' '}(no toca tu computador).
      </p>

      <section className="grupo" style={{ marginTop: 32 }}>
        <h3 className="grupo-titulo">Carpetas que usa el panel</h3>
        <div className="tarjeta">
          <div className="arbol-fila"><Icono nombre="carpeta" /> Dotacion</div>
          <div className="arbol-fila sangria"><Icono nombre="bandeja" /> Recibidos <small>lo que manda la app de solicitud</small></div>
          <div className="arbol-fila sangria"><Icono nombre="prenda" /> Solicitudes <small>compra, SST/SGA y cambio de talla</small></div>
          <div className="arbol-fila sangria"><Icono nombre="alerta" /> Novedades <small>lo que reportan las sedes</small></div>
          <div className="arbol-fila sangria"><Icono nombre="personas" /> Personas <small>tallas e historial de cada uno</small></div>
          <div className="arbol-fila sangria"><Icono nombre="lista" /> Fuentes <small>catálogos y cálculo del pedido</small></div>
          <div className="arbol-fila sangria"><Icono nombre="archivo" /> Correos <small>los envía Power Automate</small></div>
        </div>
      </section>
    </main>
  );
}

/* ---------- Barra lateral ---------- */
function BarraLateral({ vista, setVista, cifras, usuario, carpeta, esEjemplo, onCambiarUsuario, onSalir }) {
  const Item = ({ id, icono, texto, cifra, pronto }) => (
    <button className="menu-item" aria-current={vista === id ? 'page' : undefined} disabled={pronto} onClick={() => setVista(id)}>
      <Icono nombre={icono} /><span className="etiqueta">{texto}</span>
      {pronto ? <span className="pronto">{pronto}</span> : cifra > 0 && <span className="contador">{cifra > 99 ? '99+' : cifra}</span>}
    </button>
  );
  return (
    <nav className="lateral" aria-label="Menú del panel">
      <img className="logo" src={LOGO} alt="Supertiendas Cañaveral" />
      <Item id="hoy" icono="casa" texto="Hoy" cifra={0} />
      <Item id="bandeja" icono="bandeja" texto="Bandeja" cifra={cifras.bandeja} />
      <span className="menu-grupo">Solicitudes</span>
      <Item id="compra" icono="prenda" texto="Compra" cifra={cifras.porDecidir.compra} />
      <Item id="sst_sga" icono="prenda" texto="SST / SGA" cifra={cifras.porDecidir.sst_sga} />
      <Item id="cambio" icono="prenda" texto="Cambio de talla y deterioro" cifra={cifras.porDecidir.cambio} />
      <span className="menu-grupo">Gestión</span>
      <Item id="novedades" icono="alerta" texto="Novedades" cifra={cifras.novedades} />
      <Item id="pedidos" icono="camion" texto="Pedidos" cifra={0} />
      <Item id="personas" icono="personas" texto="Personas" cifra={0} />
      <Item id="entregas" icono="paquete" texto="Entrega masiva" cifra={0} />
      <Item id="catalogo" icono="lista" texto="Catálogo" cifra={0} />
      <Item id="ajustes" icono="ajustes" texto="Ajustes" cifra={0} />
      <div className="lateral-pie">
        <span>Trabajando como</span>
        <strong>{usuario}</strong>
        <button onClick={onCambiarUsuario}>Cambiar nombre</button>
        <span className="carpeta-nombre" style={{ marginTop: 8 }}>{esEjemplo ? 'Carpeta de ejemplo' : `Carpeta: ${carpeta}`}</span>
        <button onClick={onSalir}>{esEjemplo ? 'Salir del ejemplo' : 'Cambiar carpeta'}</button>
        <span className="carpeta-nombre" style={{ marginTop: 8, opacity: 0.7 }}>Versión {VERSION_PANEL}</span>
      </div>
    </nav>
  );
}

/* ---------- Ayudas para trabajar más rápido (stock, lotes, citas por día) ---------- */

/**
 * Stock en bodega de una prenda (por su nombre del ERP) y talla, sumando todos los colores.
 * Devuelve null si la prenda no está en el catálogo o no hay existencias cargadas.
 */
function crearStockDe(catalogo, existencias) {
  if (!catalogo || !existencias) return () => null;
  const codPorNombre = new Map(catalogo.prendas.map((p) => [p.nombreErp.toUpperCase(), p.cod]));
  const total = new Map();
  existencias.filas.forEach((x) => { const k = `${x.cod}|${String(x.talla).toUpperCase()}`; total.set(k, (total.get(k) || 0) + x.existencia); });
  return (prenda, talla) => {
    const cod = codPorNombre.get(String(prenda || '').trim().toUpperCase());
    if (!cod) return null;
    const t = String(talla || '').trim().toUpperCase();
    return total.get(`${cod}|${t === 'UNICA' || t === 'ÚNICA' ? 'U' : t}`) || 0;
  };
}

/** Cuántas citas hay por fecha ("2026-12-15" → 7), para no llenar un mismo día. */
function citasPorDia(solicitudes) {
  const m = {};
  solicitudes.forEach((s) => { if (s.cita && s.cita.fecha && (s.estado === 'citada' || s.estado === 'entregada')) m[s.cita.fecha] = (m[s.cita.fecha] || 0) + 1; });
  return m;
}

/**
 * Cambia y guarda UNA solicitud fuera de la ficha (lo usan las acciones en lote).
 * Mismo orden que la ficha: guarda el .json y, solo si salió bien, deja los correos para Power Automate.
 */
async function guardarCambioSolicitud(raiz, usuario, sol, modificar, accion) {
  const copia = JSON.parse(JSON.stringify(sol));
  const cola = [];
  modificar(copia, cola);
  anotar(copia, usuario, accion);
  const guardada = await guardarConRev(raiz, C.solicitudes, archivoSolicitud(copia), copia, usuario);
  const pendientes = await subcarpeta(await subcarpeta(raiz, C.correos), 'Pendientes');
  for (const correo of cola) await escribirJson(pendientes, `${correo.id}.json`, correo);
  return guardada;
}

/** Deja la entrega en el historial de la persona (si la cédula está en Personas). */
async function registrarEntregaEnPersona(raiz, usuario, sol) {
  const carpeta = await subcarpeta(raiz, C.personas);
  const p = await leerJson(carpeta, archivoPersona(sol.persona.cedula));
  if (!p) return;
  p.entregas = [...(p.entregas || []), { fecha: new Date().toISOString(), origen: sol.id, prendas: sol.items.map((i) => `${prendaCorta(i.prenda)} ${i.talla} (${i.cant || 1})`).join(', ') }];
  anotar(p, usuario, `Entrega registrada (${sol.id})`);
  await guardarConRev(raiz, C.personas, archivoPersona(p.cedula), p, usuario);
}

/* ---------- Hoy: lo primero que ve al abrir el panel ---------- */
function Hoy({ usuario, solicitudes, novedades, bandeja, estadosCorreo, catalogo, irA, onAbrir, onVerFormato }) {
  const [formatosDia, setFormatosDia] = useState(false);
  const hoy = hoyISO();
  const manana = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const citadas = solicitudes.filter((s) => s.estado === 'citada' && s.cita);
  const citasHoy = citadas.filter((s) => s.cita.fecha === hoy);
  const citasManana = citadas.filter((s) => s.cita.fecha === manana);
  const atrasadas = citadas.filter((s) => s.cita.fecha < hoy);
  const correosMalos = solicitudes.filter((s) => { const u = (s.correos || []).filter((c) => !c.reintentado).pop(); return u && (estadosCorreo[u.id] || {}).estado === 'error'; });
  const viejas = solicitudes.filter((s) => s.estado === 'recibida' && diasSolicitud(s) >= CONFIG.diasAlerta);
  const enBandeja = bandeja.filter((x) => x.analisis && x.analisis.tipo !== 'invalido').length;
  const novSin = novedades.filter((n) => n.estado === 'sin_revisar').length;
  const sinProveedor = catalogo ? catalogo.prendas.filter((p) => p.activa && !p.proveedor).length : 0;
  const reglas = catalogo ? new Set(catalogo.reglas.map((r) => r.cod)) : new Set();
  const sinRegla = catalogo ? catalogo.prendas.filter((p) => p.activa && !reglas.has(p.cod) && !/MATERN/i.test(p.nombreErp)).length : 0;
  const saludo = new Date().getHours() < 12 ? 'Buenos días' : new Date().getHours() < 19 ? 'Buenas tardes' : 'Buenas noches';
  const primerNombre = (usuario || '').split(' ')[0];

  /** Lista corta de solicitudes (máximo 6) con botón para abrir cada una. */
  const Lista = ({ titulo, lista, vacio, extra }) => (
    <section style={{ marginBottom: 20 }}>
      <h3 className="grupo-titulo">{titulo} · {lista.length}</h3>
      <div className="tarjeta">
        {!lista.length ? <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>{vacio}</p>
          : lista.slice(0, 6).map((s) => (
            <div key={s.id} className="fila fila-tocable" role="button" tabIndex={0} onClick={() => onAbrir(s)}
                 onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onAbrir(s))}>
              <div className="icono-caja"><Icono nombre="prenda" /></div>
              <div className="fila-texto">
                <span className="fila-titulo"><span className={`chip-proc p-${s.proceso}`}>{CONFIG.procesos[s.proceso].nombre}</span>{nombreBonito(s.persona.nombre)}</span>
                <span className="fila-sub">{s.id} — {s.persona.sede}{extra ? ` — ${extra(s)}` : ''}</span>
              </div>
            </div>
          ))}
        {lista.length > 6 && <p className="fila-sub" style={{ margin: 0, padding: '10px 16px' }}>y {plural(lista.length - 6, 'más', 'más')}…</p>}
      </div>
    </section>
  );

  return (
    <>
      <header className="encabezado">
        <div><h1>{saludo}{primerNombre ? `, ${primerNombre}` : ''}</h1><p>Esto es lo que tienes hoy en dotación.</p></div>
        <div className="acciones"><button className="boton boton-secundario" onClick={() => setFormatosDia(true)}><Icono nombre="archivo" tamano={18} /> Formatos del día</button></div>
      </header>
      {formatosDia && <DialogoFormatosDia solicitudes={solicitudes} onCancelar={() => setFormatosDia(false)} onVer={(l) => { setFormatosDia(false); onVerFormato(l); }} />}
      <div className="cifras">
        {Object.entries(CONFIG.procesos).map(([k, v]) => {
          const n = solicitudes.filter((s) => s.proceso === k && s.estado === 'recibida').length;
          return (
            <button key={k} className={`cifra cifra-boton ${n ? 'fuerte' : ''}`} onClick={() => irA(k)}>
              <strong>{n}</strong><span>{v.nombre}: por decidir</span>
            </button>
          );
        })}
        <button className="cifra cifra-boton" onClick={() => irA('novedades')}><strong>{novSin}</strong><span>novedades sin revisar</span></button>
        <button className="cifra cifra-boton" onClick={() => irA('bandeja')}><strong>{enBandeja}</strong><span>en la Bandeja sin procesar</span></button>
      </div>

      {(correosMalos.length > 0 || atrasadas.length > 0 || sinProveedor > 0 || sinRegla > 0) && (
        <section style={{ marginBottom: 20 }}>
          <h3 className="grupo-titulo">Para atender</h3>
          <div className="mensajes">
            {correosMalos.length > 0 && <button className="mensaje error mensaje-boton" onClick={() => onAbrir(correosMalos[0])}>{plural(correosMalos.length, 'correo no salió', 'correos no salieron')}. Ábrelo y toca Reintentar.</button>}
            {atrasadas.length > 0 && <button className="mensaje aviso mensaje-boton" onClick={() => onAbrir(atrasadas[0])}>{plural(atrasadas.length, 'entrega citada ya pasó', 'entregas citadas ya pasaron')} de fecha y no está marcada como entregada.</button>}
            {sinProveedor > 0 && <button className="mensaje aviso mensaje-boton" onClick={() => irA('catalogo')}>{plural(sinProveedor, 'prenda activa no tiene', 'prendas activas no tienen')} proveedor (no saldrán en el pedido).</button>}
            {sinRegla > 0 && <button className="mensaje aviso mensaje-boton" onClick={() => irA('catalogo')}>{plural(sinRegla, 'prenda activa no la recibe', 'prendas activas no las recibe')} ningún cargo.</button>}
          </div>
        </section>
      )}

      <div className="dos-columnas-iguales">
        <div>
          <Lista titulo="Entregas de hoy" lista={citasHoy} vacio="No hay entregas citadas para hoy." extra={(s) => (s.cita.tipo === 'envio_sede' ? 'envío a sede' : 'presencial')} />
          <Lista titulo="Entregas de mañana" lista={citasManana} vacio="No hay entregas citadas para mañana." extra={(s) => (s.cita.tipo === 'envio_sede' ? 'envío a sede' : 'presencial')} />
        </div>
        <div>
          <Lista titulo={`Llevan ${CONFIG.diasAlerta} días o más sin respuesta`} lista={viejas.sort((a, b) => diasSolicitud(b) - diasSolicitud(a))} vacio="Ninguna solicitud está atrasada." extra={(s) => `${diasSolicitud(s)} días`} />
        </div>
      </div>
    </>
  );
}

/* ---------- Diálogo para citar VARIAS solicitudes con la misma fecha ---------- */
function DialogoCitarVarias({ cantidad, citasDelDia, onCitar, onCancelar, guardando }) {
  const [cita, setCita] = useState({ tipo: 'citacion_presencial', fecha: '' });
  useCerrarConEscape(onCancelar, !guardando);
  const ya = cita.fecha ? citasDelDia[cita.fecha] || 0 : 0;
  return (
    <div className="dialogo-fondo" onClick={() => !guardando && onCancelar()}>
      <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="t-citar-varias" onClick={(e) => e.stopPropagation()}>
        <h2 id="t-citar-varias">Citar {plural(cantidad, 'solicitud', 'solicitudes')}</h2>
        <p>A cada colaborador le llega su correo con la fecha y lo que va a recibir.</p>
        <div className="segmento segmento-ancho" role="group" aria-label="Tipo de entrega" style={{ marginBottom: 12 }}>
          <button aria-pressed={cita.tipo === 'citacion_presencial'} onClick={() => setCita({ ...cita, tipo: 'citacion_presencial' })}>Presencial</button>
          <button aria-pressed={cita.tipo === 'envio_sede'} onClick={() => setCita({ ...cita, tipo: 'envio_sede' })}>Envío a su sede</button>
        </div>
        <div className="campo">
          <label htmlFor="fecha-varias">Fecha</label>
          <input id="fecha-varias" type="date" min={hoyISO()} value={cita.fecha} onChange={(e) => setCita({ ...cita, fecha: e.target.value })} />
        </div>
        {cita.fecha && <p className="fila-sub">Ese día ya hay {plural(ya, 'cita', 'citas')}; con estas quedarían {ya + cantidad}.</p>}
        <div className="acciones">
          <button className="boton boton-secundario" disabled={guardando} onClick={onCancelar}>Cancelar</button>
          <button className="boton boton-principal" disabled={guardando || !cita.fecha} onClick={() => onCitar(cita)}>{guardando ? 'Citando…' : `Citar ${cantidad} y avisar`}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Bandeja: lo que llegó a Recibidos ---------- */
function Bandeja({ items, cargando, procesando, onRecargar, onProcesar, onProcesarTodos, raiz, avisar, solicitudes = [], novedades = [] }) {
  const listos = items.filter((x) => x.analisis && x.analisis.tipo !== 'invalido');
  // Repetidas: ya existe una igual guardada, o es el mismo archivo que otro de más arriba en la Bandeja
  const repetidas = useMemo(() => {
    const vistas = clavesGuardadas(solicitudes, novedades);
    const marcadas = new Set();
    items.forEach((x) => { const k = claveDeRecibido(x.analisis); if (!k) return; if (vistas.has(k)) marcadas.add(x.nombre); else vistas.add(k); });
    return marcadas;
  }, [items, solicitudes, novedades]);
  /** Pone en Recibidos los .zip que llegaron por otro lado (correo, WhatsApp) y vuelve a revisar. */
  async function agregar(archivos) {
    const recibidos = await subcarpeta(raiz, C.recibidos);
    for (const f of archivos) await escribir(recibidos, await nombreLibre(recibidos, f.name), f);
    avisar(`${plural(archivos.length, 'archivo agregado', 'archivos agregados')} a Recibidos.`);
    onRecargar();
  }
  return (
    <>
      <header className="encabezado">
        <div>
          <h1>Bandeja</h1>
          <p>{cargando ? 'Revisando la carpeta Recibidos…'
            : items.length ? `${plural(items.length, 'archivo', 'archivos')} en Recibidos; ${plural(listos.length, 'listo', 'listos')} para procesar.`
            : 'Recibidos está al día.'}</p>
        </div>
        <div className="acciones">
          <label className="boton boton-secundario" style={{ cursor: 'pointer' }} title="Si te mandaron el .zip por correo o WhatsApp">
            Agregar .zip
            <input type="file" accept=".zip,.json" multiple style={{ display: 'none' }} disabled={procesando} onChange={(e) => { agregar([...e.target.files]); e.target.value = ''; }} />
          </label>
          <button className="boton boton-secundario" onClick={onRecargar} disabled={cargando || procesando}><Icono nombre="recargar" tamano={18} /> Actualizar</button>
          <button className="boton boton-principal" onClick={onProcesarTodos} disabled={!listos.length || procesando || cargando}>
            <Icono nombre="paquete" tamano={18} /> Procesar {listos.length > 1 ? `los ${listos.length}` : ''}
          </button>
        </div>
      </header>
      <div className="tarjeta">
        {!items.length ? (
          <div className="vacio">
            <div className="icono-caja"><Icono nombre="listo" tamano={28} /></div>
            <h3>No hay nada nuevo</h3>
            <p>Cuando alguien mande una solicitud o una sede reporte una novedad desde la app, aparecerá aquí (OneDrive puede tardar unos minutos: toca Actualizar).</p>
          </div>
        ) : items.map((item) => {
          const a = item.analisis || { tipo: 'cargando', errores: [] };
          const j = a.datos || {};
          const esSol = a.tipo === 'solicitud';
          const esTallas = a.tipo === 'tallas';
          const titulo = esSol || esTallas ? nombreBonito(j.persona.nombre) : a.tipo === 'novedad' ? `${CONFIG.tiposNovedad[j.novedad]} · ${j.sede}` : item.nombre;
          return (
            <div key={item.nombre} className="fila">
              {/* Ícono: alerta solo para inválidos y novedades; las de tallas van con el de Personas (allá quedan guardadas) */}
              <div className={`icono-caja ${a.tipo === 'invalido' ? 'malo' : esSol || esTallas ? '' : 'info'}`}><Icono nombre={a.tipo === 'invalido' ? 'alerta' : esSol ? 'prenda' : esTallas ? 'personas' : 'alerta'} /></div>
              <div className="fila-texto">
                <span className="fila-titulo">
                  {esSol && <span className={`chip-proc p-${j.proceso}`}>{CONFIG.procesos[j.proceso].nombre}{j.subtipo && j.subtipo !== CONFIG.procesos[j.proceso].nombre ? ` · ${j.subtipo}` : ''}</span>}
                  {repetidas.has(item.nombre) && <span className="chip-proc p-repetida" title="Ya llegó antes: al procesarla solo se mueve a Procesados">Repetida</span>}
                  {a.tipo === 'novedad' && <span className="chip-proc p-novedad">Novedad</span>}
                  {esTallas && <span className="chip-proc p-cambio">Tallas</span>}
                  {titulo}
                </span>
                {esSol && <span className="fila-sub"><span className="numeros">C.C. {j.persona.cedula}</span> — {j.persona.cargo} — {j.persona.sede}</span>}
                {esSol && <span className="fila-sub">{j.items.map((x) => `${prendaCorta(x.prenda)} ${x.talla}`).join(', ')}</span>}
                {esTallas && <span className="fila-sub"><span className="numeros">C.C. {j.persona.cedula}</span> — {Object.entries(j.tallas).map(([k, v]) => `${NOMBRES_TALLA[k] || k} ${v}`).join(', ')}{j.requiereMaterna ? ' — embarazo' : ''}</span>}
                {/* Error de cargo no trae prenda: se muestra el cargo actual y el que vino en la dotación */}
                {a.tipo === 'novedad' && j.novedad === 'cargo' && <span className="fila-sub">{(j.detalle && j.detalle.cargoActual) || '—'} → {(j.detalle && j.detalle.cargoVino) || '—'}</span>}
                {a.tipo === 'novedad' && j.novedad !== 'cargo' && <span className="fila-sub">{prendaCorta(j.prenda && j.prenda.nombre)} {j.talla ? `talla ${j.talla}` : ''}</span>}
                <span className="fila-pista">{item.nombre} — llegó {fechaCorta(item.fecha)}</span>
                {a.errores.length > 0 && <div className="mensajes">{a.errores.map((m, i) => <div key={i} className="mensaje error">{m}</div>)}</div>}
                {(item.identidad || []).length > 0 && <div className="mensajes">{item.identidad.map((m, i) => <div key={i} className={`mensaje ${m.tipo}`}>{m.texto}</div>)}</div>}
              </div>
              <div className="fila-lado">
                {a.tipo !== 'invalido' && a.tipo !== 'cargando' && <button className="boton boton-suave" disabled={procesando} onClick={() => onProcesar(item)}>Procesar</button>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------- Lista de UN proceso (Compra, SST/SGA o Cambio de talla y deterioro) ----------
   Cada proceso tiene su propio menú y su propia lista, porque cada uno pide
   cosas distintas. Lo que cambia entre procesos está en "lo que pide" (columna
   del medio) y en los filtros de subtipo; los estados y las pestañas son iguales. */

/** Lo que pide, contado como le sirve a cada proceso. Devuelve { linea, pista, pistaMala }. */
function resumenPorProceso(s) {
  const prendas = (fn) => s.items.map(fn).join(', ');
  if (s.proceso === 'compra') {
    // Compra: prendas con cantidad + si trae el formato de descuento por nómina
    const tieneFormato = (s.adjuntos || []).length > 0;
    return {
      linea: prendas((x) => `${prendaCorta(x.prenda)} ${x.talla} ×${x.cant || 1}`),
      pista: tieneFormato ? 'Formato de descuento adjunto' : 'Falta el formato de descuento',
      pistaMala: !tieneFormato,
    };
  }
  if (s.proceso === 'sst_sga') {
    // SST/SGA: la prenda y si ya había recibido (eso decide la cantidad y la verificación)
    const antes = s.datos && s.datos.recibioAntes;
    return {
      linea: prendas((x) => `${prendaCorta(x.prenda)} ${x.talla}`),
      pista: antes ? `¿Recibió antes?: ${antes}` : '',
      pistaMala: false,
    };
  }
  // Cambio de talla: talla que tiene → talla que pide. Deterioro: lo que se repone.
  if (s.subtipo === 'Cambio de talla') {
    return {
      linea: prendas((x) => `${prendaCorta(x.prenda)}: ${x.tallaActual || '?'} → ${x.talla}${Number(x.cant) > 1 ? ` ×${x.cant}` : ''}`),
      pista: (s.adjuntos || []).length ? '' : 'Sin foto de la etiqueta', pistaMala: !(s.adjuntos || []).length,
    };
  }
  return {
    linea: prendas((x) => `${prendaCorta(x.prenda)} ${x.talla}${Number(x.cant) > 1 ? ` ×${x.cant}` : ''}`),
    pista: (s.adjuntos || []).length ? '' : 'Sin foto del deterioro', pistaMala: !(s.adjuntos || []).length,
  };
}

function ListaProceso({ proceso, lista, onAbrir, onRecargar, cargando, estadosCorreo, onLote, citasDelDia , raiz, usuario, avisar, catalogo, onVerFormato }) {
  const conf = CONFIG.procesos[proceso];
  const [pestana, setPestana] = useState('recibida');
  const [subtipo, setSubtipo] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  // Selección para hacer varias a la vez (solo en "Por citar" y "Citadas")
  const [seleccion, setSeleccion] = useState(() => new Set());
  const [dialogoLote, setDialogoLote] = useState(false);
  const [enLote, setEnLote] = useState(false);
  const [plano, setPlano] = useState(false);   // diálogo "Plano para el ERP"
  const [formatosDia, setFormatosDia] = useState(false); // diálogo "Formatos del día"
  const [facturas, setFacturas] = useState(false);        // compras: diálogo "Facturas"
  // El plano SDO es para lo que sale de bodega sin venta: SST/SGA y Cambio de talla y deterioro (las compras se facturan)
  const llevaPlano = proceso === 'sst_sga' || proceso === 'cambio';
  const conCasillas = pestana === 'aprobada' || pestana === 'citada';
  // Al cambiar de proceso en el menú, se vuelve a la pestaña "Por decidir" sin filtros
  useEffect(() => { setPestana('recibida'); setSubtipo('todos'); setBusqueda(''); }, [proceso]);
  // Al cambiar de pestaña o de filtro se limpia la selección
  useEffect(() => { setSeleccion(new Set()); }, [proceso, pestana, subtipo]);

  const regla = PESTANAS_SOL.find(([id]) => id === pestana)[2];
  const q = paraBuscar(busqueda.trim());
  const delProceso = lista.filter((s) => s.proceso === proceso && (subtipo === 'todos' || s.subtipo === subtipo));
  const visibles = delProceso
    .filter(regla)
    .filter((s) => !q || paraBuscar(`${s.id} ${s.persona.nombre} ${s.persona.cedula} ${s.persona.sede}`).includes(q))
    .sort((a, b) => (pestana === 'cerradas' ? -1 : 1) * String(a.fechas.recibida).localeCompare(String(b.fechas.recibida)));
  const tituloMedio = proceso === 'cambio' ? 'Talla que tiene → talla que pide' : 'Lo que pide';
  const elegidas = visibles.filter((s) => seleccion.has(s.id));
  const alternar = (id) => setSeleccion((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todasMarcadas = visibles.length > 0 && elegidas.length === visibles.length;
  /** Corre una acción sobre las elegidas y limpia la selección al terminar. */
  async function lote(tipo, datos) {
    setEnLote(true);
    // Sacar formatos no cambia nada: la selección se queda para poder marcarlas entregadas después
    try { await onLote(tipo, elegidas, datos); if (tipo !== 'formatos') setSeleccion(new Set()); setDialogoLote(false); } finally { setEnLote(false); }
  }

  return (
    <>
      <header className="encabezado">
        <div>
          <h1>{conf.nombre}</h1>
          <p>{conf.descripcion}</p>
        </div>
        <div className="acciones">
          {proceso === 'compra' && <button className="boton boton-secundario" onClick={() => setFacturas(true)}><Icono nombre="archivo" tamano={18} /> Facturas</button>}
          <button className="boton boton-secundario" onClick={() => setFormatosDia(true)}><Icono nombre="archivo" tamano={18} /> Formatos del día</button>
          {llevaPlano && <button className="boton boton-secundario" onClick={() => setPlano(true)}><Icono nombre="archivo" tamano={18} /> Plano para el ERP</button>}
          <button className="boton boton-secundario" onClick={onRecargar} disabled={cargando}><Icono nombre="recargar" tamano={18} /> Actualizar</button>
        </div>
      </header>
      {facturas && <DialogoFacturas raiz={raiz} usuario={usuario} avisar={avisar} solicitudes={lista} onCancelar={() => setFacturas(false)} onListo={() => { setFacturas(false); onRecargar(); }} />}
      {formatosDia && <DialogoFormatosDia solicitudes={lista} procesoInicial={proceso} onCancelar={() => setFormatosDia(false)} onVer={(l) => { setFormatosDia(false); onVerFormato(l); }} />}
      {plano && <DialogoPlanoSdo proceso={proceso} solicitudes={lista} catalogo={catalogo} raiz={raiz} usuario={usuario} avisar={avisar}
                                 onCancelar={() => setPlano(false)} onListo={() => { setPlano(false); onRecargar(); }} />}
      <div className="pestanas" role="tablist">
        {PESTANAS_SOL.map(([id, texto, r]) => (
          <button key={id} role="tab" aria-selected={pestana === id} className={pestana === id ? 'activa' : ''} onClick={() => setPestana(id)}>
            {texto} <span className="cuenta">{delProceso.filter(r).length}</span>
          </button>
        ))}
      </div>
      <div className="filtros">
        {conf.subtipos.length > 0 && (
          <div className="chips">
            {[['todos', 'Todas'], ...conf.subtipos.map((t) => [t, t])].map(([k, t]) => (
              <button key={k} className={`chip ${subtipo === k ? 'activa' : ''}`} aria-pressed={subtipo === k} onClick={() => setSubtipo(k)}>{t}</button>
            ))}
          </div>
        )}
        <input className="buscador" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por número, nombre, cédula o sede" aria-label="Buscar solicitud" />
      </div>
      {conCasillas && elegidas.length > 0 && (
        <div className="barra-lote" role="toolbar" aria-label="Acciones con las seleccionadas">
          <strong>{plural(elegidas.length, 'seleccionada', 'seleccionadas')}</strong>
          <div style={{ flex: 1 }} />
          {pestana === 'aprobada' && <button className="boton boton-principal" disabled={enLote} onClick={() => setDialogoLote(true)}>Citar con la misma fecha</button>}
          {pestana === 'citada' && <>
            <button className="boton boton-secundario" disabled={enLote} onClick={() => lote('formatos')}><Icono nombre="archivo" tamano={18} /> Formatos en un PDF</button>
            {/* Las compras se entregan una por una: cada una lleva su factura */}
            {proceso !== 'compra' && <button className="boton boton-principal" disabled={enLote} onClick={() => lote('entregar')}>{enLote ? 'Guardando…' : 'Marcar entregadas'}</button>}
          </>}
          <button className="boton boton-texto" disabled={enLote} onClick={() => setSeleccion(new Set())}>Quitar selección</button>
        </div>
      )}
      {dialogoLote && <DialogoCitarVarias cantidad={elegidas.length} citasDelDia={citasDelDia} guardando={enLote} onCancelar={() => setDialogoLote(false)} onCitar={(cita) => lote('citar', cita)} />}
      <div className="tarjeta">
        {!visibles.length ? (
          <div className="vacio">
            <div className="icono-caja"><Icono nombre="prenda" tamano={28} /></div>
            <h3>{q ? 'Ninguna solicitud coincide' : 'Nada en esta pestaña'}</h3>
            <p>Las solicitudes de {conf.nombre.toLowerCase()} llegan por la Bandeja cuando alguien las manda desde la app.</p>
          </div>
        ) : (
          <>
            <div className={`cand sol-fila cabecera-lista ${conCasillas ? 'con-casilla' : ''}`}>
              {conCasillas && <input type="checkbox" className="casilla-fila" checked={todasMarcadas} aria-label="Seleccionar todas"
                                     onChange={() => setSeleccion(todasMarcadas ? new Set() : new Set(visibles.map((s) => s.id)))} />}
              <span>Colaborador</span><span>{tituloMedio}</span><span>Estado</span><span>Días</span><span />
            </div>
            {visibles.map((s) => {
              const dias = diasSolicitud(s);
              const cerrada = s.estado === 'entregada' || s.estado === 'rechazada';
              const ultimo = (s.correos || [])[(s.correos || []).length - 1];
              const ec = ultimo ? (estadosCorreo[ultimo.id] || { estado: 'pendiente' }).estado : null;
              const r = resumenPorProceso(s);
              return (
                <div key={s.id} className={`cand fila-tocable sol-fila ${conCasillas ? 'con-casilla' : ''} ${seleccion.has(s.id) ? 'marcada' : ''}`} role="button" tabIndex={0} onClick={() => onAbrir(s)}
                     onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onAbrir(s))}>
                  {conCasillas && <input type="checkbox" className="casilla-fila" checked={seleccion.has(s.id)} aria-label={`Seleccionar ${s.id}`}
                                         onClick={(ev) => ev.stopPropagation()} onKeyDown={(ev) => ev.stopPropagation()} onChange={() => alternar(s.id)} />}
                  <div className="fila-texto">
                    <span className="fila-titulo">{conf.subtipos.length > 0 && <span className={`chip-proc p-${s.proceso}`}>{s.subtipo}</span>}{nombreBonito(s.persona.nombre)}</span>
                    <span className="fila-sub numeros">{s.id} — C.C. {s.persona.cedula} — {s.persona.sede}</span>
                  </div>
                  <div className="fila-texto">
                    <span className="fila-sub" style={{ color: 'var(--texto)' }}>{r.linea}</span>
                    {r.pista && <span className={`fila-pista ${r.pistaMala ? 'pista-mala' : ''}`}>{r.pista}</span>}
                  </div>
                  <div className="fila-texto">
                    <span className={`etiqueta-estado c-${s.estado}`}>{CONFIG.estados[s.estado]}</span>
                    {s.cita && s.estado === 'citada' && <span className="fila-pista">{s.cita.tipo === 'envio_sede' ? 'Envío' : 'Presencial'} · {fechaLarga(s.cita.fecha)}</span>}
                    {ec && <span className={`fila-pista correo-${ec}`}>{ec === 'enviado' ? 'Correo enviado' : ec === 'error' ? 'El correo no salió' : 'Correo en espera'}</span>}
                  </div>
                  <div className={`cand-dias ${!cerrada && dias >= CONFIG.diasAlerta ? 'viejo' : ''}`}>
                    <strong>{!cerrada && dias === 0 ? 'Hoy' : dias}</strong><span>{cerrada ? 'días en total' : dias === 0 ? 'llegó' : dias === 1 ? 'día' : 'días'}</span>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}

/* ---------- Ficha de una solicitud: donde ella decide ---------- */
function FichaSolicitud({ inicial, raiz, usuario, avisar, onCambio, onCerrar, estadosCorreo, tallasValidas, solicitudes, novedades, onVerFormato, stockDe, onSiguiente, quedan }) {
  const [sol, setSol] = useState(inicial);
  const [persona, setPersona] = useState(undefined);   // undefined = cargando; null = no está en Personas
  const [guardando, setGuardando] = useState(false);
  const [dialogo, setDialogo] = useState(null);        // 'rechazar' | 'citar' | 'entregar'
  const [motivo, setMotivo] = useState(CONFIG.motivosRechazo[0]);
  const [detalle, setDetalle] = useState('');
  const [cita, setCita] = useState({ tipo: 'citacion_presencial', fecha: '' });
  const [valor, setValor] = useState(inicial.valorFactura ? String(inicial.valorFactura) : ''); // compras: valor de la factura (va en el FOR-025)
  const [descuento, setDescuento] = useState(false);    // compras: ver el formato de descuento por nómina
  useCerrarConEscape(() => (dialogo ? setDialogo(null) : onCerrar()), !guardando);

  useEffect(() => {
    (async () => setPersona(await leerJson(await subcarpeta(raiz, C.personas), archivoPersona(sol.persona.cedula))))();
  }, [sol.persona.cedula]);

  const revisiones = persona === undefined ? [] : revisarSolicitud(sol, persona, tallasValidas);
  // Stock en bodega de cada prenda pedida (null = no se sabe: la prenda no está en el catálogo)
  const stocks = sol.items.map((it) => stockDe(it.prenda, it.talla));
  if (sol.estado === 'recibida' || sol.estado === 'aprobada') {
    const sinStock = sol.items.filter((it, i) => stocks[i] !== null && stocks[i] < (Number(it.cant) || 1));
    if (sinStock.length) revisiones.push({ tipo: 'aviso', texto: `No alcanza lo que hay en bodega para: ${sinStock.map((it) => `${prendaCorta(it.prenda)} ${it.talla}`).join(', ')}. Toca esperar el pedido o citar más adelante.` });
  }
  const cambiosTalla = persona ? tallasQueCambian(sol, persona) : [];
  const hayErrores = revisiones.some((r) => r.tipo === 'error');
  // Historial: las otras solicitudes y novedades de la misma cédula (hoy se busca en el ERP)
  const otras = solicitudes.filter((x) => x.persona.cedula === sol.persona.cedula && x.id !== sol.id);
  const susNovedades = novedades.filter((n) => n.colaborador && n.colaborador.cedula === sol.persona.cedula);

  /**
   * Cambia la solicitud y la guarda. Los correos que se metan en "cola" se dejan
   * para Power Automate SOLO si el guardado salió bien. "alGuardar" corre después
   * (por ejemplo, actualizar las tallas de la persona).
   */
  async function cambiar(modificar, accion, alGuardar) {
    if (guardando) return null;
    setGuardando(true);
    try {
      const copia = JSON.parse(JSON.stringify(sol));
      const cola = [];
      modificar(copia, cola);
      anotar(copia, usuario, accion);
      const guardada = await guardarConRev(raiz, C.solicitudes, archivoSolicitud(copia), copia, usuario);
      setSol(guardada);
      const pendientes = await subcarpeta(await subcarpeta(raiz, C.correos), 'Pendientes');
      for (const correo of cola) {
        try { await escribirJson(pendientes, `${correo.id}.json`, correo); }
        catch (e) { avisar(`Se guardó, pero no se pudo dejar el correo para Power Automate: ${e.message}`, 'error'); }
      }
      if (alGuardar) await alGuardar(guardada);
      onCambio();
      return guardada;
    } catch (e) {
      console.error(e);
      avisar(e instanceof ErrorChoque ? e.message : `No se pudo guardar: ${e.message}`, 'error');
      if (e instanceof ErrorChoque) { const fresca = await leerJson(await subcarpeta(raiz, C.solicitudes), archivoSolicitud(sol)); if (fresca) setSol(fresca); }
      return null;
    } finally { setGuardando(false); }
  }

  /** Guarda la persona (tallas o entregas) con control de choques. */
  async function cambiarPersona(modificar, accion) {
    if (!persona) return;
    const copia = JSON.parse(JSON.stringify(persona));
    modificar(copia);
    anotar(copia, usuario, accion);
    setPersona(await guardarConRev(raiz, C.personas, archivoPersona(copia.cedula), copia, usuario));
  }

  async function aprobar(seguir = false) {
    const cambios = cambiosTalla;
    const r = await cambiar((x) => { x.estado = 'aprobada'; x.fechas.aprobada = new Date().toISOString(); },
      'Aprobó la solicitud',
      // CONEXIÓN: un cambio de talla aprobado actualiza las tallas guardadas de la persona
      cambios.length ? () => cambiarPersona((p) => {
        p.tallas = { ...(p.tallas || {}) };
        cambios.forEach((c) => { p.historialTallas = [...(p.historialTallas || []), { fecha: new Date().toISOString(), tipo: c.tipo, antes: c.antes, despues: c.despues, origen: sol.id }]; p.tallas[c.tipo] = c.despues; });
      }, `Tallas actualizadas por ${sol.id}: ${cambios.map((c) => `${NOMBRES_TALLA[c.tipo]} ${c.antes} → ${c.despues}`).join(', ')}`) : null);
    if (r) avisar(cambios.length ? 'Aprobada. Las tallas de la persona quedaron actualizadas para la próxima entrega.' : 'Solicitud aprobada. Ahora cítala.');
    if (r && seguir) onSiguiente();
  }
  async function rechazar(seguir = false) {
    const r = await cambiar((x, cola) => {
      x.estado = 'rechazada'; x.fechas.rechazada = new Date().toISOString();
      x.rechazo = { motivo, detalle: detalle.trim() };
      cola.push(registrarCorreo(x, 'rechazo', usuario));
    }, `Rechazó la solicitud: ${motivo}${detalle.trim() ? ` — ${detalle.trim()}` : ''}`);
    if (r) { setDialogo(null); avisar('Solicitud rechazada. Se envía el correo con el motivo.'); }
    if (r && seguir) onSiguiente();
  }
  /** Cita, o reagenda si ya estaba citada (por ejemplo, si no se presentó ese día). En los dos casos sale correo. */
  async function citar() {
    const reagenda = sol.estado === 'citada';
    const antes = sol.cita;
    const r = await cambiar((x, cola) => {
      if (reagenda) x.citasAnteriores = [...(x.citasAnteriores || []), { ...antes, cambiada: new Date().toISOString() }];
      x.estado = 'citada'; x.fechas.citada = new Date().toISOString();
      x.cita = { ...cita };
      cola.push(registrarCorreo(x, cita.tipo, usuario));
    }, reagenda ? `Reagendó: ${TIPOS_CORREO[cita.tipo]} el ${fechaLarga(cita.fecha)} (antes ${fechaLarga(antes.fecha)})` : `Citó: ${TIPOS_CORREO[cita.tipo]} el ${fechaLarga(cita.fecha)}`);
    if (r) { setDialogo(null); avisar(reagenda ? 'Reagendada. Le llega un correo nuevo con la nueva fecha.' : 'Citación lista. Se envía el correo al colaborador.'); }
  }
  /** Compras: guarda el valor de la factura y abre el formato de descuento (FOR-025) para imprimir. */
  async function verDescuento() {
    const v = Number(String(valor).replace(/\D/g, ''));
    if (v !== Number(sol.valorFactura || 0)) {
      const r = await cambiar((x) => { x.valorFactura = v; }, `Puso el valor de la factura: $${v.toLocaleString('es-CO')}`);
      if (!r) return;
    }
    setDialogo(null); setDescuento(true);
  }
  async function entregar() {
    // COMPRAS: la cuenta y la autorización completa ya están en la solicitud (sección
    // "Cuenta y autorización de descuento"); al entregar salen las dos por correo a facturación.
    const esCompra = sol.proceso === 'compra';
    const r = await cambiar((x, cola) => {
      x.estado = 'entregada'; x.fechas.entregada = new Date().toISOString();
      if (esCompra && (CONFIG.correosFactura || []).length) cola.push(registrarCorreoFactura(x, usuario));
    },
      esCompra ? `Marcó la compra como entregada (cuenta ${sol.factura.numero || sol.factura.archivo})` : 'Marcó la dotación como entregada',
      // CONEXIÓN: la entrega queda en el historial de la persona
      () => cambiarPersona((p) => {
        p.entregas = [...(p.entregas || []), { fecha: new Date().toISOString(), origen: sol.id, prendas: sol.items.map((i) => `${prendaCorta(i.prenda)} ${i.talla} (${i.cant || 1})`).join(', ') }];
      }, `Entrega registrada (${sol.id})`));
    if (r) {
      setDialogo(null);
      const sinCorreos = esCompra && !(CONFIG.correosFactura || []).length;
      avisar(sinCorreos ? 'Entregada, pero no hay correos de facturación en Ajustes: la cuenta no se envió.'
        : esCompra ? 'Entregada. La cuenta y la autorización van por correo a facturación.' : 'Entregada. Quedó en el historial de la persona.',
        sinCorreos ? 'error' : undefined);
    }
  }
  async function reintentarCorreo(co) {
    const r = await cambiar((x, cola) => {
      const viejo = (x.correos || []).find((y) => y.id === co.id);
      if (viejo) viejo.reintentado = true;
      cola.push(registrarCorreo(x, co.tipo, usuario));
    }, `Reintentó el correo "${TIPOS_CORREO[co.tipo]}"`);
    if (r) avisar('El correo quedó otra vez en espera de Power Automate.');
  }

  const p = sol.persona;
  return (
    <>
      <div className="velo" onClick={() => !guardando && onCerrar()} />
      <aside className="detalle ficha" role="dialog" aria-modal="true" aria-label={`Solicitud ${sol.id}`}>
        <div className="agarre" aria-hidden="true" />
        <div className="detalle-cabeza">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
            <div className="fila-texto">
              <h2 style={{ overflowWrap: 'anywhere' }}>{nombreBonito(p.nombre)}</h2>
              <span className="fila-sub numeros">{sol.id} — C.C. {p.cedula} — llegó {fechaCorta(sol.fechas.recibida)}</span>
              <span className="fila-sub">{p.cargo} — {p.sede}{p.ccosto ? ` — ${p.ccosto}` : ''}</span>
              {p.correo && <span className="contacto"><a href={`mailto:${p.correo}`}>{p.correo}</a></span>}
            </div>
            <button className="boton boton-texto" style={{ fontWeight: 600, fontSize: 17 }} onClick={onCerrar}>Listo</button>
          </div>
          <div className="cabeza-estado">
            <span className={`chip-proc p-${sol.proceso}`}>{CONFIG.procesos[sol.proceso].nombre}{sol.subtipo !== CONFIG.procesos[sol.proceso].nombre ? ` · ${sol.subtipo}` : ''}</span>
            <span className={`etiqueta-estado c-${sol.estado}`}>{CONFIG.estados[sol.estado]}</span>
            <div style={{ flex: 1 }} />
            {sol.estado === 'recibida' && <>
              <button className="boton boton-secundario" disabled={guardando} onClick={() => { setMotivo(CONFIG.motivosRechazo[0]); setDetalle(''); setDialogo('rechazar'); }}>Rechazar</button>
              <button className={`boton ${quedan > 0 ? 'boton-secundario' : 'boton-principal'}`} disabled={guardando || persona === undefined} onClick={() => aprobar(false)}
                      title={hayErrores ? 'Hay avisos en rojo: revísalos antes de aprobar' : undefined}>Aprobar</button>
              {quedan > 0 && <button className="boton boton-principal" disabled={guardando || persona === undefined} onClick={() => aprobar(true)}
                      title={hayErrores ? 'Hay avisos en rojo: revísalos antes de aprobar' : `Aprueba y abre la siguiente (quedan ${quedan})`}>Aprobar y siguiente →</button>}
            </>}
            {sol.estado === 'recibida' && quedan > 0 && <button className="boton boton-texto" disabled={guardando} onClick={onSiguiente} title="Dejarla para después y ver la siguiente">Saltar</button>}
            {sol.estado === 'aprobada' && <button className="boton boton-principal" disabled={guardando} onClick={() => { setCita({ tipo: 'citacion_presencial', fecha: '' }); setDialogo('citar'); }}>Citar</button>}
            {sol.proceso === 'compra' && ['aprobada', 'citada', 'entregada'].includes(sol.estado) && <button className="boton boton-secundario" onClick={() => setDialogo('descuento')}>Descuento (FOR-025)</button>}
            {sol.estado === 'citada' && <>
              <button className="boton boton-secundario" disabled={guardando} onClick={() => { setCita({ tipo: sol.cita.tipo, fecha: '' }); setDialogo('citar'); }}>Reagendar</button>
              <button className="boton boton-secundario" onClick={() => onVerFormato(sol)}><Icono nombre="archivo" tamano={18} /> Formato (PDF)</button>
              <button className="boton boton-principal" disabled={guardando} onClick={() => setDialogo('entregar')}>Ya se entregó</button>
            </>}
            {sol.estado === 'entregada' && <button className="boton boton-secundario" onClick={() => onVerFormato(sol)}><Icono nombre="archivo" tamano={18} /> Formato (PDF)</button>}
          </div>
        </div>

        <div className="detalle-cuerpo">
          {sol.estado === 'rechazada' && <div className="alerta error">Rechazada el {fechaCorta(sol.fechas.rechazada)}: <strong>{sol.rechazo.motivo}</strong>{sol.rechazo.detalle ? ` — ${sol.rechazo.detalle}` : ''}</div>}
          {sol.estado === 'citada' && <div className="alerta info">{sol.cita.tipo === 'envio_sede' ? `Se envía a ${p.sede}` : 'Recoge en la Sede Administrativa'} el <strong>{fechaLarga(sol.cita.fecha)}</strong>.</div>}
          {sol.estado === 'entregada' && <div className="alerta info">Entregada el {fechaCorta(sol.fechas.entregada)}. La solicitud está cerrada.{sol.factura && sol.factura.numero ? ` Factura ${sol.factura.numero}${sol.factura.valor ? ` por $${Number(sol.factura.valor).toLocaleString('es-CO')}` : ''}.` : ''}{sol.plano ? ` Salió en el plano SDO${sol.plano.consecutivo ? ` ${sol.plano.consecutivo}` : ''} (${fechaCorta(sol.plano.fecha)}).` : ''}</div>}

          {revisiones.length > 0 && sol.estado === 'recibida' && (
            <section>
              <h3>Revisión automática</h3>
              <div className="mensajes" style={{ marginTop: 8 }}>{revisiones.map((r, i) => <div key={i} className={`mensaje ${r.tipo}`}>{r.texto}</div>)}</div>
            </section>
          )}

          <section>
            <h3>Lo que pide</h3>
            <div className="tarjeta">
              <table className="tabla">
                <thead><tr><th>Prenda</th>{sol.proceso === 'cambio' && <th>Talla que tiene</th>}<th>Talla</th><th className="der">Cant.</th><th className="der">En bodega</th></tr></thead>
                <tbody>
                  {sol.items.map((it, i) => {
                    const v = tallaValida(it.prenda, it.talla, tallasValidas);
                    return (
                      <tr key={i}>
                        <td>{prendaCorta(it.prenda)}</td>
                        {sol.proceso === 'cambio' && <td>{it.tallaActual || '—'}</td>}
                        <td className={v === false ? 'malo' : v ? 'bien' : ''}>{it.talla} {v === false ? '· no existe' : v ? '✓' : ''}</td>
                        <td className="der">{it.cant || 1}</td>
                        <td className={`der ${stocks[i] === null ? '' : stocks[i] >= (Number(it.cant) || 1) ? 'bien' : 'malo'}`}>{stocks[i] === null ? '—' : stocks[i]}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {sol.datos && sol.datos.observacion && <p className="nota-seccion" style={{ overflowWrap: 'anywhere' }}>Observación: {sol.datos.observacion}</p>}
            {sol.datos && sol.datos.recibioAntes && <p className="nota-seccion">¿Recibió dotación antes?: {sol.datos.recibioAntes}</p>}
          </section>

          {cambiosTalla.length > 0 && sol.estado === 'recibida' && (
            <section>
              <h3>Si apruebas, cambian sus tallas</h3>
              <div className="alerta info" style={{ marginTop: 8 }}>
                {cambiosTalla.map((c) => `${NOMBRES_TALLA[c.tipo]}: ${c.antes} → ${c.despues}`).join(' · ')}. Así la próxima entrega masiva sale con la talla correcta.
              </div>
            </section>
          )}

          {sol.proceso === 'compra' && ['aprobada', 'citada', 'entregada'].includes(sol.estado) && <FacturaDeCompra sol={sol} raiz={raiz} usuario={usuario} avisar={avisar} onGuardado={(n) => { setSol(n); onCambio(); }} />}

          <section>
            <h3>{sol.proceso === 'compra' ? 'Adjuntos' : 'Fotos y adjuntos'}</h3>
            <div className="tarjeta">
              <VerAdjuntos raiz={raiz} id={sol.id} nombres={[...new Set([...(sol.adjuntos || []), ...(sol.factura ? [sol.factura.archivo, sol.factura.autorizacion].filter(Boolean) : [])])]}
                           vacio={sol.proceso === 'compra' ? 'No trae el formato de descuento.' : 'No trae foto.'} />
            </div>
          </section>

          <section>
            <h3>Su historial</h3>
            <div className="tarjeta">
              {persona && persona.tallas && (
                <div className="tallas">
                  {Object.entries(persona.tallas).map(([t, v]) => <div key={t} className="talla-caja"><small>{NOMBRES_TALLA[t] || t}</small><strong>{v}</strong></div>)}
                </div>
              )}
              {persona && (persona.entregas || []).map((e, i) => (
                <div key={`e${i}`} className="item-ficha sin-punto"><div className="fila-texto"><span className="item-titulo">Entrega · {e.origen}</span><span className="fila-sub">{fechaLarga(e.fecha)} — {e.prendas}</span></div></div>
              ))}
              {otras.map((o) => (
                <div key={o.id} className="item-ficha sin-punto"><div className="fila-texto">
                  <span className="item-titulo"><span className={`chip-proc p-${o.proceso}`}>{o.subtipo}</span>{o.id}</span>
                  <span className="fila-sub">{fechaLarga(o.fechas.recibida)} — {o.items.map((x) => `${prendaCorta(x.prenda)} ${x.talla}`).join(', ')} — {CONFIG.estados[o.estado]}</span>
                </div></div>
              ))}
              {susNovedades.map((n) => (
                <div key={n.id} className="item-ficha sin-punto"><div className="fila-texto">
                  <span className="item-titulo"><span className="chip-proc p-novedad">Novedad</span>{n.id}</span>
                  <span className="fila-sub">{fechaLarga(n.fechas.recibida)} — {CONFIG.tiposNovedad[n.tipo]} — {prendaCorta(n.prenda.nombre)}</span>
                </div></div>
              ))}
              {persona && !(persona.entregas || []).length && !otras.length && !susNovedades.length && <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>No tiene más movimientos en el panel.</p>}
            </div>
          </section>

          <section>
            <h3>Correos</h3>
            <div className="tarjeta">
              {!(sol.correos || []).length ? <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Aún no hay correos. Sale uno al citar y otro si se rechaza.</p>
                : [...sol.correos].reverse().map((co) => {
                  const e = estadosCorreo[co.id] || { estado: 'pendiente' };
                  return (
                    <div key={co.id} className="item-ficha">
                      <span className={`punto ${e.estado === 'enviado' ? 'hecho' : e.estado === 'error' ? 'malo' : ''}`} aria-hidden="true">
                        {e.estado === 'enviado' && <Icono nombre="listo" tamano={13} />}{e.estado === 'error' && <Icono nombre="cerrar" tamano={12} />}
                      </span>
                      <div className="fila-texto">
                        <span className="item-titulo">Correo “{TIPOS_CORREO[co.tipo]}”</span>
                        <span className="fila-sub">{e.estado === 'enviado' ? `Enviado${e.enviado ? ` (${fechaCorta(e.enviado)})` : ''}` : e.estado === 'error' ? `No se pudo enviar${e.error ? `: ${e.error}` : ''}` : co.reintentado ? 'Se reintentó (ver arriba)' : 'Esperando a Power Automate'}</span>
                      </div>
                      <button className="boton boton-texto" onClick={() => abrirCorreo(raiz, co.id, avisar)} title="Abrir el correo para mostrárselo al colaborador">Ver</button>
                      {e.estado === 'error' && !co.reintentado && <button className="boton boton-secundario" disabled={guardando} onClick={() => reintentarCorreo(co)}>Reintentar</button>}
                    </div>
                  );
                })}
            </div>
            <p className="nota-seccion">Los envía un flujo de Power Automate desde la carpeta Correos (uno solo para los 3 procesos).</p>
          </section>

          <section>
            <h3>Bitácora</h3>
            <ul className="bitacora" style={{ marginTop: 10 }}>
              {[...(sol.bitacora || [])].reverse().map((b, i) => <li key={i}><div>{b.accion}<span>{b.usuario}, {fechaCorta(b.fecha)}</span></div></li>)}
            </ul>
            <p className="nota-seccion" style={{ marginTop: 12 }}>Archivo: {C.solicitudes} / {archivoSolicitud(sol)}</p>
          </section>
        </div>
      </aside>

      {dialogo === 'rechazar' && (
        <div className="dialogo-fondo" onClick={() => !guardando && setDialogo(null)}>
          <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="t-rechazo" onClick={(e) => e.stopPropagation()}>
            <h2 id="t-rechazo">Rechazar la solicitud</h2>
            <p>Se cierra y le llega un correo al colaborador con el motivo.</p>
            <div className="chips" style={{ marginBottom: 10 }}>
              {CONFIG.motivosRechazo.map((m) => <button key={m} className={`chip ${motivo === m ? 'activa' : ''}`} aria-pressed={motivo === m} onClick={() => setMotivo(m)}>{m}</button>)}
            </div>
            <label className="fila-sub" htmlFor="detalle-rechazo">Detalle (opcional, lo verá el colaborador)</label>
            <textarea id="detalle-rechazo" rows={3} maxLength={400} value={detalle} onChange={(e) => setDetalle(e.target.value)} style={{ width: '100%' }} />
            <div className="acciones">
              <button className="boton boton-secundario" disabled={guardando} onClick={() => setDialogo(null)}>Cancelar</button>
              <button className={`boton ${quedan > 0 ? 'boton-secundario' : 'boton-peligro'}`} disabled={guardando || !motivo} onClick={() => rechazar(false)}>{guardando ? 'Rechazando…' : 'Rechazar y avisar'}</button>
              {quedan > 0 && <button className="boton boton-peligro" disabled={guardando || !motivo} onClick={() => rechazar(true)}>Rechazar y siguiente →</button>}
            </div>
          </div>
        </div>
      )}
      {dialogo === 'citar' && (
        <div className="dialogo-fondo" onClick={() => !guardando && setDialogo(null)}>
          <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="t-citar" onClick={(e) => e.stopPropagation()}>
            <h2 id="t-citar">{sol.estado === 'citada' ? 'Reagendar la entrega' : 'Citar la entrega'}</h2>
            <p>{sol.estado === 'citada' ? `Estaba para el ${fechaLarga(sol.cita.fecha)}. Le llega un correo nuevo con la fecha nueva.` : 'Le llega un correo al colaborador con la fecha y lo que va a recibir.'}</p>
            <div className="segmento segmento-ancho" role="group" aria-label="Tipo de entrega" style={{ marginBottom: 12 }}>
              <button aria-pressed={cita.tipo === 'citacion_presencial'} onClick={() => setCita({ ...cita, tipo: 'citacion_presencial' })}>Presencial</button>
              <button aria-pressed={cita.tipo === 'envio_sede'} onClick={() => setCita({ ...cita, tipo: 'envio_sede' })}>Envío a {p.sede}</button>
            </div>
            <div className="campo">
              <label htmlFor="fecha-cita">Fecha</label>
              <input id="fecha-cita" type="date" min={hoyISO()} value={cita.fecha} onChange={(e) => setCita({ ...cita, fecha: e.target.value })} />
            </div>
            <div className="acciones">
              <button className="boton boton-secundario" disabled={guardando} onClick={() => setDialogo(null)}>Cancelar</button>
              <button className="boton boton-principal" disabled={guardando || !cita.fecha} onClick={citar}>{guardando ? 'Guardando…' : sol.estado === 'citada' ? 'Reagendar y avisar' : 'Citar y avisar'}</button>
            </div>
          </div>
        </div>
      )}
      {dialogo === 'descuento' && (
        <div className="dialogo-fondo" onClick={() => !guardando && setDialogo(null)}>
          <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="t-desc" onClick={(e) => e.stopPropagation()}>
            <h2 id="t-desc">Autorización de descuento por nómina</h2>
            <p>Formato SC-GHU-FOR-025. Solo se llena el valor de la factura; lo demás lo llena y firma el colaborador.</p>
            <div className="campo"><label htmlFor="valor-f">Valor de la factura</label>
              <input id="valor-f" inputMode="numeric" value={valor ? Number(String(valor).replace(/\D/g, '') || 0).toLocaleString('es-CO') : ''} placeholder="Ej. 129.834"
                     onChange={(e) => setValor(e.target.value.replace(/\D/g, ''))} /></div>
            <div className="acciones">
              <button className="boton boton-secundario" disabled={guardando} onClick={() => setDialogo(null)}>Cancelar</button>
              <button className="boton boton-principal" disabled={guardando || !Number(valor)} onClick={verDescuento}>Ver formato</button>
            </div>
          </div>
        </div>
      )}
      {descuento && <HojaDescuento sol={sol} valor={sol.valorFactura || valor} onCerrar={() => setDescuento(false)} />}
      {dialogo === 'entregar' && (
        <div className="dialogo-fondo" onClick={() => !guardando && setDialogo(null)}>
          <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="t-entregar" onClick={(e) => e.stopPropagation()}>
            <h2 id="t-entregar">¿Ya se entregó?</h2>
            <p>Se cierra la solicitud y la entrega queda en el historial de {nombreBonito(p.nombre)}.</p>
            {sol.proceso === 'compra' && (
              <div className="mensajes" style={{ marginBottom: 12 }}>
                <div className={`mensaje ${sol.factura && sol.factura.archivo ? 'bien' : 'error'}`}>{sol.factura && sol.factura.archivo ? `Cuenta ${sol.factura.numero || ''} · $${Number(sol.factura.valor || 0).toLocaleString('es-CO')}` : 'Falta la cuenta (factura)'}</div>
                <div className={`mensaje ${sol.factura && sol.factura.autorizacion ? 'bien' : 'error'}`}>{sol.factura && sol.factura.autorizacion ? 'Autorización firmada completa con el monto' : 'Falta completar la autorización con el monto'}</div>
                <span className="fila-sub" style={{ fontSize: 13 }}>{(CONFIG.correosFactura || []).length ? `Las dos van por correo a ${CONFIG.correosFactura.join(', ')}.` : 'Falta poner los correos de facturación en Ajustes → Solicitudes.'}</span>
              </div>
            )}
            <div className="acciones">
              <button className="boton boton-secundario" disabled={guardando} onClick={() => setDialogo(null)}>Cancelar</button>
              <button className="boton boton-principal" disabled={guardando || (sol.proceso === 'compra' && !(sol.factura && sol.factura.archivo && sol.factura.autorizacion))} onClick={entregar}>{guardando ? 'Guardando…' : 'Sí, ya se entregó'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* @@DOCUMENTOS@@ (aquí se inserta src/documentos.jsx al construir) */

/* ---------- Novedades de las sedes ---------- */
/** Nombre corto del tipo: en "Rótulo vs. contenido" se muestra el error que marcó la sede (talla, color, calidad). */
function tipoNovedad(n) {
  return n.tipo === 'rotulo' && n.detalle && n.detalle.error ? n.detalle.error : CONFIG.tiposNovedad[n.tipo];
}
function detalleNovedad(n) {
  const d = n.detalle || {};
  if (n.tipo === 'sobrante') return `Sobró ${n.cantidad} · ${n.color || 'sin color'} · talla ${n.talla}`;
  if (n.tipo === 'faltante') return `Faltó talla ${n.talla}${n.colaborador ? ` para ${nombreBonito(n.colaborador.nombre)}` : ''}`;
  if (n.tipo === 'cargo') return `Cargo actual: ${d.cargoActual || '—'} · vino para: ${d.cargoVino || '—'}`;
  const partes = [];
  if (d.tallaLlego) partes.push(`Talla llegó ${d.tallaLlego} / pedida ${d.tallaReq}`);
  if (d.colorLlego) partes.push(`Color llegó ${d.colorLlego} / pedido ${d.colorReq}`);
  if (!partes.length) partes.push(d.error || 'Diferencia');
  if (d.observacion) partes.push(d.observacion);
  return partes.join(' · ');
}

function Novedades({ lista, onAbrir, onRecargar, cargando, raiz, usuario, avisar, catalogo }) {
  const [pestana, setPestana] = useState('sin_revisar');
  const [plano, setPlano] = useState(false);
  // "Reclamos al proveedor" junta las que tienen el reclamo pendiente, aunque ya estén resueltas
  const enPestana = (n, id) => (id === 'reclamos' ? enReclamo(n) : n.estado === id);
  const porPlano = lista.reduce((a, n) => a + (n.movimientos || []).filter((m) => m.via === 'plano' && !m.plano).length, 0);
  const visibles = lista.filter((n) => enPestana(n, pestana)).sort((a, b) => String(a.fechas.recibida).localeCompare(String(b.fechas.recibida)));
  return (
    <>
      <header className="encabezado">
        <div>
          <h1>Novedades</h1>
          <p>Lo que reportan las sedes al recibir los paquetes. Tú decides si se resuelve aquí o se le reclama al proveedor.</p>
        </div>
        <div className="acciones">
          <button className="boton boton-secundario" onClick={() => setPlano(true)} title="Reintegros y salidas que van por plano"><Icono nombre="archivo" tamano={18} /> Plano de novedades{porPlano ? ` (${porPlano})` : ''}</button>
          <button className="boton boton-secundario" onClick={onRecargar} disabled={cargando}><Icono nombre="recargar" tamano={18} /> Actualizar</button>
        </div>
      </header>
      {plano && <DialogoPlanoNovedades novedades={lista} catalogo={catalogo} raiz={raiz} usuario={usuario} avisar={avisar} onCancelar={() => setPlano(false)} onListo={() => { setPlano(false); onRecargar(); }} />}
      <div className="pestanas" role="tablist">
        {PESTANAS_NOV.map(([id, texto]) => (
          <button key={id} role="tab" aria-selected={pestana === id} className={pestana === id ? 'activa' : ''} onClick={() => setPestana(id)}>
            {texto} <span className="cuenta">{lista.filter((n) => enPestana(n, id)).length}</span>
          </button>
        ))}
      </div>
      <div className="tarjeta">
        {!visibles.length ? (
          <div className="vacio"><div className="icono-caja"><Icono nombre="listo" tamano={28} /></div><h3>Nada en esta pestaña</h3><p>Las novedades llegan por la Bandeja cuando una sede las reporta desde la app.</p></div>
        ) : visibles.map((n) => (
          <div key={n.id} className="cand fila-tocable nov-fila" role="button" tabIndex={0} onClick={() => onAbrir(n)}
               onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onAbrir(n))}>
            <div className="fila-texto">
              <span className="fila-titulo"><span className="chip-proc p-novedad">{tipoNovedad(n)}</span>{prendaCorta(n.prenda.nombre) || (n.prenda.codigo ? `Código ${n.prenda.codigo}` : 'Sin prenda')}</span>
              <span className="fila-sub">{n.id} — {n.sede} — {fechaLarga(n.fechas.recibida)}</span>
            </div>
            <div className="fila-texto"><span className="fila-sub">{detalleNovedad(n)}</span>
              <span className={`fila-pista ${(n.adjuntos || []).length ? '' : 'pista-mala'}`}>{(n.adjuntos || []).length ? plural(n.adjuntos.length, 'adjunto', 'adjuntos') : n.tipo === 'faltante' ? 'Sin formato de entrega' : 'Sin foto'}</span></div>
            <div className="fila-texto"><span className={`etiqueta-estado n-${n.estado}`}>{CONFIG.estadosNovedad[n.estado]}</span>
              {enReclamo(n) && n.estado !== 'proveedor' && <span className="fila-pista">Reclamo pendiente</span>}</div>
          </div>
        ))}
      </div>
    </>
  );
}

function FichaNovedad({ inicial, raiz, usuario, avisar, onCambio, onCerrar, catalogo }) {
  const [nov, setNov] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [nota, setNota] = useState('');
  useCerrarConEscape(onCerrar, !guardando);

  /** Guarda un cambio cualquiera de la novedad (movimientos, reclamo). Devuelve true si quedó guardado. */
  async function guardar(modificar, accion) {
    setGuardando(true);
    try {
      const copia = JSON.parse(JSON.stringify(nov));
      modificar(copia);
      anotar(copia, usuario, accion);
      setNov(await guardarConRev(raiz, C.novedades, archivoNovedad(copia), copia, usuario));
      onCambio(); avisar('Guardado.');
      return true;
    } catch (e) {
      avisar(e instanceof ErrorChoque ? e.message : `No se pudo guardar: ${e.message}`, 'error');
      return false;
    } finally { setGuardando(false); }
  }
  // Faltante: sin el formato de entrega firmado no se puede dar por resuelta
  const faltaFormato = nov.tipo === 'faltante' && !(nov.adjuntos || []).length;

  async function decidir(estado) {
    setGuardando(true);
    try {
      const copia = JSON.parse(JSON.stringify(nov));
      copia.estado = estado;
      copia.fechas[estado] = new Date().toISOString();
      if (nota.trim()) copia.nota = nota.trim();
      anotar(copia, usuario, `${CONFIG.estadosNovedad[estado]}${nota.trim() ? `: ${nota.trim()}` : ''}`);
      setNov(await guardarConRev(raiz, C.novedades, archivoNovedad(copia), copia, usuario));
      setNota('');
      onCambio();
      avisar(estado === 'proveedor' ? 'Marcada para reclamar: sale en Pedidos → Reclamos al proveedor.' : `Novedad: ${CONFIG.estadosNovedad[estado].toLowerCase()}.`);
    } catch (e) {
      avisar(e instanceof ErrorChoque ? e.message : `No se pudo guardar: ${e.message}`, 'error');
    } finally { setGuardando(false); }
  }

  return (
    <>
      <div className="velo" onClick={() => !guardando && onCerrar()} />
      <aside className="detalle ficha" role="dialog" aria-modal="true" aria-label={`Novedad ${nov.id}`}>
        <div className="agarre" aria-hidden="true" />
        <div className="detalle-cabeza">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <div className="fila-texto">
              <h2>{prendaCorta(nov.prenda.nombre) || (nov.prenda.codigo ? `Código ${nov.prenda.codigo}` : 'Sin prenda')}</h2>
              <span className="fila-sub numeros">{nov.id} — código {nov.prenda.codigo || '—'} — llegó {fechaCorta(nov.fechas.recibida)}</span>
              <span className="fila-sub">{nov.reporta} — {nov.sede}</span>
            </div>
            <button className="boton boton-texto" style={{ fontWeight: 600, fontSize: 17 }} onClick={onCerrar}>Listo</button>
          </div>
          <div className="cabeza-estado">
            <span className="chip-proc p-novedad">{tipoNovedad(nov)}</span>
            <span className={`etiqueta-estado n-${nov.estado}`}>{CONFIG.estadosNovedad[nov.estado]}</span>
          </div>
        </div>
        <div className="detalle-cuerpo">
          <section>
            <h3>Lo que reportó la sede</h3>
            <div className="tarjeta" style={{ padding: '12px 16px' }}>{detalleNovedad(nov)}</div>
            {nov.colaborador && <p className="nota-seccion">Colaborador: {nombreBonito(nov.colaborador.nombre)} — C.C. {nov.colaborador.cedula}</p>}
          </section>
          <section>
            <h3>{nov.tipo === 'faltante' ? 'Formato de entrega firmado (con la prenda faltante marcada)' : 'Fotos'}</h3>
            {faltaFormato && <div className="alerta error" style={{ marginBottom: 8 }}>Falta el formato de entrega firmado por el colaborador, con la prenda que faltó marcada o resaltada. Pídeselo a la sede.</div>}
            <div className="tarjeta"><VerAdjuntos raiz={raiz} id={nov.id} nombres={nov.adjuntos || []} vacio={nov.tipo === 'faltante' ? 'La sede no adjuntó el formato de entrega.' : 'La sede no mandó foto.'} /></div>
          </section>
          <MovimientosNovedad nov={nov} catalogo={catalogo} guardando={guardando} onGuardar={guardar} />
          <ReclamoNovedad nov={nov} guardando={guardando} onGuardar={guardar} />
          <section>
            <h3>Estado</h3>
            <div className="tarjeta" style={{ padding: '12px 16px' }}>
              <input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional): ej. se le entrega de lo que hay en bodega" style={{ width: '100%', marginBottom: 10 }} />
              <div className="acciones" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
                <button className="boton boton-secundario" disabled={guardando || nov.estado === 'aqui'} onClick={() => decidir('aqui')}>Resolver aquí</button>
                <button className="boton boton-principal" disabled={guardando || nov.estado === 'resuelta' || faltaFormato} title={faltaFormato ? 'Falta el formato de entrega firmado' : undefined} onClick={() => decidir('resuelta')}>Resuelta</button>
              </div>
            </div>
            {nov.nota && <p className="nota-seccion">Última nota: {nov.nota}</p>}
          </section>
          <section>
            <h3>Bitácora</h3>
            <ul className="bitacora" style={{ marginTop: 10 }}>
              {[...(nov.bitacora || [])].reverse().map((b, i) => <li key={i}><div>{b.accion}<span>{b.usuario}, {fechaCorta(b.fecha)}</span></div></li>)}
            </ul>
          </section>
        </div>
      </aside>
    </>
  );
}

/* ---------- Pedidos: lo que hay que pedir + reclamos al proveedor ---------- */
function Pedidos({ pedido, novedades, avisar, raiz, usuario, onCambio }) {
  // Se pide TODO lo que se necesita: la existencia de bodega es informativa (cambia entre el pedido
  // y la entrega, y el proveedor arma los paquetes personalizados). Pero el pedido es EDITABLE: en cada
  // ítem se puede usar parte de la bodega. Ej.: camibuso polo blanco L necesita 61, hay 64 en bodega,
  // se usan 20 → se piden 41. Se guarda en Fuentes/pedido.json como "usarBodega".
  const clave = (f) => `${f.cod}|${f.color}|${f.talla}`;
  const [usar, setUsar] = useState(pedido.usarBodega || {});
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { setUsar(pedido.usarBodega || {}); }, [pedido]);
  const cambio = JSON.stringify(usar) !== JSON.stringify(pedido.usarBodega || {});
  const filas = (pedido.filas || []).map((f) => {
    const necesita = Math.max(0, Number(f.necesita) || 0);
    const max = Math.min(necesita, Math.max(0, Number(f.existencia) || 0));
    const u = Math.min(Number(usar[clave(f)]) || 0, max);
    return { ...f, necesita, max, usar: u, aPedir: necesita - u };
  });
  const aPedir = filas.filter((f) => f.necesita > 0).sort((a, b) => b.necesita - a.necesita);
  const reclamos = novedades.filter(enReclamo);
  const usadas = aPedir.reduce((a, f) => a + f.usar, 0);

  /** Guarda cuánto se usa de bodega en cada ítem (Fuentes/pedido.json). */
  async function guardar() {
    setGuardando(true);
    try {
      const datos = { ...pedido, usarBodega: Object.fromEntries(Object.entries(usar).filter(([, v]) => Number(v) > 0)) };
      anotar(datos, usuario, `Ajustó el pedido: usa ${usadas} unidades de bodega`);
      datos.bitacora = (datos.bitacora || []).slice(-50);
      await guardarConRev(raiz, C.fuentes, 'pedido.json', datos, usuario);
      avisar('Pedido guardado.'); onCambio();
    } catch (e) { avisar(e.message, 'error'); } finally { setGuardando(false); }
  }
  function descargarPedido() {
    descargarTexto(`pedido_dotacion_${hoyISO()}.csv`, aCsv([['Código', 'Prenda', 'Color', 'Talla', 'Necesita', 'Existencia (informativa)', 'Usar de bodega', 'A pedir'],
      ...aPedir.filter((f) => f.aPedir > 0).map((f) => [f.cod, f.prenda, f.color, f.talla, f.necesita, f.existencia, f.usar, f.aPedir])]));
    avisar('Pedido descargado en CSV (ábrelo con Excel).');
  }
  function descargarReclamos() {
    descargarTexto(`reclamos_proveedor_${hoyISO()}.csv`, aCsv([['Novedad', 'Tipo', 'Código', 'Prenda', 'Detalle', 'Sede', 'Fecha'], ...reclamos.map((n) => [n.id, CONFIG.tiposNovedad[n.tipo], n.prenda.codigo, n.prenda.nombre, detalleNovedad(n), n.sede, fechaLarga(n.fechas.recibida)])]));
    avisar('Reclamos descargados en CSV.');
  }
  return (
    <>
      <header className="encabezado">
        <div>
          <h1>Pedidos</h1>
          <p>La necesidad sale del Excel de dotación (hoja Compra_vs_Existencias), copiado en Fuentes/pedido.json el {fechaCorta(pedido.calculado)}{pedido.origen ? ` desde ${pedido.origen}` : ''}. Se pide todo lo que se necesita; la existencia es solo informativa. El cálculo nuevo, con las personas y el catálogo del panel, está en Entrega masiva.</p>
        </div>
        <div className="acciones">
          <button className="boton boton-secundario" onClick={descargarReclamos} disabled={!reclamos.length}>Reclamos (CSV)</button>
          {cambio && <button className="boton boton-secundario" disabled={guardando} onClick={() => setUsar(pedido.usarBodega || {})}>Descartar</button>}
          {cambio && <button className="boton boton-principal" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar pedido'}</button>}
          <button className={`boton ${cambio ? 'boton-secundario' : 'boton-principal'}`} onClick={descargarPedido} disabled={!aPedir.length || cambio} title={cambio ? 'Guarda primero los cambios' : undefined}>Descargar pedido (CSV)</button>
        </div>
      </header>
      <div className="cifras">
        <div className="cifra"><strong>{aPedir.length}</strong><span>referencias a pedir</span></div>
        <div className="cifra fuerte"><strong>{aPedir.reduce((a, f) => a + f.aPedir, 0).toLocaleString('es-CO')}</strong><span>unidades a pedir</span></div>
        <div className="cifra"><strong>{usadas.toLocaleString('es-CO')}</strong><span>se usan de bodega</span></div>
        <div className="cifra"><strong>{reclamos.length}</strong><span>reclamos al proveedor</span></div>
      </div>
      <h3 className="grupo-titulo">A pedir</h3>
      <p className="nota-seccion" style={{ marginTop: 0 }}>Para usar parte de la bodega en un ítem, escribe cuánto en “Usar de bodega” (no puede pasar de lo que hay ni de lo que se necesita) y toca Guardar pedido.</p>
      <div className="tarjeta" style={{ marginBottom: 24 }}>
        {!aPedir.length ? <div className="vacio"><h3>No hay nada por pedir</h3><p>Cuando se calcule el pedido (Fuentes/pedido.json) aparecerá aquí.</p></div> : (
          <table className="tabla">
            <thead><tr><th>Prenda</th><th>Color</th><th>Talla</th><th className="der">Necesita</th><th className="der">En bodega</th><th className="der">Usar de bodega</th><th className="der">A pedir</th></tr></thead>
            <tbody>{aPedir.map((f) => (
              <tr key={clave(f)}>
                <td>{prendaCorta(f.prenda)}</td><td>{f.color}</td><td>{f.talla}</td><td className="der numeros">{f.necesita}</td><td className="der numeros fila-sub">{f.existencia}</td>
                <td className="der">{f.max > 0
                  ? <input className="usar-bodega" type="number" min={0} max={f.max} value={usar[clave(f)] || ''} placeholder="0" aria-label={`Usar de bodega en ${prendaCorta(f.prenda)} ${f.color} ${f.talla}`}
                           onChange={(e) => setUsar({ ...usar, [clave(f)]: Math.max(0, Math.min(Number(e.target.value) || 0, f.max)) })} />
                  : <span className="fila-sub">—</span>}</td>
                <td className="der numeros"><strong>{f.aPedir}</strong></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <h3 className="grupo-titulo">Reclamos al proveedor</h3>
      <div className="tarjeta">
        {!reclamos.length ? <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Aún no hay novedades marcadas para reclamar. En Novedades usa “Reclamar al proveedor”.</p> : (
          <table className="tabla">
            <thead><tr><th>Novedad</th><th>Prenda</th><th>Detalle</th><th>Sede</th></tr></thead>
            <tbody>{reclamos.map((n) => <tr key={n.id}><td>{n.id}<br /><span className="fila-sub">{CONFIG.tiposNovedad[n.tipo]}</span></td><td>{prendaCorta(n.prenda.nombre)}</td><td>{detalleNovedad(n)}</td><td>{n.sede}</td></tr>)}</tbody>
          </table>
        )}
      </div>
      
    </>
  );
}

/* ---------- Personas: tallas, lo que le toca e historial (hoy se busca en el ERP) ---------- */
function Personas({ raiz, usuario, avisar, catalogo, solicitudes, novedades, onAbrirSolicitud }) {
  const [gente, setGente] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [actualizar, setActualizar] = useState(false);
  const [filtro, setFiltro] = useState('activas');
  const [busqueda, setBusqueda] = useState('');
  const [elegida, setElegida] = useState(null);

  /** Lee todas las personas de la carpeta (un .json por cédula). */
  const cargarGente = useCallback(async () => {
    setCargando(true);
    try { setGente((await leerTodos(raiz, C.personas)).map((x) => x.datos).filter(Boolean)); } finally { setCargando(false); }
  }, [raiz]);
  useEffect(() => { cargarGente(); }, [cargarGente, solicitudes]);

  const activa = (p) => p.activo !== false;
  const tieneTallas = (p) => Object.keys(p.tallas || {}).length > 0;
  const FILTROS = [
    ['activas', 'Activas', (p) => activa(p)],
    ['sintallas', 'Activas sin tallas', (p) => activa(p) && !tieneTallas(p)],
    ['retiradas', 'Retiradas', (p) => !activa(p)],
    ['todas', 'Todas', () => true],
  ];
  const regla = FILTROS.find((f) => f[0] === filtro)[2];
  const q = paraBuscar(busqueda.trim());
  // Busca por palabras sueltas: "asesor pasoancho" encuentra a los asesores de esa sede
  const palabras = q.split(/\s+/).filter(Boolean);
  const lista = gente.filter(regla).filter((p) => { const t = paraBuscar(`${p.nombre} ${p.cedula} ${p.cargo} ${p.sede} ${p.ccosto}`); return palabras.every((w) => t.includes(w)); })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const p = elegida && gente.find((x) => x.cedula === elegida);

  /**
   * Excel de quién debe tallas: activas sin ninguna talla o a las que les falta la talla de
   * alguna prenda que les toca por su cargo. Mismas columnas del archivo que ella maneja,
   * más qué prendas le faltan.
   */
  function excelFaltanTallas() {
    const filas = [];
    for (const x of gente.filter(activa).sort((a, b) => (a.sede || '').localeCompare(b.sede || '', 'es') || a.nombre.localeCompare(b.nombre, 'es'))) {
      const leToca = catalogo && x.idCargo ? prendasDelColaborador(catalogo, { idCargo: x.idCargo, idSede: x.idSede, idCcosto: x.idCcosto, genero: x.genero }) : [];
      const faltan = leToca.filter(({ prenda }) => !tallaAsignada(x, prenda)).map(({ prenda }) => prenda.nombre);
      if (!tieneTallas(x) || faltan.length) filas.push([x.cedula, x.nombre, x.sede, x.cargo, tieneTallas(x) ? [...new Set(faltan)].join(', ') : 'No ha dado ninguna talla']);
    }
    descargarExcel(`Faltan_tallas_${hoyISO()}.xlsx`, 'Faltan tallas', ['Id empleado', 'Nombre del empleado', 'Sede', 'Descripción del cargo', 'Le falta'], filas, [14, 38, 28, 36, 40]);
    avisar(`Excel descargado: ${plural(filas.length, 'persona', 'personas')} con tallas pendientes.`);
  }

  if (p) return <FichaPersona p={p} catalogo={catalogo} solicitudes={solicitudes} novedades={novedades} onAbrirSolicitud={onAbrirSolicitud} onVolver={() => setElegida(null)} />;
  return (
    <>
      <header className="encabezado">
        <div><h1>Personas</h1><p>Cada colaborador con sus tallas, lo que le toca según su cargo y todo lo que ha pedido y recibido. Hoy esto se mira en el ERP.</p></div>
        <div className="acciones">
          <button className="boton boton-secundario" disabled={!gente.length} onClick={excelFaltanTallas}><Icono nombre="archivo" tamano={18} /> Faltan tallas (Excel)</button>
          <button className="boton boton-principal" onClick={() => setActualizar(true)}><Icono nombre="recargar" tamano={18} /> Actualizar personas</button>
        </div>
      </header>
      {actualizar && <ActualizarPersonas raiz={raiz} usuario={usuario} gente={gente} avisar={avisar} onCancelar={() => setActualizar(false)} onListo={async () => { setActualizar(false); await cargarGente(); }} />}
      <div className="filtros">
        <div className="chips">
          {FILTROS.map(([id, t, r]) => <button key={id} className={`chip ${filtro === id ? 'activa' : ''}`} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{t} · {gente.filter(r).length.toLocaleString('es-CO')}</button>)}
        </div>
        <input className="buscador" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre, cédula, cargo o sede" aria-label="Buscar persona" />
      </div>
      <div className="tarjeta">
        {cargando && !gente.length ? <div className="vacio"><span className="girando"><Icono nombre="cargando" tamano={28} /></span><p>Leyendo personas…</p></div>
          : !lista.length ? <div className="vacio"><h3>{gente.length ? 'Nadie con ese filtro' : 'Todavía no hay personas'}</h3><p>{gente.length ? '' : 'Toca “Actualizar personas” y sube el maestro y la encuesta de tallas.'}</p></div>
          : lista.slice(0, 150).map((x) => (
            <div key={x.cedula} className="fila fila-tocable" role="button" tabIndex={0} onClick={() => setElegida(x.cedula)}
                 onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), setElegida(x.cedula))}>
              <div className="icono-caja"><Icono nombre="personas" /></div>
              <div className="fila-texto">
                <span className="fila-titulo">{nombreBonito(x.nombre)}{!activa(x) && <span className="chip-proc p-novedad" style={{ marginLeft: 8 }}>Retirada</span>}</span>
                <span className="fila-sub numeros">C.C. {x.cedula} — {x.cargo} — {x.sede}</span>
              </div>
              <div className="fila-lado">
                {tieneTallas(x) ? <span className="fila-sub">{Object.entries(x.tallas).map(([k, v]) => `${NOMBRES_TALLA[k] || k} ${v}`).join(' · ')}</span>
                  : activa(x) && <span className="fila-pista pista-mala">Sin tallas</span>}
              </div>
            </div>
          ))}
        {lista.length > 150 && <p className="fila-sub" style={{ margin: 0, padding: '10px 16px' }}>Mostrando 150 de {lista.length.toLocaleString('es-CO')}. Usa el buscador.</p>}
      </div>
    </>
  );
}

/** Ficha de una persona: datos del maestro, tallas, lo que le toca y movimientos. */
function FichaPersona({ p, catalogo, solicitudes, novedades, onAbrirSolicitud, onVolver }) {
  const susSol = solicitudes.filter((s) => s.persona.cedula === p.cedula);
  const susNov = novedades.filter((n) => n.colaborador && n.colaborador.cedula === p.cedula);
  // Lo que le toca según su cargo, sede, centro de costo y género (mismas reglas del catálogo)
  const leToca = catalogo && p.idCargo ? prendasDelColaborador(catalogo, { idCargo: p.idCargo, idSede: p.idSede, idCcosto: p.idCcosto, genero: p.genero }) : [];
  const dato = (t, v) => v ? <div className="dato"><small>{t}</small><span>{v}</span></div> : null;
  return (
    <>
      <header className="encabezado">
        <div>
          <button className="boton boton-texto" style={{ padding: 0, minHeight: 0 }} onClick={onVolver}>← Personas</button>
          <h1>{nombreBonito(p.nombre)}</h1>
          <p className="numeros">C.C. {p.cedula}{p.activo === false ? ' — RETIRADA' : ''}</p>
        </div>
      </header>
      <div className="tarjeta datos-persona" style={{ marginBottom: 18 }}>
        {dato('Cargo', p.cargo)}{dato('Sede', p.sede)}{dato('Centro de costo', p.ccosto)}{dato('Unidad de negocio', p.un)}
        {dato('Ingreso', p.fechaIngreso && fechaLarga(p.fechaIngreso))}{dato('Retiro', p.fechaRetiro && fechaLarga(p.fechaRetiro))}
        {dato('Género', p.genero === 'F' ? 'Mujer' : p.genero === 'M' ? 'Hombre' : '')}{dato('Correo', p.correo)}
      </div>
      {p.usuarioCliente === false && <div className="alerta aviso" style={{ marginBottom: 18 }}>No tiene creado el usuario de cliente (lo necesita para compras con descuento por nómina).</div>}

      <h3 className="grupo-titulo">Tallas guardadas{p.tallasEncuesta && p.tallasEncuesta.fecha ? ` · ${p.tallasEncuesta.id === 'link' ? 'link de tallas' : 'encuesta'} del ${fechaLarga(p.tallasEncuesta.fecha)}` : ''}</h3>
      <div className="tarjeta" style={{ marginBottom: 18 }}>
        {Object.keys(p.tallas || {}).length ? <div className="tallas">{Object.entries(p.tallas).map(([t, v]) => <div key={t} className="talla-caja"><small>{NOMBRES_TALLA[t] || t}</small><strong>{v}</strong></div>)}</div>
          : <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>No ha dado sus tallas.</p>}
        {p.observacionTallas && <p className="nota-seccion" style={{ padding: '0 16px' }}>Observación en la encuesta: {p.observacionTallas}</p>}
        {[...(p.historialTallas || [])].reverse().slice(0, 8).map((h, i) => <div key={i} className="item-ficha sin-punto"><div className="fila-texto"><span className="item-titulo">{NOMBRES_TALLA[h.tipo]}: {h.antes} → {h.despues}</span><span className="fila-sub">{fechaCorta(h.fecha)} — {h.origen === 'encuesta' ? 'por la encuesta' : `por ${h.origen}`}</span></div></div>)}
      </div>

      <h3 className="grupo-titulo">Lo que le toca según su cargo</h3>
      <div className="tarjeta" style={{ marginBottom: 18 }}>
        {!catalogo ? <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Carga primero el catálogo.</p>
          : !leToca.length ? <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Su cargo no tiene reglas de dotación en el catálogo.</p> : (
          <table className="tabla">
            <thead><tr><th>Prenda</th><th>Código · proveedor</th><th>Talla</th></tr></thead>
            <tbody>
              {leToca.map(({ prenda, tallas, regla }) => {
                const talla = tallaAsignada(p, prenda);
                const existe = !talla || talla === 'U' || tallas.map((x) => x.toUpperCase()).includes(talla.toUpperCase());
                return (
                  <tr key={regla.id}>
                    <td><strong>{prenda.nombre}</strong><br /><span className="fila-sub">{prendaCorta(prenda.nombreErp)}</span></td>
                    <td className="numeros">{prenda.cod}<br /><span className="fila-sub">{prenda.proveedor || 'sin proveedor'}</span></td>
                    <td className={!talla ? 'malo' : existe ? 'bien' : 'malo'}>{!talla ? 'Falta talla' : talla === 'U' ? 'Única' : existe ? `${talla} ✓` : `${talla} · no existe`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <h3 className="grupo-titulo">Movimientos</h3>
      <div className="tarjeta">
        {(p.entregas || []).map((e, i) => <div key={`e${i}`} className="item-ficha sin-punto"><div className="fila-texto"><span className="item-titulo">Entrega · {e.origen}</span><span className="fila-sub">{fechaLarga(e.fecha)} — {e.prendas}</span></div></div>)}
        {susSol.map((s) => (
          <div key={s.id} className="item-ficha sin-punto fila-tocable" role="button" tabIndex={0} onClick={() => onAbrirSolicitud(s)}>
            <div className="fila-texto"><span className="item-titulo"><span className={`chip-proc p-${s.proceso}`}>{s.subtipo}</span>{s.id} · {CONFIG.estados[s.estado]}</span><span className="fila-sub">{fechaLarga(s.fechas.recibida)} — {s.items.map((x) => `${prendaCorta(x.prenda)} ${x.talla}`).join(', ')}</span></div>
          </div>
        ))}
        {susNov.map((n) => <div key={n.id} className="item-ficha sin-punto"><div className="fila-texto"><span className="item-titulo"><span className="chip-proc p-novedad">Novedad</span>{n.id}</span><span className="fila-sub">{fechaLarga(n.fechas.recibida)} — {detalleNovedad(n)}</span></div></div>)}
        {!(p.entregas || []).length && !susSol.length && !susNov.length && <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Sin movimientos todavía.</p>}
      </div>
    </>
  );
}

/* @@PERSONAS@@ (aquí se inserta src/personas.jsx al construir) */

/* @@ENTREGA@@ (aquí se inserta src/entrega.jsx al construir) */

/* @@NOVEDADES@@ (aquí se inserta src/novedades.jsx al construir) */

/* @@FACTURAS@@ (aquí se inserta src/facturas.jsx al construir) */

/* @@AJUSTES@@ (aquí se inserta src/ajustes.jsx al construir) */

/* @@CATALOGO@@ (aquí se inserta src/catalogo.jsx al construir) */

/* ---------- Diálogo para cambiar el nombre (igual al panel de Gestión Humana) ---------- */
function DialogoNombre({ actual, onGuardar, onCancelar }) {
  const [valor, setValor] = useState(actual);
  return (
    <div className="dialogo-fondo" onClick={onCancelar}>
      <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="titulo-nombre" onClick={(e) => e.stopPropagation()}>
        <h2 id="titulo-nombre">¿Quién está usando el panel?</h2>
        <p>Este nombre queda en la bitácora de cada cosa que toques.</p>
        <div className="campo">
          <label htmlFor="nuevo-nombre">Tu nombre</label>
          <input id="nuevo-nombre" autoFocus value={valor} maxLength={60} onChange={(e) => setValor(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && valor.trim() && onGuardar(valor.trim())} />
        </div>
        <div className="acciones" style={{ justifyContent: 'flex-end' }}>
          <button className="boton boton-secundario" onClick={onCancelar}>Cancelar</button>
          <button className="boton boton-principal" disabled={!valor.trim()} onClick={() => onGuardar(valor.trim())}>Guardar nombre</button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   10. APP PRINCIPAL
   ========================================================================== */
function App() {
  const [fase, setFase] = useState('cargando');        // cargando | arranque | listo
  const [raiz, setRaiz] = useState(null);               // carpeta "Dotacion"
  const [usuario, setUsuario] = useState('');
  const [modoEjemplo, setModoEjemplo] = useState(null); // null = carpeta real
  const [recordada, setRecordada] = useState(null);
  const [errorArranque, setErrorArranque] = useState('');
  const [vista, setVista] = useState('hoy');
  const [bandeja, setBandeja] = useState([]);
  const [solicitudes, setSolicitudes] = useState([]);
  const [novedades, setNovedades] = useState([]);
  const [estadosCorreo, setEstadosCorreo] = useState({});
  const [tallasValidas, setTallasValidas] = useState({});
  const [pedido, setPedido] = useState({ filas: [] });
  const [catalogo, setCatalogo] = useState(null);        // Fuentes/catalogo.json (null = todavía no hay)
  const [existencias, setExistencias] = useState(null);  // Fuentes/existencias.json
  const [cargando, setCargando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [abierta, setAbierta] = useState(null);         // solicitud con la ficha abierta
  const [novAbierta, setNovAbierta] = useState(null);
  const [formato, setFormato] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [editarNombre, setEditarNombre] = useState(false);
  const temporizador = useRef(null);
  const yaVistas = useRef(new Set());   // solicitudes que ella saltó o decidió en esta tanda de "siguiente" (para no volver a ellas)

  const avisar = useCallback((texto, tipo = 'ok') => {
    setAviso({ texto, tipo });
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setAviso(null), tipo === 'error' ? 7000 : 3500);
  }, []);

  // Al abrir: ¿hay una carpeta recordada?
  useEffect(() => {
    (async () => {
      const [carpeta, u] = await Promise.all([recuperar('carpeta'), recuperar('usuario')]);
      if (u) setUsuario(u);
      if (carpeta && u) setRecordada(carpeta);
      setFase('arranque');
    })();
  }, []);

  /** Lee todo de la carpeta: Recibidos, Solicitudes, Novedades, correos y fuentes. */
  const recargar = useCallback(async (carpeta = raiz) => {
    if (!carpeta) return;
    setCargando(true);
    try {
      const recibidos = await subcarpeta(carpeta, C.recibidos);
      const items = [];
      for (const x of await listar(recibidos)) {
        if (x.tipo !== 'file') continue;
        const archivo = await x.handle.getFile();
        const analisis = await analizarRecibido(x.handle);
        // Identidad: solicitudes y tallas se comparan con el maestro para avisar ANTES de procesar
        const j = analisis.datos;
        const identidad = (analisis.tipo === 'solicitud' || analisis.tipo === 'tallas') && j.persona && j.persona.cedula
          ? verificarIdentidad(j.persona, await leerJson(await subcarpeta(carpeta, C.personas), archivoPersona(j.persona.cedula))) : [];
        items.push({ nombre: x.nombre, handle: x.handle, fecha: archivo.lastModified, analisis, identidad });
      }
      await cargarAjustes(carpeta); // Fuentes/ajustes.json manda sobre config.js (correos, alertas, topes)
      setBandeja(items);
      setSolicitudes((await leerTodos(carpeta, C.solicitudes)).map((x) => x.datos).filter(Boolean));
      setNovedades((await leerTodos(carpeta, C.novedades)).map((x) => x.datos).filter(Boolean));
      setEstadosCorreo(await leerEstadosCorreos(carpeta));
      // Tallas válidas: las del catálogo mandan; tallas_validas.json queda solo como respaldo
      const cat = await leerFuente(carpeta, ARCHIVO_CATALOGO, null);
      setCatalogo(cat);
      setExistencias(await leerFuente(carpeta, ARCHIVO_EXISTENCIAS, null));
      setTallasValidas({ ...(await leerFuente(carpeta, 'tallas_validas.json', {})), ...tallasValidasDesdeCatalogo(cat) });
      setPedido(await leerFuente(carpeta, 'pedido.json', { filas: [] }));
    } catch (e) {
      console.error(e);
      avisar(`No se pudo leer la carpeta: ${e.message}`, 'error');
    } finally { setCargando(false); }
  }, [raiz, avisar]);

  async function empezar(carpeta, u, ejemplo = null) {
    const creadas = await prepararEstructura(carpeta);
    setRaiz(carpeta); setUsuario(u); setModoEjemplo(ejemplo); setVista('hoy'); setFase('listo');
    await recargar(carpeta);
    if (creadas.length && !ejemplo) avisar(`Se crearon las carpetas: ${creadas.join(', ')}`);
  }

  async function alElegirCarpeta(carpeta, u, error) {
    if (error || !carpeta) { setErrorArranque(`No se pudo abrir la carpeta: ${error ? error.message : 'sin permiso'}`); return; }
    await recordar('carpeta', carpeta); await recordar('usuario', u);
    await empezar(carpeta, u);
  }

  async function reabrir(otra) {
    if (otra === 'otra') { setRecordada(null); return; }
    try {
      if ((await recordada.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('No se dio permiso.');
      await empezar(recordada, usuario);
    } catch (e) { setErrorArranque(`No se pudo abrir “${recordada.name}”: ${e.message}`); }
  }

  async function abrirEjemplo(u, modo = 'normal') {
    setAbierta(null); setNovAbierta(null);
    await empezar(await carpetaDeEjemplo(modo, u), u, modo);
  }

  /** Procesa uno (o todos) los archivos listos de la Bandeja. */
  async function procesar(lista) {
    setProcesando(true);
    const ids = [...solicitudes.map((s) => s.id), ...novedades.map((n) => n.id)];
    const claves = clavesGuardadas(solicitudes, novedades);   // para no crear repetidas
    let hechos = 0; let repetidas = 0;
    try {
      for (const item of lista) {
        if ((await procesarRecibido(raiz, item, usuario, ids, catalogo, claves)) === 'repetida') repetidas++;
        hechos++;
      }
      avisar(`${plural(hechos - repetidas, 'archivo procesado', 'archivos procesados')}. Cada uno quedó en su proceso.${repetidas ? ` ${plural(repetidas, 'repetido', 'repetidos')}: se movió a Procesados sin crear otra.` : ''}`);
    } catch (e) {
      console.error(e);
      avisar(`Se procesaron ${hechos}; falló uno: ${e.message}`, 'error');
    } finally { setProcesando(false); await recargar(); }
  }

  async function guardarNombre(nombre) {
    setUsuario(nombre); setEditarNombre(false);
    if (!modoEjemplo) await recordar('usuario', nombre);
  }

  function salir() {
    setRaiz(null); setBandeja([]); setSolicitudes([]); setNovedades([]); setAbierta(null); setNovAbierta(null);
    if (!modoEjemplo) setRecordada(null);
    setModoEjemplo(null); setFase('arranque');
  }

  if (fase === 'cargando') {
    return <div className="vacio" style={{ minHeight: '100vh', justifyContent: 'center' }}><span className="girando"><Icono nombre="cargando" tamano={28} /></span><p>Preparando…</p></div>;
  }
  if (fase === 'arranque') {
    return <PantallaArranque onCarpeta={alElegirCarpeta} onEjemplo={(u) => abrirEjemplo(u)} carpetaRecordada={recordada && recordada.name} onReabrir={reabrir} error={errorArranque} />;
  }

  // Stock en bodega por prenda y talla (para la ficha y las alertas)
  const stockDe = crearStockDe(catalogo, existencias);
  /**
   * La siguiente solicitud "Por decidir" del MISMO proceso (la más vieja primero),
   * sin contar la que está abierta. Es lo que abre "Aprobar y siguiente".
   */
  const pendientesDe = (proc, sinId) => solicitudes.filter((s) => s.proceso === proc && s.estado === 'recibida' && s.id !== sinId)
    .sort((a, b) => String(a.fechas.recibida).localeCompare(String(b.fechas.recibida)));
  function abrirSiguiente() {
    if (!abierta) return;
    yaVistas.current.add(abierta.id);
    const sig = pendientesDe(abierta.proceso, abierta.id).find((s) => !yaVistas.current.has(s.id));
    if (sig) setAbierta(sig); else { setAbierta(null); avisar('No quedan más por decidir en este proceso.'); }
  }

  /** Acciones en lote desde la lista de un proceso: citar, marcar entregadas o sacar formatos. */
  async function enLote(tipo, lista, datos) {
    if (tipo === 'formatos') { setFormato(lista); return; }
    let hechas = 0; const fallas = [];
    for (const s of lista) {
      try {
        if (tipo === 'citar') {
          await guardarCambioSolicitud(raiz, usuario, s, (x, cola) => {
            x.estado = 'citada'; x.fechas.citada = new Date().toISOString(); x.cita = { ...datos };
            cola.push(registrarCorreo(x, datos.tipo, usuario));
          }, `Citó (en lote): ${TIPOS_CORREO[datos.tipo]} el ${fechaLarga(datos.fecha)}`);
        } else if (tipo === 'entregar') {
          await guardarCambioSolicitud(raiz, usuario, s, (x) => { x.estado = 'entregada'; x.fechas.entregada = new Date().toISOString(); }, 'Marcó la dotación como entregada (en lote)');
          await registrarEntregaEnPersona(raiz, usuario, s);
        }
        hechas++;
      } catch (e) { console.error(e); fallas.push(`${s.id}: ${e.message}`); }
    }
    await recargar();
    if (fallas.length) avisar(`Listo ${hechas}; no se pudieron ${fallas.length}: ${fallas.join(' · ')}`, 'error');
    else avisar(tipo === 'citar' ? `${plural(hechas, 'solicitud citada', 'solicitudes citadas')}. Se envían los correos.` : `${plural(hechas, 'entrega registrada', 'entregas registradas')} en el historial de cada persona.`);
  }

  const cifras = {
    bandeja: bandeja.filter((x) => x.analisis && x.analisis.tipo !== 'invalido').length,
    // "Por decidir" de cada proceso, para el número verde de su menú
    porDecidir: Object.fromEntries(Object.keys(CONFIG.procesos).map((k) => [k, solicitudes.filter((s) => s.proceso === k && s.estado === 'recibida').length])),
    novedades: novedades.filter((n) => n.estado === 'sin_revisar').length,
  };
  return (
    <div className="marco">
      <BarraLateral vista={vista} setVista={setVista} cifras={cifras} usuario={usuario} carpeta={raiz && raiz.name}
                    esEjemplo={!!modoEjemplo} onCambiarUsuario={() => setEditarNombre(true)} onSalir={salir} />
      <main className="trabajo">
        {vista === 'bandeja' && (
          <Bandeja raiz={raiz} avisar={avisar} items={bandeja} solicitudes={solicitudes} novedades={novedades} cargando={cargando} procesando={procesando} onRecargar={() => recargar()}
                   onProcesar={(i) => procesar([i])} onProcesarTodos={() => procesar(bandeja.filter((x) => x.analisis && x.analisis.tipo !== 'invalido'))} />
        )}
        {vista === 'hoy' && <Hoy onVerFormato={setFormato} usuario={usuario} solicitudes={solicitudes} novedades={novedades} bandeja={bandeja} estadosCorreo={estadosCorreo} catalogo={catalogo} irA={setVista} onAbrir={(s) => { yaVistas.current = new Set(); setAbierta(s); }} />}
        {CONFIG.procesos[vista] && <ListaProceso raiz={raiz} usuario={usuario} avisar={avisar} catalogo={catalogo} onVerFormato={setFormato} proceso={vista} lista={solicitudes} cargando={cargando} onAbrir={(s) => { yaVistas.current = new Set(); setAbierta(s); }} onRecargar={() => recargar()} estadosCorreo={estadosCorreo} onLote={enLote} citasDelDia={citasPorDia(solicitudes)} />}
        {vista === 'novedades' && <Novedades lista={novedades} cargando={cargando} onAbrir={setNovAbierta} onRecargar={() => recargar()} raiz={raiz} usuario={usuario} avisar={avisar} catalogo={catalogo} />}
        {vista === 'pedidos' && <Pedidos pedido={pedido} novedades={novedades} avisar={avisar} raiz={raiz} usuario={usuario} onCambio={() => recargar()} />}
        {vista === 'entregas' && <EntregaMasiva raiz={raiz} usuario={usuario} avisar={avisar} catalogo={catalogo} existencias={existencias} onIrA={setVista} />}
        {vista === 'ajustes' && <Ajustes raiz={raiz} usuario={usuario} avisar={avisar} esEjemplo={!!modoEjemplo} carpeta={raiz && raiz.name} catalogo={catalogo} existencias={existencias} onCambio={() => recargar()} />}
        {vista === 'catalogo' && <Catalogo raiz={raiz} usuario={usuario} avisar={avisar} catalogo={catalogo} existencias={existencias} onCambio={() => recargar()} />}
        {vista === 'personas' && <Personas raiz={raiz} usuario={usuario} avisar={avisar} catalogo={catalogo} solicitudes={solicitudes} novedades={novedades} onAbrirSolicitud={setAbierta} />}
      </main>
      {abierta && (
        <FichaSolicitud key={abierta.id} inicial={abierta} raiz={raiz} usuario={usuario} avisar={avisar} estadosCorreo={estadosCorreo}
                        tallasValidas={tallasValidas} solicitudes={solicitudes} novedades={novedades} onVerFormato={setFormato}
                        stockDe={stockDe} onSiguiente={abrirSiguiente}
                        quedan={abierta.estado === 'recibida' ? pendientesDe(abierta.proceso, abierta.id).filter((s) => !yaVistas.current.has(s.id)).length : 0}
                        onCambio={() => recargar()} onCerrar={() => setAbierta(null)} />
      )}
      {novAbierta && <FichaNovedad key={novAbierta.id} inicial={novAbierta} catalogo={catalogo} raiz={raiz} usuario={usuario} avisar={avisar} onCambio={() => recargar()} onCerrar={() => setNovAbierta(null)} />}
      {formato && <HojaFormato sol={formato} raiz={raiz} catalogo={catalogo} onCerrar={() => setFormato(null)} />}
      {editarNombre && <DialogoNombre actual={usuario} onGuardar={guardarNombre} onCancelar={() => setEditarNombre(false)} />}
      {aviso && (
        <div className={`aviso-flotante ${aviso.tipo === 'error' ? 'error' : ''} ${modoEjemplo ? 'sobre-selector' : ''}`} role="status">
          {aviso.tipo !== 'error' && <Icono nombre="listo" tamano={18} />}{aviso.texto}
        </div>
      )}
      {modoEjemplo && (
        <div className="selector-prueba" role="group" aria-label="Datos de ejemplo">
          {[['normal', 'Normal'], ['peor', 'Peor caso'], ['vacio', 'Vacío'], ['uno', 'Uno']].map(([id, texto]) => (
            <button key={id} aria-pressed={modoEjemplo === id} onClick={() => abrirEjemplo(usuario, id)}>{texto}</button>
          ))}
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('raiz')).render(<App />);
