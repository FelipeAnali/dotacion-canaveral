/* ==========================================================================
   DOCUMENTOS
   - Formato SC-ERP-GHU-FOR-020 Versión 003, IGUAL al de los Excel (misma
     cuadrícula, mismos textos, mismo logo). Se imprime / guarda como PDF.
   - Adjuntos: fotos y PDF que manda el colaborador o la sede (y la factura).
     Viven en Adjuntos/<número>/ dentro de la carpeta Dotacion.
   - Plano SDO para el ERP: las solicitudes ENTREGADAS entre dos fechas,
     en las mismas 15 columnas de la hoja PLANO_SDO de los Excel.
   ========================================================================== */

/* ---------- Utilidades de estos documentos ---------- */

/** "2026-12-09" o ISO → "09/12/2026" (como se ve en el formato del Excel). */
function fechaDMA(valor) {
  if (!valor) return '';
  const [a, m, d] = String(valor).slice(0, 10).split('-');
  return d && m && a ? `${d}/${m}/${a}` : String(valor);
}

/**
 * Busca el código del ítem y el código del color de una prenda pedida.
 * Las solicitudes guardan el nombre del ERP ("DOTA.JEAN DAMA…") y la talla;
 * el catálogo dice qué código es y en qué color existe esa talla.
 * Devuelve una función (nombreErp, talla) → { cod, color } (vacíos si no está).
 */
function crearBuscadorPrenda(catalogo) {
  if (!catalogo) return () => ({ cod: '', color: '' });
  const idx = indexarCatalogo(catalogo);
  const porNombre = new Map(catalogo.prendas.map((p) => [p.nombreErp.trim().toUpperCase(), p]));
  return (nombre, talla) => {
    const p = porNombre.get(String(nombre || '').trim().toUpperCase());
    if (!p) return { cod: '', color: '' };
    const t = String(talla || '').trim().toUpperCase();
    const tallas = idx.tallasPorCod.get(p.cod) || [];
    const hallada = tallas.find((x) => String(x.talla).toUpperCase() === (t === 'N/A' || t === 'ÚNICA' || t === 'UNICA' ? 'U' : t)) || tallas[0];
    return { cod: p.cod, color: hallada ? hallada.color : '' };
  };
}

/** Lo que va en la columna ELEMENTO del formato: "DOTA.JEAN DAMA CLASICO CANAVERAL OSCURO - AZU". */
const elementoFormato = (nombre, color) => (color ? `${nombre} - ${color}` : nombre);
/** Las prendas de talla única salen como en el Excel: "N/A (única)". */
const tallaFormato = (t) => (String(t || '').toUpperCase() === 'U' ? 'N/A (única)' : t || '');

/* ---------- Formato SC-ERP-GHU-FOR-020 ---------- */

/**
 * Convierte una solicitud en los datos del formato.
 * persona: el .json de Personas (trae la fecha de ingreso); puede ser null.
 */
function datosFormatoSolicitud(sol, persona, buscar) {
  const p = sol.persona;
  return {
    id: sol.id,
    nombre: p.nombre, cedula: p.cedula, cargo: p.cargo, ccosto: p.ccosto, sede: p.sede,
    fechaIngreso: persona && persona.fechaIngreso,
    fechaEntrega: (sol.fechas && sol.fechas.entregada) || (sol.cita && sol.cita.fecha) || '',
    tipo: sol.subtipo,
    conReintegro: sol.proceso === 'cambio',  // T.REINT: la talla que devuelve (solo cambio de talla y deterioro)
    items: sol.items.map((it) => {
      const { color } = buscar(it.prenda, it.talla);
      return { elemento: elementoFormato(it.prenda, it.color || color), treint: it.tallaActual || '', cant: it.cant || 1, talla: tallaFormato(it.talla), obs: '' };
    }),
  };
}

/* Anchos de las columnas A a I del Excel (en caracteres) y alto de las filas 1 a 31 (en puntos).
   Se copian tal cual para que la hoja salga con las mismas proporciones. */
const ANCHOS_FORMATO = [16.3, 18.6, 9.1, 13.1, 11.4, 12.9, 9.6, 14.0, 13.9];
const ALTOS_FORMATO = { 1: 14.25, 2: 24, 3: 20.25, 4: 21, 5: 15, 6: 17.65, 7: 30.75, 8: 15, 9: 14.45, 10: 30.75, 11: 18.75, 12: 15, 25: 15.2, 26: 15, 27: 105, 28: 15, 29: 24.75, 30: 13.5, 31: 74.25 };
const FILAS_ELEMENTOS = 12; // filas 13 a 24 del Excel

const TEXTO_DECLARACION = 'Me comprometo a utilizar de forma correcta la dotación entregada a mi cargo, de acuerdo en lo establecido en el Decreto 1978 de 1989 Art. 7° Los beneficiarios de la dotación de calzado y vestido de labor quedan obligados a recibirlos debidamente y a destinarlos a su uso en las labores propias de su oficio so pena de liberar a la empresa de la obligación correspondiente.\nAl finalizar su contrato laboral con la empresa el trabajador debe devolver este carné para efecto de paz y salvo y en caso de daño parcial o total o pérdida bajo cualquier circnstancia asimiré los gastos de reposición.';

/**
 * Una hoja del formato. Copia la cuadrícula del Excel (A1:I31, el área de impresión):
 * encabezado con logo, I. Información solicitante, II. Entrega de dotación (12 renglones),
 * carné, III. Declaraciones, firma, cédula y "En caso de no entrega justifique".
 */
function FormatoOficial({ d }) {
  const alto = (n) => ({ height: `${ALTOS_FORMATO[n] || 12.6}pt` });
  const elementos = [...d.items.slice(0, FILAS_ELEMENTOS)];
  while (elementos.length < FILAS_ELEMENTOS) elementos.push(null);
  return (
    <div className="formato-oficial">
      <table>
        <colgroup>{ANCHOS_FORMATO.map((w, i) => <col key={i} style={{ width: `${(w / 118.9) * 100}%` }} />)}</colgroup>
        <tbody>
          <tr style={alto(1)}>
            <td colSpan={3} rowSpan={4} className="fo-logo">
              <img src={window.LOGO_FORMATO} alt="Supertiendas Cañaveral" />
              <div>SC-ERP-GHU-FOR-020<br />Version 003</div>
            </td>
            <td colSpan={6} rowSpan={2} className="fo-titulo">SUPERTIENDAS CAÑAVERAL S.A.S</td>
          </tr>
          <tr style={alto(2)} />
          <tr style={alto(3)}><td colSpan={6} rowSpan={2} className="fo-titulo">FORMATO DE ENTREGA DE DOTACIÓN</td></tr>
          <tr style={alto(4)} />
          <tr style={alto(5)}><td colSpan={9} /></tr>
          <tr style={alto(6)}><td colSpan={9} className="fo-seccion">I. INFORMACIÓN SOLICITANTE</td></tr>
          <tr style={alto(7)}>
            <td colSpan={3} className="fo-rotulo">NOMBRE COMPLETO COLABORADOR</td><td colSpan={3}>{d.nombre}</td>
            <td colSpan={2} className="fo-rotulo">NUMERO DE DOCUMENTO</td><td>{d.cedula}</td>
          </tr>
          <tr style={alto(8)}>
            <td colSpan={3} className="fo-rotulo">CARGO</td><td colSpan={3}>{d.cargo}</td>
            <td colSpan={2} className="fo-rotulo">FECHA DE INGRESO</td><td>{fechaDMA(d.fechaIngreso)}</td>
          </tr>
          <tr style={alto(9)}>
            <td colSpan={3} className="fo-rotulo">CENTRO DE COSTOS</td><td colSpan={3}>{d.ccosto}</td>
            <td colSpan={2} className="fo-rotulo">FECHA DE ENTREGA</td><td>{fechaDMA(d.fechaEntrega)}</td>
          </tr>
          <tr style={alto(10)}>
            <td className="fo-rotulo">SEDE</td><td colSpan={5}>{d.sede}</td>
            <td colSpan={2} className="fo-rotulo">TIPO DE VINCULACION</td><td>{d.tipo}</td>
          </tr>
          <tr style={alto(11)}><td colSpan={9} className="fo-seccion">II. ENTREGA DE DOTACIÓN</td></tr>
          <tr style={alto(12)} className="fo-cabecera">
            <td colSpan={3}>ELEMENTO</td><td>{d.conReintegro ? 'T.REINT' : ''}</td><td>CANT.</td><td>TALLA</td><td colSpan={3}>OBSERVACIONES</td>
          </tr>
          {elementos.map((it, i) => (
            <tr key={i} style={alto(13 + i)} className="fo-elemento">
              <td colSpan={3}>{it ? it.elemento : ''}</td><td>{it ? it.treint : ''}</td><td>{it ? it.cant : ''}</td><td>{it ? it.talla : ''}</td><td colSpan={3}>{it ? it.obs : ''}</td>
            </tr>
          ))}
          <tr style={alto(25)}>
            <td colSpan={4} className="fo-rotulo fo-derecha">CARNÉ</td><td className="fo-centro"><b>SI ___</b></td><td className="fo-centro"><b>NO _X_</b></td><td colSpan={3} />
          </tr>
          <tr style={alto(26)}><td colSpan={9} className="fo-seccion">III. DECLARACIONES Y AUTORIZACIONES</td></tr>
          <tr style={alto(27)}><td colSpan={9} className="fo-declaracion">{TEXTO_DECLARACION}</td></tr>
          <tr style={alto(28)}><td colSpan={6} className="fo-rotulo fo-centro">FIRMA DEL COLABORADOR</td><td colSpan={3} className="fo-rotulo fo-centro">No. CÉDULA</td></tr>
          <tr style={alto(29)}><td colSpan={6} /><td colSpan={3} className="fo-centro">{d.cedula}</td></tr>
          <tr style={alto(30)}><td colSpan={9} className="fo-seccion">EN CASO DE NO ENTREGA JUSTIFIQUE</td></tr>
          <tr style={alto(31)}><td colSpan={9} /></tr>
        </tbody>
      </table>
    </div>
  );
}

/* ---------- FOR-020 en PDF (uno por persona, para la entrega masiva) ---------- */

/** Helvetica del PDF solo escribe letras latinas: lo demás (emojis, comillas raras) se cambia para que no falle. */
const textoPdf = (t) => String(t == null ? '' : t).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\n\x20-\xFF]/g, '?');

/**
 * Arma el PDF (A4) del formato SC-ERP-GHU-FOR-020 de una persona con pdf-lib, copiando la
 * misma cuadrícula de FormatoOficial (anchos y altos del Excel). d = datosFormatoSolicitud(...).
 * logoPng: bytes del logo (se pasan una vez para no leerlo en cada persona). Devuelve los bytes.
 */
async function pdfFormatoEntrega(d, logoPng) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle(`Formato de entrega de dotación ${d.cedula}`);
  const pag = doc.addPage([595.28, 841.89]);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const M = 28.35;                       // margen de 10 mm, como al imprimir
  const ancho = 595.28 - 2 * M;
  const totalAnchos = ANCHOS_FORMATO.reduce((a, b) => a + b, 0);
  const xCol = [M]; ANCHOS_FORMATO.forEach((w) => xCol.push(xCol[xCol.length - 1] + (w / totalAnchos) * ancho));
  const altoFila = (n) => ALTOS_FORMATO[n] || 12.6;
  const yFila = { 1: 841.89 - M };       // borde de arriba de cada fila (1 a 32)
  for (let n = 1; n <= 31; n++) yFila[n + 1] = yFila[n] - altoFila(n);
  const GRIS = rgb(0.75, 0.75, 0.75), GRIS_CLARO = rgb(0.95, 0.95, 0.95), NEGRO = rgb(0, 0, 0);

  /** Parte el texto en renglones que quepan en el ancho. */
  function renglones(texto, fuente, tam, w) {
    const salida = [];
    for (const parrafo of textoPdf(texto).split('\n')) {
      let actual = '';
      for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
        const prueba = actual ? `${actual} ${palabra}` : palabra;
        if (fuente.widthOfTextAtSize(prueba, tam) <= w || !actual) actual = prueba; else { salida.push(actual); actual = palabra; }
      }
      salida.push(actual);
    }
    return salida;
  }
  /**
   * Una celda: fila n (con rowSpan), columna c (0 a 8, con colSpan). Pinta fondo y borde y escribe
   * el texto centrado en alto; si no cabe, baja la letra hasta 5.5 pt.
   */
  function celda(n, c, texto = '', { col = 1, filas = 1, fondo = null, bold = false, tam = 9, alinear = 'izq', relleno = 3 } = {}) {
    const x = xCol[c], w = xCol[c + col] - x, arriba = yFila[n], h = arriba - yFila[n + filas];
    pag.drawRectangle({ x, y: arriba - h, width: w, height: h, borderColor: NEGRO, borderWidth: 0.75, ...(fondo ? { color: fondo } : {}) });
    if (texto === '' || texto == null) return;
    const fuente = bold ? negrita : normal;
    let t = tam, lineas = renglones(texto, fuente, t, w - 2 * relleno);
    while (t > 5.5 && (lineas.length * t * 1.15 > h - 2 || lineas.some((l) => fuente.widthOfTextAtSize(l, t) > w - 2 * relleno))) {
      t -= 0.5; lineas = renglones(texto, fuente, t, w - 2 * relleno);
    }
    const alto = lineas.length * t * 1.15;
    let y = arriba - (h - alto) / 2 - t;
    for (const l of lineas) {
      const lw = fuente.widthOfTextAtSize(l, t);
      const xt = alinear === 'centro' ? x + (w - lw) / 2 : alinear === 'der' ? x + w - relleno - lw : x + relleno;
      pag.drawText(l, { x: xt, y: y + t * 0.15, size: t, font: fuente, color: NEGRO });
      y -= t * 1.15;
    }
  }
  const rotulo = { fondo: GRIS, bold: true, tam: 9.5 };
  const seccion = { fondo: GRIS_CLARO, bold: true, tam: 9.5, alinear: 'centro' };

  // Encabezado: logo + código a la izquierda (A1:C4), títulos a la derecha
  celda(1, 0, '', { col: 3, filas: 4 });
  if (logoPng) {
    const logo = await doc.embedPng(logoPng);
    const w = (xCol[3] - xCol[0]) * 0.62, h = w * (logo.height / logo.width);
    pag.drawImage(logo, { x: xCol[0] + ((xCol[3] - xCol[0]) - w) / 2, y: yFila[1] - 3 - h, width: w, height: h });
  }
  for (const [i, l] of ['SC-ERP-GHU-FOR-020', 'Version 003'].entries()) {
    const lw = normal.widthOfTextAtSize(l, 8.5);
    pag.drawText(l, { x: xCol[0] + ((xCol[3] - xCol[0]) - lw) / 2, y: yFila[5] + 13 - i * 10, size: 8.5, font: normal, color: NEGRO });
  }
  celda(1, 3, 'SUPERTIENDAS CAÑAVERAL S.A.S', { col: 6, filas: 2, bold: true, tam: 12.5, alinear: 'centro' });
  celda(3, 3, 'FORMATO DE ENTREGA DE DOTACIÓN', { col: 6, filas: 2, bold: true, tam: 12.5, alinear: 'centro' });
  celda(5, 0, '', { col: 9 });
  // I. Información solicitante
  celda(6, 0, 'I. INFORMACIÓN SOLICITANTE', { col: 9, ...seccion });
  celda(7, 0, 'NOMBRE COMPLETO COLABORADOR', { col: 3, ...rotulo }); celda(7, 3, d.nombre, { col: 3 });
  celda(7, 6, 'NUMERO DE DOCUMENTO', { col: 2, ...rotulo }); celda(7, 8, d.cedula);
  celda(8, 0, 'CARGO', { col: 3, ...rotulo }); celda(8, 3, d.cargo, { col: 3 });
  celda(8, 6, 'FECHA DE INGRESO', { col: 2, ...rotulo }); celda(8, 8, fechaDMA(d.fechaIngreso));
  celda(9, 0, 'CENTRO DE COSTOS', { col: 3, ...rotulo }); celda(9, 3, d.ccosto, { col: 3 });
  celda(9, 6, 'FECHA DE ENTREGA', { col: 2, ...rotulo }); celda(9, 8, fechaDMA(d.fechaEntrega));
  celda(10, 0, 'SEDE', rotulo); celda(10, 1, d.sede, { col: 5 });
  celda(10, 6, 'TIPO DE VINCULACION', { col: 2, ...rotulo }); celda(10, 8, d.tipo);
  // II. Entrega de dotación: cabecera y 12 renglones
  celda(11, 0, 'II. ENTREGA DE DOTACIÓN', { col: 9, ...seccion });
  const cab = { fondo: GRIS, bold: true, tam: 9.5, alinear: 'centro' };
  celda(12, 0, 'ELEMENTO', { col: 3, ...cab }); celda(12, 3, d.conReintegro ? 'T.REINT' : '', cab);
  celda(12, 4, 'CANT.', cab); celda(12, 5, 'TALLA', cab); celda(12, 6, 'OBSERVACIONES', { col: 3, ...cab });
  for (let i = 0; i < FILAS_ELEMENTOS; i++) {
    const it = d.items[i]; const n = 13 + i; const e = { tam: 8, alinear: 'centro', relleno: 2 };
    celda(n, 0, it ? it.elemento : '', { col: 3, ...e }); celda(n, 3, it ? it.treint : '', e);
    celda(n, 4, it ? it.cant : '', e); celda(n, 5, it ? it.talla : '', e); celda(n, 6, it ? it.obs : '', { col: 3, ...e });
  }
  // Carné, declaraciones, firma y "en caso de no entrega"
  celda(25, 0, 'CARNÉ', { col: 4, ...rotulo, alinear: 'der' }); celda(25, 4, 'SI ___', { bold: true, alinear: 'centro' });
  celda(25, 5, 'NO _X_', { bold: true, alinear: 'centro' }); celda(25, 6, '', { col: 3 });
  celda(26, 0, 'III. DECLARACIONES Y AUTORIZACIONES', { col: 9, ...seccion });
  celda(27, 0, TEXTO_DECLARACION, { col: 9, alinear: 'centro', relleno: 8 });
  celda(28, 0, 'FIRMA DEL COLABORADOR', { col: 6, ...rotulo, alinear: 'centro' }); celda(28, 6, 'No. CÉDULA', { col: 3, ...rotulo, alinear: 'centro' });
  celda(29, 0, '', { col: 6 }); celda(29, 6, d.cedula, { col: 3, alinear: 'centro' });
  celda(30, 0, 'EN CASO DE NO ENTREGA JUSTIFIQUE', { col: 9, ...seccion });
  celda(31, 0, '', { col: 9 });
  return doc.save();
}

/** Nombre de carpeta válido en Windows (sin \ / : * ? " < > |). */
const nombreCarpeta = (t) => String(t || 'SIN SEDE').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'SIN SEDE';

/**
 * Un .zip con un PDF del FOR-020 por persona: una carpeta por sede y cada archivo con la cédula
 * (1112778899.pdf). sols: solicitudes (o personas de una ronda vestidas de solicitud).
 * Lee de Personas la fecha de ingreso. alAvanzar(hechos, total) para mostrar el avance.
 */
async function zipFormatosPorSede(sols, raiz, catalogo, alAvanzar = () => {}) {
  const buscar = crearBuscadorPrenda(catalogo);
  const logoPng = await (await fetch(window.LOGO_FORMATO)).arrayBuffer();
  const carpetaPersonas = await subcarpeta(raiz, C.personas);
  const zip = new JSZip();
  let hechos = 0;
  for (const s of sols) {
    const persona = await leerJson(carpetaPersonas, archivoPersona(s.persona.cedula));
    const bytes = await pdfFormatoEntrega(datosFormatoSolicitud(s, persona, buscar), logoPng);
    zip.folder(nombreCarpeta(s.persona.sede)).file(`${s.persona.cedula}.pdf`, bytes);
    hechos += 1; if (hechos % 10 === 0 || hechos === sols.length) alAvanzar(hechos, sols.length);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

/**
 * Hoja de formatos para imprimir o guardar en PDF. Recibe una solicitud o una lista
 * (formatos en lote): cada una sale en su propia hoja. Lee de Personas la fecha de ingreso.
 */
function HojaFormato({ sol, raiz, catalogo, onCerrar }) {
  useCerrarConEscape(onCerrar);
  const lista = Array.isArray(sol) ? sol : [sol];
  const [personas, setPersonas] = useState(null);
  useEffect(() => { (async () => {
    const carpeta = await subcarpeta(raiz, C.personas);
    const m = {};
    for (const s of lista) m[s.persona.cedula] = await leerJson(carpeta, archivoPersona(s.persona.cedula));
    setPersonas(m);
  })(); }, [sol]);
  const buscar = useMemo(() => crearBuscadorPrenda(catalogo), [catalogo]);
  // Se pinta directo en <body> (fuera del panel) para que al imprimir salgan SOLO los formatos
  return ReactDOM.createPortal(
    <div className="hoja-formato-fondo" onClick={onCerrar}>
      <div className="hoja-formato" onClick={(e) => e.stopPropagation()}>
        <div className="barra-formato">
          <strong>{lista.length === 1 ? `Formato de entrega · ${lista[0].id}` : `${lista.length} formatos de entrega (uno por hoja)`}</strong>
          <div className="acciones">
            <button className="boton boton-principal" disabled={!personas} onClick={() => window.print()}>Imprimir / Guardar PDF</button>
            <button className="boton boton-secundario" onClick={onCerrar}>Cerrar</button>
          </div>
        </div>
        {!personas ? <p style={{ padding: 20 }}>Preparando…</p>
          : lista.map((s) => <FormatoOficial key={s.id} d={datosFormatoSolicitud(s, personas[s.persona.cedula], buscar)} />)}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Adjuntos (fotos, formatos y facturas) ---------- */

const EXT_IMAGEN = /\.(jpe?g|png|webp|gif|bmp|heic)$/i;
/** Tipo de archivo para mostrarlo bien (las fotos del celular a veces no traen tipo). */
const tipoArchivo = (nombre) => (EXT_IMAGEN.test(nombre) ? 'imagen' : /\.pdf$/i.test(nombre) ? 'pdf' : 'otro');
const MIME = { imagen: 'image/jpeg', pdf: 'application/pdf', otro: 'application/octet-stream' };

/**
 * Muestra los adjuntos de una solicitud o novedad: las fotos en miniatura y los PDF
 * con su botón. Al tocar uno se abre grande en otra pestaña.
 * Busca los archivos en Adjuntos/<id>/; si alguno no llegó, lo dice.
 */
function VerAdjuntos({ raiz, id, nombres, vacio }) {
  const [archivos, setArchivos] = useState(null);
  useEffect(() => {
    let urls = [];
    (async () => {
      const carpeta = await subcarpeta(await subcarpeta(raiz, C.adjuntos), id);
      const r = [];
      for (const nombre of nombres) {
        const tipo = tipoArchivo(nombre);
        try {
          const f = await (await carpeta.getFileHandle(nombre)).getFile();
          // Para imágenes se deja que el navegador reconozca el tipo; el PDF necesita el tipo exacto
          const url = URL.createObjectURL(tipo === 'pdf' ? new Blob([f], { type: MIME.pdf }) : f);
          urls.push(url);
          r.push({ nombre, tipo, url, peso: f.size });
        } catch (e) { r.push({ nombre, tipo, falta: true }); }
      }
      setArchivos(r);
    })();
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [raiz, id, nombres.join('|')]);

  if (!nombres.length) return <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>{vacio || 'No trae adjuntos.'}</p>;
  if (!archivos) return <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Buscando los archivos…</p>;
  const abrir = (a) => a.url && window.open(a.url, '_blank', 'noopener');
  return (
    <div className="adjuntos">
      {archivos.map((a) => (
        <button key={a.nombre} type="button" className={`adjunto ${a.falta ? 'falta' : ''}`} disabled={a.falta} onClick={() => abrir(a)}
                title={a.falta ? 'Este archivo no llegó a la carpeta' : 'Abrir en otra pestaña'}>
          {a.tipo === 'imagen' && !a.falta ? <img src={a.url} alt={`Foto ${a.nombre}`} />
            : <span className="adjunto-icono"><Icono nombre="archivo" tamano={30} /><small>{a.tipo === 'pdf' ? 'PDF' : 'Archivo'}</small></span>}
          <span className="adjunto-nombre">{a.falta ? `No llegó: ${a.nombre}` : a.nombre}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Mueve los adjuntos que llegaron con un .json de Recibidos (en Recibidos/Adjuntos/)
 * a Adjuntos/<id>/. Devuelve los nombres que no encontró (para avisar).
 */
async function moverAdjuntosRecibidos(raiz, id, nombres) {
  const faltan = [];
  if (!nombres || !nombres.length) return faltan;
  const origen = await subcarpeta(await subcarpeta(raiz, C.recibidos), C.adjuntos);
  const destino = await subcarpeta(await subcarpeta(raiz, C.adjuntos), id);
  for (const nombre of nombres) {
    try { await moverArchivo(await origen.getFileHandle(nombre), origen, destino); } catch (e) { faltan.push(nombre); }
  }
  return faltan;
}

/** Guarda un archivo que sube la gestora (por ejemplo la factura) en Adjuntos/<id>/. Devuelve el nombre final. */
async function guardarAdjunto(raiz, id, archivo, nombreDeseado) {
  const destino = await subcarpeta(await subcarpeta(raiz, C.adjuntos), id);
  const nombre = await nombreLibre(destino, nombreDeseado);
  await escribir(destino, nombre, archivo);
  return nombre;
}

/* ---------- Plano SDO para el ERP ---------- */

/* Las 15 columnas de la hoja PLANO_SDO (iguales en los Excel de SST/SGA y de Cambio de talla). */
const COLUMNAS_SDO = ['Compañía', 'Centro de operación', 'Tipo de documento', 'Consecutivo de documento', 'Numero de registro', 'Item',
  'Extension 1', 'Extension 2', 'Bodega', 'Motivo', 'Centro de operación movimiento', 'Unidad de negocio movimiento',
  'Centro de costo movimiento', 'Unidad de medida', 'Cantidad base'];
/* Valores fijos del plano (los mismos de los Excel). Bodega 90104 siempre; Motivo va vacío. */
const SDO_FIJOS = { compania: '001', centroOperacion: '901', tipoDocumento: 'SDO', unidad: 'un', bodega: '90104' };

/** Los Id del maestro van con sus ceros, como los espera el ERP: C.O. "006", UN "03". */
const conCeros = (v, n) => { const t = String(v == null ? '' : v).trim(); return t && /^\d+$/.test(t) ? t.padStart(n, '0') : t; };

/**
 * Un renglón del plano (15 columnas). tipoDocumento: SDO para salidas; el de reintegro sale de Ajustes.
 * ids: { idSede, idUn, idCcosto } del maestro.
 */
function filaPlano({ tipoDocumento = SDO_FIJOS.tipoDocumento, consecutivo, numero, cod, talla, color, ids, cantidad }) {
  return [SDO_FIJOS.compania, SDO_FIJOS.centroOperacion, tipoDocumento, String(consecutivo || ''), numero,
    cod, talla, color, SDO_FIJOS.bodega, '', conCeros(ids && ids.idSede, 3), conCeros(ids && ids.idUn, 2), String((ids && ids.idCcosto) || ''),
    SDO_FIJOS.unidad, String(cantidad || 1)];
}

/**
 * Arma las filas del plano: una por prenda entregada.
 * personas: { cédula: persona } para sacar Id C.O., Id UN e Id ccosto (vienen del maestro).
 * Devuelve { filas, problemas }: problemas son las prendas o personas a las que les falta un dato.
 */
function filasPlanoSdo(solicitudes, personas, buscar, consecutivo) {
  const filas = []; const problemas = [];
  for (const s of solicitudes) {
    const per = personas[s.persona.cedula];
    if (!per) problemas.push(`${s.id}: ${nombreBonito(s.persona.nombre)} no está en Personas (faltan sede, unidad y centro de costo)`);
    else if (!per.idSede || !per.idCcosto) problemas.push(`${s.id}: a ${nombreBonito(s.persona.nombre)} le falta el Id de sede o de centro de costo en el maestro`);
    for (const it of s.items) {
      const { cod, color } = buscar(it.prenda, it.talla);
      if (!cod) problemas.push(`${s.id}: “${prendaCorta(it.prenda)}” no está en el catálogo (sin código de ítem)`);
      const talla = String(it.talla || '').toUpperCase() === 'N/A (ÚNICA)' ? 'U' : String(it.talla || '');
      filas.push(filaPlano({ consecutivo, numero: filas.length + 1, cod, talla, color: it.color || color, ids: per, cantidad: it.cant }));
    }
  }
  return { filas, problemas };
}

/** Hoja de Excel del plano con sus títulos; todo como texto para que no se pierdan los ceros. */
function hojaPlano(filas) {
  const hoja = XLSX.utils.aoa_to_sheet([COLUMNAS_SDO, ...filas]);
  hoja['!cols'] = COLUMNAS_SDO.map((t) => ({ wch: Math.max(10, t.length + 2) }));
  return hoja;
}

/** Primer día del mes de hoy, en "2026-12-01". */
const inicioDeMes = () => `${hoyISO().slice(0, 8)}01`;

/**
 * Diálogo "Plano para el ERP": se eligen las fechas, se ven cuántas entregas y prendas
 * salen, y se descarga el Excel. Las solicitudes quedan marcadas con el consecutivo
 * para que no salgan dos veces (se pueden volver a incluir con la casilla).
 */
function DialogoPlanoSdo({ proceso, solicitudes, catalogo, raiz, usuario, avisar, onListo, onCancelar, titulo, prefijo, alMarcar }) {
  // Sirve para un proceso (CT, SS) o para una ronda de entrega masiva: la ronda pasa su
  // título, su prefijo para el nombre del archivo y cómo anotar en qué plano salió cada entrega (alMarcar).
  const conf = CONFIG.procesos[proceso] || { nombre: titulo, prefijo };
  const [desde, setDesde] = useState(inicioDeMes());
  const [hasta, setHasta] = useState(hoyISO());
  const [consecutivo, setConsecutivo] = useState('');
  const [incluirYa, setIncluirYa] = useState(false);
  const [personas, setPersonas] = useState(null);
  const [guardando, setGuardando] = useState(false);
  useCerrarConEscape(onCancelar, !guardando);
  const buscar = useMemo(() => crearBuscadorPrenda(catalogo), [catalogo]);

  const dia = (s) => String((s.fechas && s.fechas.entregada) || '').slice(0, 10);
  const entregadas = solicitudes.filter((s) => s.proceso === proceso && s.estado === 'entregada' && dia(s) >= desde && dia(s) <= hasta);
  const yaEnPlano = entregadas.filter((s) => s.plano);
  const elegidas = entregadas.filter((s) => incluirYa || !s.plano).sort((a, b) => dia(a).localeCompare(dia(b)) || a.id.localeCompare(b.id));

  // Lee de Personas solo a quienes salen en el plano (para los Id del maestro)
  useEffect(() => { (async () => {
    const carpeta = await subcarpeta(raiz, C.personas);
    const m = {};
    for (const s of elegidas) if (!(s.persona.cedula in m)) m[s.persona.cedula] = await leerJson(carpeta, archivoPersona(s.persona.cedula));
    setPersonas(m);
  })(); }, [desde, hasta, incluirYa]);

  const { filas, problemas } = personas ? filasPlanoSdo(elegidas, personas, buscar, consecutivo) : { filas: [], problemas: [] };

  /** Descarga el Excel y deja anotado en cada solicitud en qué plano salió. */
  async function descargar() {
    setGuardando(true);
    try {
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, hojaPlano(filas), 'PLANO_SDO');
      const nombre = `PLANO_SDO_${conf.prefijo}_${desde}_a_${hasta}${consecutivo ? `_${consecutivo}` : ''}.xlsx`;
      XLSX.writeFile(libro, nombre);
      const marca = { consecutivo: consecutivo.trim(), fecha: new Date().toISOString(), usuario, archivo: nombre };
      let fallas = 0;
      if (alMarcar) await alMarcar(elegidas, marca);
      else for (const s of elegidas) {
        try { await guardarCambioSolicitud(raiz, usuario, s, (x) => { x.plano = marca; }, `Salió en el plano SDO${marca.consecutivo ? ` ${marca.consecutivo}` : ''} (${nombre})`); }
        catch (e) { console.error(e); fallas++; }
      }
      avisar(fallas ? `Plano descargado, pero ${fallas} solicitudes no quedaron marcadas. Revísalas.` : `Plano descargado: ${plural(filas.length, 'renglón', 'renglones')} de ${plural(elegidas.length, 'entrega', 'entregas')}.`, fallas ? 'error' : undefined);
      onListo();
    } catch (e) { avisar(`No se pudo armar el plano: ${e.message}`, 'error'); } finally { setGuardando(false); }
  }

  return (
    <div className="dialogo-fondo" onClick={() => !guardando && onCancelar()}>
      <div className="dialogo dialogo-ancho" role="dialog" aria-modal="true" aria-labelledby="t-plano" onClick={(e) => e.stopPropagation()}>
        <h2 id="t-plano">Plano para el ERP · {conf.nombre}</h2>
        <p>Las solicitudes <strong>entregadas</strong> entre las dos fechas salen en un Excel con las columnas de la hoja PLANO_SDO, listo para subir al ERP.</p>
        <div className="campos-fila">
          <div className="campo"><label htmlFor="p-desde">Entregadas desde</label><input id="p-desde" type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} /></div>
          <div className="campo"><label htmlFor="p-hasta">Hasta</label><input id="p-hasta" type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} /></div>
          <div className="campo"><label htmlFor="p-cons">Consecutivo del documento</label><input id="p-cons" inputMode="numeric" value={consecutivo} maxLength={12} onChange={(e) => setConsecutivo(e.target.value.replace(/\D/g, ''))} placeholder="Ej. 729" /></div>
        </div>
        {yaEnPlano.length > 0 && (
          <label className="casilla fila" style={{ display: 'flex', padding: '8px 0' }}>
            <input type="checkbox" checked={incluirYa} onChange={(e) => setIncluirYa(e.target.checked)} />
            <span className="fila-sub">Incluir {plural(yaEnPlano.length, 'la que ya salió', 'las que ya salieron')} en otro plano</span>
          </label>
        )}
        <div className="cifras" style={{ margin: '12px 0' }}>
          <div className="cifra"><strong>{elegidas.length}</strong><span>entregas</span></div>
          <div className="cifra"><strong>{filas.length}</strong><span>renglones (prendas)</span></div>
          <div className={`cifra ${problemas.length ? 'mala' : ''}`}><strong>{problemas.length}</strong><span>por revisar</span></div>
        </div>
        {problemas.length > 0 && <div className="mensajes" style={{ marginBottom: 12 }}>{problemas.slice(0, 8).map((t, i) => <div key={i} className="mensaje aviso">{t}</div>)}{problemas.length > 8 && <div className="mensaje aviso">y {problemas.length - 8} más…</div>}</div>}
        {!consecutivo && elegidas.length > 0 && <p className="nota-seccion" style={{ marginTop: 0 }}>Sin consecutivo la columna sale vacía; puedes llenarlo en el Excel.</p>}
        <div className="acciones">
          <button className="boton boton-secundario" disabled={guardando} onClick={onCancelar}>Cancelar</button>
          <button className="boton boton-principal" disabled={guardando || !personas || !filas.length} onClick={descargar}>{guardando ? 'Guardando…' : 'Descargar plano'}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Factura de las compras ---------- */

/**
 * Correo con la factura de una compra para facturación (las personas de Ajustes → Solicitudes).
 * Lleva "adjuntos" con la ruta de la factura dentro de la carpeta Dotacion:
 * Power Automate la toma de ahí y la adjunta al correo.
 */
function registrarCorreoFactura(sol, usuario) {
  const tipo = 'factura_compra';
  const para = (CONFIG.correosFactura || []).join(';');
  const n = (sol.correos || []).filter((x) => x.tipo === tipo).length + 1;
  const id = `${sol.id}_${tipo}_${n}`;
  const { asunto, cuerpoHtml } = textoCorreo(sol, tipo);
  const creado = new Date().toISOString();
  // La cuenta y la autorización firmada (FOR-025), las dos van adjuntas
  const adjuntos = [sol.factura.archivo, sol.factura.autorizacion].filter(Boolean).map((a) => `${C.adjuntos}/${sol.id}/${a}`);
  sol.correos = [...(sol.correos || []), { id, tipo, creado, para }];
  return { version: 1, id, solicitud: sol.id, tipo, para, asunto, cuerpoHtml, adjuntos, creado, creadoPor: usuario };
}

/* ---------- Archivos de muestra para la carpeta de ejemplo ---------- */

/** Dibuja una "foto" de muestra (PNG) con un texto, para que el ejemplo tenga adjuntos que se vean. */
async function fotoDeEjemplo(texto, fondo = '#1C5A2A') {
  const c = document.createElement('canvas'); c.width = 640; c.height = 480;
  const g = c.getContext('2d');
  g.fillStyle = fondo; g.fillRect(0, 0, 640, 480);
  g.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 0; i < 12; i++) g.fillRect(i * 60 - 40, 0, 26, 480);
  g.fillStyle = '#FFFFFF'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
  g.fillText('Foto de ejemplo', 320, 220); g.font = '24px sans-serif'; g.fillText(texto, 320, 262);
  return await new Promise((ok) => c.toBlob(ok, 'image/png'));
}

/** Un PDF mínimo de una página con un texto (para el formato de descuento y la factura del ejemplo). */
function pdfDeEjemplo(texto) {
  // Cada parte separada por dos espacios va en su propio renglón (para que quepa en la hoja)
  const renglones = texto.replace(/[()\\]/g, '').split(/\s{2,}/).map((t) => `0 -22 Td (${t}) Tj`).join(' ');
  const contenido = `BT /F1 20 Tf 72 720 Td (PDF de ejemplo) Tj /F1 13 Tf 0 -10 Td ${renglones} ET`;
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n'; const pos = [];
  objetos.forEach((o, i) => { pos.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

/** Pone en Adjuntos/<id>/ un archivo de muestra por cada nombre (foto o PDF según la extensión). */
async function adjuntosDeEjemplo(raiz, id, nombres) {
  const carpeta = await subcarpeta(await subcarpeta(raiz, C.adjuntos), id);
  for (const nombre of nombres || []) {
    const blob = tipoArchivo(nombre) === 'pdf' ? pdfDeEjemplo(`${id} - ${nombre}`) : await fotoDeEjemplo(`${id} · ${nombre}`);
    await escribir(carpeta, nombre, blob);
  }
}


/* ---------- Formato de autorización de descuento por nómina (SC-ERP-GHU-FOR-025) ---------- */

/**
 * Copia del formato SC-ERP-GHU-FOR-025 Versión 01. SOLO se llena el valor (el de la factura);
 * nombre, cédula, cargo, cuotas y firma los llena el colaborador a mano.
 * Solo aplica para COMPRAS.
 */
function FormatoDescuento({ valor }) {
  const plata = valor ? Number(valor).toLocaleString('es-CO') : '';
  const linea = (ancho = '100%', texto = '') => <span className="fd-linea" style={{ width: ancho }}>{texto}</span>;
  return (
    <div className="formato-oficial formato-descuento">
      <table className="fd-cabeza">
        <tbody>
          {/* Como el original: [logo | razón social] arriba y [código y versión | título] abajo */}
          <tr>
            <td className="fd-logo"><img src={window.LOGO_FORMATO} alt="Supertiendas Cañaveral" /></td>
            <td className="fo-titulo" style={{ fontSize: '10.5pt' }}>SUPERTIENDAS CAÑAVERAL S.A.S</td>
          </tr>
          <tr>
            <td className="fd-codigo"><b>SC-ERP-GHU-FOR-025<br />Versión 01</b></td>
            <td className="fo-titulo" style={{ fontSize: '10.5pt' }}>FORMATO AUTORIZACIÓN DE DESCUENTO POR NÓMINA</td>
          </tr>
        </tbody>
      </table>
      <div className="fd-caja">
        <div><span className="fd-rotulo">Nombre del trabajador</span>: {linea('60%')}</div>
        <div><span className="fd-rotulo">Valor del descuento</span>: $ {linea('40%', plata)}</div>
        <div><span className="fd-rotulo">Número de cuotas</span>: {linea('20%')}</div>
      </div>
      <div className="fd-texto">
        <p>{linea('78%')}, mayor de edad, identificado con la cédula de ciudadanía No. {linea('30%')} expedida en {linea('25%')}, obrando en propio nombre y en calidad de empleado de SUPERTIENDAS CAÑAVERAL S.A.S, identificada con el NIT No.805.028.041-4, con el cargo de {linea('35%')}, por medio de la presente autorizo expresamente a mi empleador SUPERTIENDAS CAÑAVERAL S.A.S para que descuente el valor de</p>
        <p>{linea('62%')} ($ {linea('22%', plata)}), en {linea('10%')} cuotas {linea('30%')}, cada una por la suma de {linea('62%')} ($ {linea('22%')}).</p>
        <p>Esta autorización, se hace conforme a lo estipulado en el artículo 149 y 151 del Código Sustantivo de Trabajo y teniendo en cuenta que</p>
        {[0, 1, 2, 3, 4].map((i) => <p key={i} style={{ margin: '0 0 6pt' }}>{linea('100%')}</p>)}
        <p><b>PARÁGRAFO:</b> En caso de que mi contrato de trabajo termine por cualquier causa o motivo (despido o renuncia), autorizo de manera libre y expresa a SUPERTIENDAS CAÑAVERAL S.A.S, para que descuente de mi salario, de las prestaciones sociales legales y extralegales, de las vacaciones, bonificaciones e indemnizaciones de cualquier naturaleza y/o de cualquier remuneración adicional que se llegare a incluir en mi liquidación definitiva, aquellas sumas insolutas a favor de la misma que me encuentre adeudando para el momento de la finalización del contrato de trabajo.</p>
        <p>En constancia de lo anterior y en señal de plena conformidad y aceptación, se firma en la ciudad de {linea('22%')} el día {linea('8%')} del mes {linea('16%')} del año {linea('12%')} por parte del trabajador.</p>
        <p style={{ marginTop: '22pt' }}>TRABAJADOR,</p>
        <p style={{ marginTop: '30pt', marginBottom: 0 }}>{linea('45%')}</p>
        <p style={{ margin: 0 }}>Nombre Completo:</p>
        <p>C.C. No. {linea('30%')}</p>
      </div>
      {/* Pie como el original, con el sello de aprobación junto a la fecha de actualización */}
      <div className="fd-pie"><span>Fecha de Elaboración: 22/07/2021</span><span>Fecha de Actualización: N/A{window.SELLO_FOR025 && <img className="fd-sello" src={window.SELLO_FOR025} alt="" />}</span></div>
    </div>
  );
}

/** Ventana para imprimir el formato de descuento de una compra (una hoja). */
function HojaDescuento({ sol, valor, onCerrar }) {
  useCerrarConEscape(onCerrar);
  return ReactDOM.createPortal(
    <div className="hoja-formato-fondo" onClick={onCerrar}>
      <div className="hoja-formato" onClick={(e) => e.stopPropagation()}>
        <div className="barra-formato">
          <strong>Autorización de descuento · {sol.id} · ${Number(valor).toLocaleString('es-CO')}</strong>
          <div className="acciones">
            <button className="boton boton-principal" onClick={() => window.print()}>Imprimir / Guardar PDF</button>
            <button className="boton boton-secundario" onClick={onCerrar}>Cerrar</button>
          </div>
        </div>
        <FormatoDescuento valor={valor} />
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Formatos de entrega de un día ---------- */

/**
 * Elige un día y saca en un solo PDF los formatos de todos los citados ese día
 * (por ejemplo, todos los de SST que se entregan el 10). Se pueden juntar los 3 procesos.
 */
function DialogoFormatosDia({ solicitudes, procesoInicial, onVer, onCancelar }) {
  useCerrarConEscape(onCancelar);
  const fechasCitas = [...new Set(solicitudes.filter((s) => s.estado === 'citada' && s.cita && s.cita.fecha).map((s) => s.cita.fecha))].sort();
  const [dia, setDia] = useState(fechasCitas.find((f) => f >= hoyISO()) || fechasCitas[fechasCitas.length - 1] || hoyISO());
  const [procesos, setProcesos] = useState(new Set(procesoInicial ? [procesoInicial] : Object.keys(CONFIG.procesos)));
  const delDia = solicitudes.filter((s) => s.estado === 'citada' && s.cita && s.cita.fecha === dia && procesos.has(s.proceso))
    .sort((a, b) => a.proceso.localeCompare(b.proceso) || a.persona.nombre.localeCompare(b.persona.nombre, 'es'));
  const alternar = (p) => setProcesos((x) => { const n = new Set(x); n.has(p) ? n.delete(p) : n.add(p); return n; });
  return (
    <div className="dialogo-fondo" onClick={onCancelar}>
      <div className="dialogo dialogo-ancho" role="dialog" aria-modal="true" aria-labelledby="t-fdia" onClick={(e) => e.stopPropagation()}>
        <h2 id="t-fdia">Formatos de entrega de un día</h2>
        <p>Salen en un solo PDF, uno por hoja, los formatos de todos los citados ese día.</p>
        <div className="campo"><label htmlFor="fd-dia">Día de la entrega</label><input id="fd-dia" type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></div>
        {fechasCitas.length > 0 && <p className="fila-sub" style={{ margin: '6px 0 0' }}>Días con citas: {fechasCitas.slice(0, 8).map((f) => <button key={f} type="button" className="boton boton-texto" style={{ minHeight: 0, padding: '0 6px' }} onClick={() => setDia(f)}>{fechaDMA(f)}</button>)}</p>}
        <div className="chips" style={{ margin: '12px 0' }}>
          {Object.entries(CONFIG.procesos).map(([id, c]) => <button key={id} className={`chip ${procesos.has(id) ? 'activa' : ''}`} aria-pressed={procesos.has(id)} onClick={() => alternar(id)}>{c.nombre} · {solicitudes.filter((s) => s.estado === 'citada' && s.cita && s.cita.fecha === dia && s.proceso === id).length}</button>)}
        </div>
        <div className="acciones">
          <button className="boton boton-secundario" onClick={onCancelar}>Cancelar</button>
          <button className="boton boton-principal" disabled={!delDia.length} onClick={() => onVer(delDia)}>Ver {plural(delDia.length, 'formato', 'formatos')}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Ver un correo que salió ---------- */

/**
 * Abre en otra pestaña el correo tal como lo mandó Power Automate (o como está esperando),
 * para mostrárselo al colaborador si dice que no le llegó.
 */
async function abrirCorreo(raiz, idCorreo, avisar) {
  const correos = await subcarpeta(raiz, C.correos);
  for (const [carpeta, estado] of [['Enviados', 'Enviado'], ['Errores', 'No se pudo enviar'], ['Pendientes', 'Esperando a Power Automate']]) {
    try {
      const f = await (await (await subcarpeta(correos, carpeta)).getFileHandle(`${idCorreo}.json`)).getFile();
      const j = JSON.parse(await f.text());
      const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const html = `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>${esc(j.asunto)}</title>
        <body style="font-family:Arial,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#08200F">
        <p style="color:#555;font-size:14px">${esc(estado)}${j.enviado ? ` el ${esc(new Date(j.enviado).toLocaleString('es-CO'))}` : ''} · Para: ${esc(j.para)}</p>
        <h2 style="margin:8px 0 16px">${esc(j.asunto)}</h2><div style="border-top:1px solid #ddd;padding-top:12px">${j.cuerpoHtml || ''}</div>
        ${j.error ? `<p style="color:#b00">Error: ${esc(j.error)}</p>` : ''}</body></html>`;
      window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })), '_blank', 'noopener');
      return;
    } catch (e) { /* no está en esta carpeta: sigue buscando */ }
  }
  avisar('No encontré ese correo en la carpeta Correos.', 'error');
}
