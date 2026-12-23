/* ==========================================================================
   FACTURAS DE LAS COMPRAS
   Cómo trabaja la gestora:
   1. Le llega la CUENTA (factura electrónica en PDF), por ejemplo 31998877-FVC-981.pdf.
      La deja en la carpeta Dotacion/Facturas o la sube aquí. El panel la LEE:
      saca la cédula, el número (FVC-981) y el total a pagar, y la pega a la
      compra abierta de esa persona.
   2. El colaborador manda la AUTORIZACIÓN DE DESCUENTO (FOR-025) firmada, pero
      sin el monto. El panel le escribe el monto en "Valor del descuento" y en
      "($ ____)", y el número de la factura arriba a la derecha, como lo hace
      ella a mano. Queda como 31998877-FVC-981-R.pdf.
   3. Al entregar, los dos PDF van por correo a facturación.
   ========================================================================== */

const CARPETA_FACTURAS = C.facturas; // se cambia en config.js

/* ---------- Leer la cuenta ---------- */

/** Arranca pdf.js con su "worker" que viene dentro del HTML (una sola vez). */
function pdfjs() {
  if (!window.pdfjsLib) throw new Error('No está el lector de PDF en el panel.');
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    const codigo = document.getElementById('pdfjs-worker').textContent;
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' }));
  }
  return pdfjsLib;
}

/** Todo el texto de un PDF (todas las páginas), separado por espacios. */
async function textoDePdf(archivo) {
  const doc = await pdfjs().getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise;
  let texto = '';
  for (let i = 1; i <= doc.numPages; i++) texto += ` ${(await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ')}`;
  return texto.replace(/\s+/g, ' ');
}

/** "$129,834" o "$ 129.834" → 129834 */
const pesos = (t) => Number(String(t).replace(/[^\d]/g, '')) || 0;

/**
 * Datos de una cuenta a partir del nombre del archivo y de su texto.
 * El nombre manda (así lo arman: <cédula>-<prefijo>-<número>.pdf); si no trae algo, se busca en el texto.
 * El total es el valor más alto en pesos de la factura (el "TOTAL A PAGAR", que ya trae el IVA).
 */
function datosDeFactura(nombreArchivo, texto) {
  const n = String(nombreArchivo).replace(/\.pdf$/i, '').toUpperCase();
  const delNombre = n.match(/(\d{5,12})[-_ ]+([A-Z]{2,4})[-_ ]?(\d{1,8})/);
  let cedula = delNombre ? delNombre[1] : '';
  let numero = delNombre ? `${delNombre[2]}-${delNombre[3]}` : '';
  if (!numero) { const m = texto.match(/Venta No:?\s*[^\d]*?(\d{3}V\d+)/i) || texto.match(/\b(\d{3}V\d{1,8})\b/); if (m) numero = m[1]; }
  if (!cedula) {
    // La cédula del cliente: un número de 6 a 11 dígitos que no sea el NIT de Cañaveral ni la autorización DIAN
    const candidatos = (texto.match(/\b\d{6,11}\b/g) || []).filter((x) => !['805028041', '890319193'].includes(x));
    cedula = candidatos[0] || '';
  }
  const valores = (texto.match(/\$\s?[\d.,]{3,}/g) || []).map(pesos);
  const total = valores.length ? Math.max(...valores) : 0;
  return { cedula, numero, total };
}

/* ---------- Completar la autorización firmada ---------- */

/*
 * Dónde va cada dato en el FOR-025 (hoja A4 de 595 × 842 puntos, medido desde abajo a la izquierda).
 * Sale del formato escaneado que mandaron (31998877-FVC-981-R.pdf). Si un escaneo queda corrido,
 * ella lo mueve con las flechas antes de guardar.
 */
const POSICIONES_FOR025 = {
  valorDescuento: { x: 240, y: 703 },   // después de "Valor del descuento : $"
  valorParentesis: { x: 378, y: 556 },  // dentro de "($ ______ )"
  numeroFactura: { x: 470, y: 818 },    // arriba a la derecha, como lo escribe ella (FVC-981)
};

/**
 * Escribe el monto (y el número de la factura) sobre el PDF firmado y devuelve el PDF nuevo.
 * ajuste: { dx, dy } en puntos, para correr todo si el escaneo quedó desplazado.
 */
async function completarAutorizacion(bytes, { valor, numero }, ajuste = { dx: 0, dy: 0 }) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pagina = doc.getPages()[0];
  const { height } = pagina.getSize();
  const escala = height / 842;                       // por si la hoja no es A4
  const letra = await doc.embedFont(StandardFonts.HelveticaBold);
  const tinta = rgb(0.06, 0.13, 0.45);               // azul de esfero
  const texto = (t, p, tam) => pagina.drawText(t, { x: (p.x + ajuste.dx) * escala, y: (p.y + ajuste.dy) * escala, size: tam * escala, font: letra, color: tinta });
  const monto = Number(valor).toLocaleString('es-CO');
  texto(monto, POSICIONES_FOR025.valorDescuento, 13);
  texto(monto, POSICIONES_FOR025.valorParentesis, 13);
  if (numero) texto(numero, POSICIONES_FOR025.numeroFactura, 14);
  return await doc.save();
}

/* ---------- Pegar una cuenta a una compra ---------- */

/**
 * Guarda la cuenta en Adjuntos/<compra>/<cédula>-<número>.pdf y la anota en la compra.
 * origen: { carpeta, handle } si viene de la carpeta Facturas (se mueve), o un File si se subió.
 */
async function asignarFactura(raiz, usuario, sol, archivo, datos, origen) {
  const nombre = `${sol.persona.cedula}-${datos.numero || 'FACTURA'}.pdf`;
  const destino = await subcarpeta(await subcarpeta(raiz, C.adjuntos), sol.id);
  await escribir(destino, nombre, archivo);
  if (origen && origen.carpeta && origen.carpeta.removeEntry) { try { await origen.carpeta.removeEntry(origen.handle.name); } catch (e) { /* queda en Facturas */ } }
  return await guardarCambioSolicitud(raiz, usuario, sol, (x) => {
    x.factura = { ...(x.factura || {}), numero: datos.numero, archivo: nombre, valor: datos.total || null, leida: new Date().toISOString(), por: usuario };
    if (datos.total) x.valorFactura = datos.total;
  }, `Pegó la cuenta ${datos.numero || nombre}${datos.total ? ` por $${datos.total.toLocaleString('es-CO')}` : ''}`);
}

/** Compras abiertas (aprobadas o citadas) de una cédula: a una de ellas va la cuenta. */
const comprasAbiertas = (solicitudes, cedula) => solicitudes.filter((s) => s.proceso === 'compra' && ['aprobada', 'citada', 'recibida'].includes(s.estado) && s.persona.cedula === cedula);

/**
 * Diálogo "Facturas": lee las cuentas que hay en la carpeta Facturas (y las que se suban aquí),
 * muestra de quién es cada una y la pega a su compra. Si la persona tiene una sola compra abierta,
 * se elige sola; si tiene varias, ella escoge.
 */
function DialogoFacturas({ raiz, usuario, avisar, solicitudes, onListo, onCancelar }) {
  const [filas, setFilas] = useState(null);      // [{ id, nombre, archivo, origen, datos, error, elegida }]
  const [guardando, setGuardando] = useState(false);
  useCerrarConEscape(onCancelar, !guardando);

  /** Lee un PDF y arma su fila con los datos y la compra que le toca. */
  async function leer(nombre, archivo, origen) {
    try {
      const datos = datosDeFactura(nombre, await textoDePdf(archivo));
      const abiertas = comprasAbiertas(solicitudes, datos.cedula);
      return { id: `${nombre}-${Math.random()}`, nombre, archivo, origen, datos, abiertas, elegida: abiertas.length === 1 ? abiertas[0].id : '' };
    } catch (e) { return { id: nombre, nombre, archivo, origen, error: `No se pudo leer: ${e.message}`, abiertas: [] }; }
  }
  useEffect(() => { (async () => {
    const carpeta = await subcarpeta(raiz, CARPETA_FACTURAS);
    const r = [];
    for (const x of await listar(carpeta)) if (x.tipo === 'file' && /\.pdf$/i.test(x.nombre)) r.push(await leer(x.nombre, await x.handle.getFile(), { carpeta, handle: x.handle }));
    setFilas(r);
  })(); }, [raiz]);

  async function subir(lista) {
    const nuevas = [];
    for (const f of lista) nuevas.push(await leer(f.name, f, null));
    setFilas((x) => [...(x || []), ...nuevas]);
  }
  async function pegarTodas() {
    setGuardando(true);
    let ok = 0;
    try {
      for (const f of filas.filter((x) => x.elegida)) {
        const sol = solicitudes.find((s) => s.id === f.elegida);
        try { await asignarFactura(raiz, usuario, sol, f.archivo, f.datos, f.origen); ok++; } catch (e) { avisar(`${f.nombre}: ${e.message}`, 'error'); }
      }
      avisar(`${plural(ok, 'cuenta pegada', 'cuentas pegadas')} a su compra.`);
      onListo();
    } finally { setGuardando(false); }
  }
  const listas = (filas || []).filter((f) => f.elegida).length;
  return (
    <div className="dialogo-fondo" onClick={() => !guardando && onCancelar()}>
      <div className="dialogo dialogo-ancho" style={{ maxWidth: 'none', width: 'min(780px, 94vw)' }} role="dialog" aria-modal="true" aria-labelledby="t-fact" onClick={(e) => e.stopPropagation()}>
        <h2 id="t-fact">Facturas de las compras</h2>
        <p>Las cuentas que dejes en la carpeta <strong>Facturas</strong> o que subas aquí. El panel lee la cédula, el número y el total, y las pega a la compra de esa persona.</p>
        <label className="boton boton-secundario" style={{ cursor: 'pointer', marginBottom: 12 }}>
          Subir cuentas (PDF)
          <input type="file" accept="application/pdf,.pdf" multiple style={{ display: 'none' }} onChange={(e) => { subir([...e.target.files]); e.target.value = ''; }} />
        </label>
        <div className="tarjeta" style={{ maxHeight: 380, overflowY: 'auto' }}>
          {!filas ? <p className="fila-sub" style={{ padding: 16 }}>Leyendo la carpeta Facturas…</p>
            : !filas.length ? <p className="fila-sub" style={{ padding: 16 }}>No hay cuentas en la carpeta Facturas. Súbelas con el botón.</p>
            : filas.map((f) => (
              <div key={f.id} className="fila factura-fila">
                <div className="fila-texto">
                  <span className="fila-titulo">{f.nombre}</span>
                  {f.error ? <span className="fila-sub pista-mala">{f.error}</span>
                    : <span className="fila-sub numeros">C.C. {f.datos.cedula || '¿?'} · {f.datos.numero || 'sin número'} · {f.datos.total ? `$${f.datos.total.toLocaleString('es-CO')}` : 'sin total'}</span>}
                </div>
                {!f.error && (f.abiertas.length === 0
                  ? <span className="fila-pista pista-mala">Esa cédula no tiene compra abierta</span>
                  : <select value={f.elegida} aria-label={`Compra para ${f.nombre}`} onChange={(e) => setFilas(filas.map((x) => (x.id === f.id ? { ...x, elegida: e.target.value } : x)))}>
                      <option value="">No pegar</option>
                      {f.abiertas.map((s) => <option key={s.id} value={s.id}>{s.id} · {nombreBonito(s.persona.nombre)} · {s.items.map((it) => prendaCorta(it.prenda)).join(', ')}</option>)}
                    </select>)}
              </div>
            ))}
        </div>
        <div className="acciones" style={{ marginTop: 12 }}>
          <button className="boton boton-secundario" disabled={guardando} onClick={onCancelar}>Cerrar</button>
          <button className="boton boton-principal" disabled={guardando || !listas} onClick={pegarTodas}>{guardando ? 'Guardando…' : `Pegar ${plural(listas, 'cuenta', 'cuentas')}`}</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Sección de la ficha de una compra: la cuenta y la autorización firmada.
 * Desde aquí se sube la cuenta (si no llegó por la carpeta) y se completa la autorización con el monto.
 * onGuardado(solicitudNueva) refresca la ficha.
 */
function FacturaDeCompra({ sol, raiz, usuario, avisar, onGuardado }) {
  const f = sol.factura || {};
  const [completar, setCompletar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [totalAMano, setTotalAMano] = useState('');   // si la cuenta no se pudo leer (escaneo, foto), el total se escribe aquí
  /** Guarda el total escrito a mano: queda como si se hubiera leído de la cuenta, y se puede completar la autorización. */
  async function guardarTotal() {
    const v = Number(String(totalAMano).replace(/\D/g, ''));
    if (!v) return;
    setOcupado(true);
    try {
      onGuardado(await guardarCambioSolicitud(raiz, usuario, sol, (x) => {
        x.factura = { ...(x.factura || {}), valor: v, valorAMano: true };
        x.valorFactura = v;
      }, `Escribió a mano el total de la cuenta: $${v.toLocaleString('es-CO')} (no se pudo leer del PDF)`));
      setTotalAMano('');
      avisar(`Total guardado: $${v.toLocaleString('es-CO')}.`);
    } catch (e) { avisar(`No se pudo guardar: ${e.message}`, 'error'); } finally { setOcupado(false); }
  }
  async function subirCuenta(archivo) {
    if (!archivo) return;
    setOcupado(true);
    try {
      const datos = datosDeFactura(archivo.name, await textoDePdf(archivo));
      if (datos.cedula && datos.cedula !== sol.persona.cedula) avisar(`Ojo: la cuenta dice C.C. ${datos.cedula} y la compra es de ${sol.persona.cedula}.`, 'error');
      onGuardado(await asignarFactura(raiz, usuario, sol, archivo, datos, null));
      avisar(`Cuenta ${datos.numero || ''} pegada${datos.total ? ` por $${datos.total.toLocaleString('es-CO')}` : ''}.`);
    } catch (e) { avisar(`No se pudo leer la cuenta: ${e.message}`, 'error'); } finally { setOcupado(false); }
  }
  return (
    <section>
      <h3>Cuenta y autorización de descuento</h3>
      <div className="tarjeta">
        <div className="item-ficha">
          <span className={`punto ${f.archivo ? 'hecho' : ''}`} aria-hidden="true">{f.archivo && <Icono nombre="listo" tamano={13} />}</span>
          <div className="fila-texto">
            <span className="item-titulo">La cuenta (factura)</span>
            <span className="fila-sub">{f.archivo ? `${f.numero || ''} · ${f.valor ? `$${Number(f.valor).toLocaleString('es-CO')}${f.valorAMano ? ' (escrito a mano)' : ''}` : 'sin total'} · ${f.archivo}` : 'Déjala en la carpeta Facturas (botón “Facturas” de Compra) o súbela aquí.'}</span>
            {/* La cuenta llegó pero no se le pudo leer el total: se escribe mirando el PDF, para no quedar bloqueada */}
            {f.archivo && !f.valor && (
              <span className="fila-sub" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
                No se pudo leer el total. Escríbelo mirando la cuenta:
                <input aria-label="Total de la cuenta" inputMode="numeric" placeholder="Ej. 129834" style={{ width: 130 }} value={totalAMano}
                       onChange={(e) => setTotalAMano(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && guardarTotal()} />
                <button className="boton boton-suave" disabled={ocupado || !Number(totalAMano)} onClick={guardarTotal}>Guardar total</button>
              </span>
            )}
          </div>
          <label className="boton boton-secundario" style={{ cursor: 'pointer' }}>
            {ocupado ? 'Leyendo…' : f.archivo ? 'Cambiar' : 'Subir cuenta'}
            <input type="file" accept="application/pdf,.pdf" style={{ display: 'none' }} disabled={ocupado} onChange={(e) => { subirCuenta(e.target.files[0]); e.target.value = ''; }} />
          </label>
        </div>
        <div className="item-ficha">
          <span className={`punto ${f.autorizacion ? 'hecho' : ''}`} aria-hidden="true">{f.autorizacion && <Icono nombre="listo" tamano={13} />}</span>
          <div className="fila-texto">
            <span className="item-titulo">Autorización de descuento firmada (FOR-025)</span>
            <span className="fila-sub">{f.autorizacion ? `Completa con el monto · ${f.autorizacion}` : f.archivo ? 'Falta escribirle el monto de la cuenta.' : 'Primero la cuenta: de ahí sale el monto.'}</span>
          </div>
          <button className="boton boton-secundario" disabled={!f.archivo || !f.valor} onClick={() => setCompletar(true)}>{f.autorizacion ? 'Rehacer' : 'Completar con el monto'}</button>
        </div>
      </div>
      {completar && <DialogoCompletarAutorizacion sol={sol} raiz={raiz} usuario={usuario} avisar={avisar} onCancelar={() => setCompletar(false)}
                                                  onListo={(nueva) => { setCompletar(false); onGuardado(nueva); }} />}
    </section>
  );
}

/**
 * Escribe el monto sobre la autorización firmada: toma el PDF que mandó el colaborador
 * (o uno que se suba), muestra cómo queda y deja correrlo con flechas si el escaneo está corrido.
 */
function DialogoCompletarAutorizacion({ sol, raiz, usuario, avisar, onListo, onCancelar }) {
  const f = sol.factura;
  // La autorización puede venir firmada en el formulario (se arma el PDF), en PDF o como foto
  const enApp = sol.datos && sol.datos.for025 && sol.datos.for025.modo === 'app';
  const pdfsDelColaborador = enApp ? [] : (sol.adjuntos || []).filter((a) => /\.(pdf|jpe?g|png|webp)$/i.test(a) && !/^firma/i.test(a));
  const [fuente, setFuente] = useState(pdfsDelColaborador[0] || '');
  const [subido, setSubido] = useState(null);
  const [ajuste, setAjuste] = useState({ dx: 0, dy: 0 });
  const [vista, setVista] = useState(null);      // { url, bytes }
  const [guardando, setGuardando] = useState(false);
  useCerrarConEscape(onCancelar, !guardando);

  // Cada vez que cambia el PDF o el ajuste, se rehace la vista previa
  useEffect(() => {
    let url = null; let vivo = true;
    (async () => {
      try {
        const carpeta = await subcarpeta(await subcarpeta(raiz, C.adjuntos), sol.id);
        let bytes;
        if (enApp && !subido) {
          // Firmada en el formulario: se arma el formato completo con su firma y el monto
          const d = sol.datos.for025;
          const firmaPng = d.firma ? new Uint8Array(await (await (await carpeta.getFileHandle(d.firma)).getFile()).arrayBuffer()) : null;
          bytes = await generarFor025({ ...d, firmaPng, valor: f.valor, numero: f.numero });
        } else {
          const archivo = subido || (fuente ? await (await carpeta.getFileHandle(fuente)).getFile() : null);
          if (!archivo) { setVista(null); return; }
          const base = /\.pdf$/i.test(archivo.name) ? new Uint8Array(await archivo.arrayBuffer()) : await fotoAPdf(archivo);
          bytes = await completarAutorizacion(base, { valor: f.valor, numero: f.numero }, ajuste);
        }
        url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        if (vivo) setVista({ url, bytes });
      } catch (e) { if (vivo) { setVista(null); avisar(`No se pudo abrir el PDF: ${e.message}`, 'error'); } }
    })();
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [fuente, subido, ajuste.dx, ajuste.dy]);

  const mover = (dx, dy) => setAjuste((a) => ({ dx: a.dx + dx, dy: a.dy + dy }));
  async function guardar() {
    setGuardando(true);
    try {
      const nombre = f.archivo.replace(/\.pdf$/i, '-R.pdf');
      const carpeta = await subcarpeta(await subcarpeta(raiz, C.adjuntos), sol.id);
      await escribir(carpeta, nombre, new Blob([vista.bytes], { type: 'application/pdf' }));
      const nueva = await guardarCambioSolicitud(raiz, usuario, sol, (x) => { x.factura = { ...x.factura, autorizacion: nombre, completada: new Date().toISOString() }; },
        `Completó la autorización de descuento con $${Number(f.valor).toLocaleString('es-CO')} (${nombre})`);
      avisar('Autorización completa con el monto.');
      onListo(nueva);
    } catch (e) { avisar(e.message, 'error'); } finally { setGuardando(false); }
  }
  return (
    <div className="dialogo-fondo" onClick={() => !guardando && onCancelar()}>
      <div className="dialogo dialogo-ancho" style={{ maxWidth: 'none', width: 'min(900px, 94vw)', textAlign: 'left' }} role="dialog" aria-modal="true" aria-labelledby="t-comp" onClick={(e) => e.stopPropagation()}>
        <h2 id="t-comp">Completar la autorización · ${Number(f.valor).toLocaleString('es-CO')}</h2>
        <div className="completar-grid">
          <div>
            <p className="fila-sub" style={{ marginTop: 0 }}>Se escribe el monto en “Valor del descuento” y en “($ ___)”, y {f.numero} arriba a la derecha.</p>
            {enApp && !subido && <div className="alerta info" style={{ marginBottom: 10 }}>La firmó en el formulario: el formato se arma completo con su firma y el monto.</div>}
            {enApp && !subido && <label className="boton boton-texto" style={{ cursor: 'pointer', paddingLeft: 0 }}>
              Usar otra (subida)
              <input type="file" accept="application/pdf,.pdf,image/*" style={{ display: 'none' }} onChange={(e) => { if (e.target.files[0]) setSubido(e.target.files[0]); e.target.value = ''; }} />
            </label>}
            {!(enApp && !subido) && <>
            <div className="campo"><label htmlFor="c-fuente">Autorización firmada</label>
              <select id="c-fuente" value={subido ? '__subido' : fuente} onChange={(e) => { setSubido(null); setFuente(e.target.value); }}>
                {pdfsDelColaborador.map((a) => <option key={a} value={a}>{a} (la mandó el colaborador)</option>)}
                {subido && <option value="__subido">{subido.name}</option>}
                {!pdfsDelColaborador.length && !subido && <option value="">— súbela abajo —</option>}
              </select></div>
            <label className="boton boton-texto" style={{ cursor: 'pointer', paddingLeft: 0 }}>
              Subir otra
              <input type="file" accept="application/pdf,.pdf,image/*" style={{ display: 'none' }} onChange={(e) => { if (e.target.files[0]) setSubido(e.target.files[0]); e.target.value = ''; }} />
            </label>
            <p className="fila-sub" style={{ marginBottom: 6 }}>¿Quedó corrido? Muévelo:</p>
            <div className="flechas">
              <span /><button className="boton boton-secundario" onClick={() => mover(0, 4)} aria-label="Subir">↑</button><span />
              <button className="boton boton-secundario" onClick={() => mover(-4, 0)} aria-label="Izquierda">←</button>
              <button className="boton boton-texto" onClick={() => setAjuste({ dx: 0, dy: 0 })}>Centrar</button>
              <button className="boton boton-secundario" onClick={() => mover(4, 0)} aria-label="Derecha">→</button>
              <span /><button className="boton boton-secundario" onClick={() => mover(0, -4)} aria-label="Bajar">↓</button><span />
            </div>
            </>}
          </div>
          <div className="vista-pdf">
            {vista ? <iframe title="Vista previa de la autorización" src={`${vista.url}#toolbar=0&view=FitH`} /> : <p className="fila-sub" style={{ padding: 16 }}>Elige o sube la autorización firmada.</p>}
          </div>
        </div>
        <div className="acciones" style={{ marginTop: 12 }}>
          <button className="boton boton-secundario" disabled={guardando} onClick={onCancelar}>Cancelar</button>
          <button className="boton boton-principal" disabled={guardando || !vista} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar autorización completa'}</button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   FOR-025 FIRMADO EN EL FORMULARIO
   Si el colaborador llenó la autorización en el formulario y firmó en la pantalla,
   en la solicitud viene datos.for025 = { modo: "app", nombre, cedula, expedida, cargo,
   concepto, ciudad, fecha, firma: "firma_for025.png" }. Aquí se arma el PDF completo
   (igual al formato de papel) con el monto de la cuenta.
   ========================================================================== */

/** PDF A4 del FOR-025 lleno: datos del colaborador, su firma y el monto. Devuelve los bytes. */
async function generarFor025({ nombre, cedula, expedida, cargo, concepto, ciudad, fecha, firmaPng, valor, numero }) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  const pag = doc.addPage([595, 842]);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const negro = rgb(0, 0, 0); const tinta = rgb(0.06, 0.13, 0.45);
  const M = 50; const ancho = 595 - 2 * M;
  const linea = (x1, y1, x2, y2, g = 0.75) => pag.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: g, color: negro });
  const caja = (x, y, w, h) => pag.drawRectangle({ x, y, width: w, height: h, borderColor: negro, borderWidth: 0.75 });
  const escribirT = (t, x, y, tam = 10, f = normal, color = negro) => pag.drawText(String(t || ''), { x, y, size: tam, font: f, color });
  const centrado = (t, x, w, y, tam, f) => escribirT(t, x + (w - f.widthOfTextAtSize(t, tam)) / 2, y, tam, f);
  const monto = valor ? Number(valor).toLocaleString('es-CO') : '';

  // Encabezado como el original (SC-ERP-GHU-FOR-025 Versión 01), 2 columnas x 2 filas:
  //   [logo                         | SUPERTIENDAS CAÑAVERAL S.A.S                ]
  //   [SC-ERP-GHU-FOR-025 Versión 01 | FORMATO AUTORIZACIÓN DE DESCUENTO POR NÓMINA]
  const yC = 842 - 45 - 74; const col = 160; const fila = 30; // alto de la fila de abajo
  caja(M, yC, ancho, 74); linea(M + col, yC, M + col, yC + 74); linea(M, yC + fila, M + ancho, yC + fila);
  try {
    const logo = await doc.embedPng(await (await fetch(window.LOGO_FORMATO)).arrayBuffer());
    const h = 36, w = (logo.width / logo.height) * h;
    pag.drawImage(logo, { x: M + (col - w) / 2, y: yC + fila + (44 - h) / 2, width: w, height: h });
  } catch (e) { centrado('Supertiendas Cañaveral', M, col, yC + fila + 16, 11, negrita); }
  centrado('SC-ERP-GHU-FOR-025', M, col, yC + 17, 9.5, negrita);
  centrado('Versión 01', M, col, yC + 6, 9.5, negrita);
  centrado('SUPERTIENDAS CAÑAVERAL S.A.S', M + col, ancho - col, yC + fila + 18, 10.5, negrita);
  centrado('FORMATO AUTORIZACIÓN DE DESCUENTO POR NÓMINA', M + col, ancho - col, yC + 11, 10.5, negrita);

  // Caja de datos
  let y = yC - 22 - 64;
  caja(M, y, ancho, 64);
  escribirT('Nombre del trabajador', M + 10, y + 46, 10); escribirT(':', M + 150, y + 46, 10); escribirT(nombre, M + 162, y + 46, 11, negrita, tinta);
  escribirT('Valor del descuento', M + 10, y + 28, 10); escribirT(': $', M + 150, y + 28, 10); escribirT(monto, M + 170, y + 28, 12, negrita, tinta);
  escribirT('Número de cuotas', M + 10, y + 10, 10); escribirT(':', M + 150, y + 10, 10);
  linea(M + 162, y + 44, M + 400, y + 44, 0.5); linea(M + 165, y + 26, M + 320, y + 26, 0.5); linea(M + 162, y + 8, M + 240, y + 8, 0.5);

  /**
   * Párrafo con partes normales y partes llenas (en tinta azul y subrayadas), cortado
   * en renglones del ancho de la hoja. partes: [texto], [{ v: valor, min: ancho mínimo }]
   * o [{ negrita: texto }] (texto fijo en negrita, como "PARÁGRAFO:").
   */
  const parrafo = (partes, yInicio, tam = 10, interlinea = 15.5) => {
    const piezas = [];
    partes.forEach((p) => {
      if (typeof p === 'string') p.split(/(\s+)/).filter(Boolean).forEach((w) => piezas.push({ t: w, f: normal }));
      else if (p.negrita) p.negrita.split(/(\s+)/).filter(Boolean).forEach((w) => piezas.push({ t: w, f: negrita }));
      else piezas.push({ t: p.v || '', f: negrita, lleno: true, min: p.min || 60 });
    });
    let x = M; let yy = yInicio;
    for (const pz of piezas) {
      const w = pz.lleno ? Math.max(pz.min, pz.f.widthOfTextAtSize(pz.t, tam) + 10) : pz.f.widthOfTextAtSize(pz.t, tam);
      if (x + w > M + ancho && !/^\s+$/.test(pz.t)) { x = M; yy -= interlinea; }
      if (x === M && /^\s+$/.test(pz.t)) continue;
      if (pz.lleno) { linea(x, yy - 2, x + w, yy - 2, 0.5); escribirT(pz.t, x + 5, yy, tam + 0.5, negrita, tinta); } else escribirT(pz.t, x, yy, tam, pz.f);
      x += w;
    }
    return yy - interlinea;
  };
  y -= 26;
  y = parrafo([{ v: nombre, min: 300 }, ', mayor de edad, identificado con la cédula de ciudadanía No. ', { v: cedula, min: 110 }, ' expedida en ', { v: expedida, min: 110 },
    ', obrando en propio nombre y en calidad de empleado de SUPERTIENDAS CAÑAVERAL S.A.S, identificada con el NIT No.805.028.041-4, con el cargo de ',
    { v: cargo, min: 160 }, ', por medio de la presente autorizo expresamente a mi empleador SUPERTIENDAS CAÑAVERAL S.A.S para que descuente el valor de ',
    { v: '', min: 210 }, ' ($ ', { v: monto, min: 90 }, '), en ', { v: '', min: 40 }, ' cuotas ', { v: '', min: 110 }, ', cada una por la suma de ', { v: '', min: 200 }, ' ($ ', { v: '', min: 90 }, ').'], y);
  y -= 6;
  y = parrafo(['Esta autorización, se hace conforme a lo estipulado en el artículo 149 y 151 del Código Sustantivo de Trabajo y teniendo en cuenta que ', { v: concepto, min: ancho - 10 }], y);
  for (let i = 0; i < 3; i++) { linea(M, y - 2, M + ancho, y - 2, 0.5); y -= 15.5; }
  y -= 4;
  y = parrafo([{ negrita: 'PARÁGRAFO:' }, ' En caso de que mi contrato de trabajo termine por cualquier causa o motivo (despido o renuncia), autorizo de manera libre y expresa a SUPERTIENDAS CAÑAVERAL S.A.S, para que descuente de mi salario, de las prestaciones sociales legales y extralegales, de las vacaciones, bonificaciones e indemnizaciones de cualquier naturaleza y/o de cualquier remuneración adicional que se llegare a incluir en mi liquidación definitiva, aquellas sumas insolutas a favor de la misma que me encuentre adeudando para el momento de la finalización del contrato de trabajo.'], y, 9.5, 14);
  const [a, m, d] = String(fecha || '').slice(0, 10).split('-');
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  y -= 6;
  y = parrafo(['En constancia de lo anterior y en señal de plena conformidad y aceptación, se firma en la ciudad de ', { v: ciudad, min: 90 }, ' el día ', { v: d ? String(Number(d)) : '', min: 30 },
    ' del mes ', { v: m ? meses[Number(m) - 1] : '', min: 70 }, ' del año ', { v: a || '', min: 45 }, ' por parte del trabajador.'], y);
  y -= 10;
  escribirT('TRABAJADOR,', M, y, 10);
  y -= 58;
  if (firmaPng) {
    const firma = await doc.embedPng(firmaPng);
    const w = 170, h = Math.min(56, (firma.height / firma.width) * w);
    pag.drawImage(firma, { x: M + 4, y: y + 2, width: (firma.width / firma.height) * h, height: h });
  }
  linea(M, y, M + 230, y);
  escribirT(`Nombre Completo: `, M, y - 14, 10); escribirT(nombre, M + 92, y - 14, 10, negrita, tinta);
  escribirT('C.C. No. ', M, y - 30, 10); escribirT(cedula, M + 46, y - 30, 10, negrita, tinta);
  if (numero) escribirT(numero, 595 - M - negrita.widthOfTextAtSize(numero, 13), 842 - 30, 13, negrita, tinta);
  // Pie como el original, con el sello de aprobación a la derecha de la fecha de actualización
  const anchoSello = 30;
  escribirT('Fecha de Elaboración: 22/07/2021', M, 40, 8.5);
  escribirT('Fecha de Actualización: N/A', 595 - M - anchoSello - 4 - normal.widthOfTextAtSize('Fecha de Actualización: N/A', 8.5), 40, 8.5);
  try {
    const sello = await doc.embedPng(await (await fetch(window.SELLO_FOR025)).arrayBuffer());
    pag.drawImage(sello, { x: 595 - M - anchoSello, y: 40 - 10, width: anchoSello, height: (sello.height / sello.width) * anchoSello });
  } catch (e) { /* sin sello si no está la imagen */ }
  return await doc.save();
}

/**
 * Si el colaborador mandó la autorización como FOTO (jpg/png), se vuelve PDF A4
 * (la foto a lo ancho de la hoja) para poder escribirle el monto encima.
 */
async function fotoAPdf(archivo) {
  const { PDFDocument } = PDFLib;
  const doc = await PDFDocument.create();
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const esPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  let img;
  try { img = esPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes); }
  catch (e) { // otros formatos (webp, heic convertido…): se pasan por un canvas a JPG
    const bmp = await createImageBitmap(archivo); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    img = await doc.embedJpg(new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9))).arrayBuffer()));
  }
  const pag = doc.addPage([595, 842]);
  const escala = Math.min(595 / img.width, 842 / img.height);
  pag.drawImage(img, { x: (595 - img.width * escala) / 2, y: 842 - img.height * escala, width: img.width * escala, height: img.height * escala });
  return await doc.save();
}
