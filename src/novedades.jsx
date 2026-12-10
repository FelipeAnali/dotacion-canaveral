/* ==========================================================================
   NOVEDADES: QUÉ SE HACE CON CADA UNA
   Según cómo trabaja la gestora:
   - Sobrante: se hace el REINTEGRO de la dotación a bodega.
   - Error de talla / color (rótulo vs. contenido): se reintegra la prenda
     equivocada y se hace SALIDA de la correcta.
   - Calidad o color: se puede pasar a Resuelta, pero el RECLAMO AL PROVEEDOR
     queda pendiente aparte (hasta que el proveedor responda).
   - Error de cargo: se pide la devolución como sobrante (reintegro) y se envía
     la dotación que le corresponde (salida).
   - Faltante: la sede debe adjuntar el formato de entrega firmado donde se ve
     que la prenda se debía entregar y no llegó; se hace la salida.

   Cada reintegro o salida es un "movimiento" de la novedad. Se puede hacer
   MANUAL en el ERP (solo queda anotado) o por PLANO: el botón "Plano de
   novedades" saca en Excel las salidas (SDO) y los reintegros (el tipo de
   documento del reintegro se pone en Ajustes).
   ========================================================================== */

const TIPOS_MOVIMIENTO = { reintegro: 'Reintegro a bodega', salida: 'Salida de bodega' };

/** ¿Tiene un reclamo pendiente con el proveedor? (también las marcadas así antes de este cambio) */
const enReclamo = (n) => (n.reclamo && n.reclamo.estado === 'pendiente') || n.estado === 'proveedor';

/** Código de color del catálogo a partir del nombre que manda la sede ("Azul" → "AZU"). */
function codigoColor(catalogo, nombre) {
  if (!nombre || !catalogo) return '';
  const t = txt(nombre).toUpperCase();
  if (catalogo.colores && catalogo.colores[t]) return t;
  const hallado = Object.entries(catalogo.colores || {}).find(([, v]) => txt(v).toUpperCase() === t || txt(v).toUpperCase().startsWith(t));
  return hallado ? hallado[0] : t.slice(0, 3);
}

/**
 * Los movimientos que normalmente lleva cada tipo de novedad, ya llenos con lo que reportó la sede.
 * La gestora los revisa (puede cambiar prenda, color, talla y cantidad) antes de guardarlos.
 */
function sugerenciasNovedad(nov, catalogo) {
  // El código sale del catálogo por el nombre del ERP (el que manda la sede puede venir sin ceros o errado)
  const porNombre = catalogo && catalogo.prendas.find((p) => p.nombreErp.trim().toUpperCase() === String(nov.prenda.nombre || '').trim().toUpperCase());
  const cod = porNombre ? porNombre.cod : codigoItem(nov.prenda.codigo || '');
  const base = { cod, prenda: nov.prenda.nombre || '', cant: Number(nov.cantidad) || 1 };
  const d = nov.detalle || {};
  const col = (c) => codigoColor(catalogo, c);
  if (nov.tipo === 'sobrante') return [{ ...base, tipo: 'reintegro', color: col(nov.color), talla: nov.talla || '', nota: 'Reintegro del sobrante' }];
  if (nov.tipo === 'faltante') return [{ ...base, tipo: 'salida', color: col(nov.color), talla: nov.talla || '', nota: 'Salida de lo que faltó' }];
  if (nov.tipo === 'cargo') return [
    { ...base, tipo: 'reintegro', color: col(nov.color), talla: nov.talla || '', nota: 'Devolución como sobrante (no era para su cargo)' },
    { tipo: 'salida', cod: '', prenda: '', color: '', talla: '', cant: 1, nota: `La que corresponde a ${d.cargoActual || 'su cargo'}` },
  ];
  // Rótulo vs. contenido: reintegra lo que llegó y sale lo que se pidió
  return [
    { ...base, tipo: 'reintegro', color: col(d.colorLlego || nov.color), talla: d.tallaLlego || nov.talla || '', nota: `Reintegro de la que llegó${d.error ? ` (${d.error.toLowerCase()})` : ''}` },
    { ...base, tipo: 'salida', color: col(d.colorReq || nov.color), talla: d.tallaReq || nov.talla || '', nota: 'Salida de la correcta' },
  ];
}

/**
 * Sección "Reintegros y salidas" de la ficha de una novedad: lo ya registrado y
 * los movimientos sugeridos para registrar (editables), cada uno manual o por plano.
 * onGuardar(modificar, accion) guarda la novedad.
 */
function MovimientosNovedad({ nov, catalogo, guardando, onGuardar }) {
  const hechos = nov.movimientos || [];
  const [borrador, setBorrador] = useState(null);   // el movimiento que se está llenando
  const prendas = useMemo(() => (catalogo ? catalogo.prendas.filter((p) => p.activa).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : []), [catalogo]);
  const idx = useMemo(() => (catalogo ? indexarCatalogo(catalogo) : null), [catalogo]);
  const tallasDe = (cod) => (idx && idx.tallasPorCod.get(cod)) || [];
  const sugeridos = sugerenciasNovedad(nov, catalogo).filter((s) => !hechos.some((h) => h.tipo === s.tipo && h.nota === s.nota));

  function guardarBorrador() {
    const m = { ...borrador, id: hechos.length + 1, registrado: new Date().toISOString() };
    const p = catalogo && catalogo.prendas.find((x) => x.cod === m.cod);
    if (p) m.prenda = p.nombreErp;
    onGuardar((x) => { x.movimientos = [...(x.movimientos || []), m]; },
      `${TIPOS_MOVIMIENTO[m.tipo]}: ${prendaCorta(m.prenda)} ${m.color} talla ${m.talla} ×${m.cant} (${m.via === 'manual' ? 'hecho manual en el ERP' : 'va en el plano'})`)
      .then((ok) => ok && setBorrador(null));
  }

  return (
    <section>
      <h3>Reintegros y salidas</h3>
      <div className="tarjeta">
        {hechos.map((m) => (
          <div key={m.id} className="item-ficha sin-punto">
            <div className="fila-texto">
              <span className="item-titulo">{TIPOS_MOVIMIENTO[m.tipo]} · {prendaCorta(m.prenda)} {m.color} talla {m.talla} ×{m.cant}</span>
              <span className="fila-sub">{m.nota ? `${m.nota} — ` : ''}{m.via === 'manual' ? 'Hecho manual en el ERP' : m.plano ? `Salió en el plano${m.plano.consecutivo ? ` ${m.plano.consecutivo}` : ''} (${fechaCorta(m.plano.fecha)})` : 'Pendiente de plano'}</span>
            </div>
          </div>
        ))}
        {!borrador && sugeridos.map((s, i) => (
          <div key={i} className="item-ficha sin-punto">
            <div className="fila-texto">
              <span className="item-titulo">{TIPOS_MOVIMIENTO[s.tipo]}{s.prenda ? ` · ${prendaCorta(s.prenda)} ${s.color} talla ${s.talla || '?'}` : ''}</span>
              <span className="fila-sub">{s.nota}</span>
            </div>
            <button className="boton boton-secundario" disabled={guardando} onClick={() => setBorrador({ ...s, via: 'plano' })}>Registrar</button>
          </div>
        ))}
        {!borrador && (
          <div className="item-ficha sin-punto">
            <span className="fila-sub" style={{ flex: 1 }}>{!hechos.length && !sugeridos.length ? 'Sin movimientos.' : ''}</span>
            <button className="boton boton-texto" onClick={() => setBorrador({ tipo: 'salida', cod: '', prenda: '', color: '', talla: '', cant: 1, nota: '', via: 'plano' })}>+ Otro movimiento</button>
          </div>
        )}
        {borrador && (
          <div className="movimiento-form">
            <div className="segmento" role="group" aria-label="Tipo de movimiento">
              {Object.entries(TIPOS_MOVIMIENTO).map(([k, t]) => <button key={k} aria-pressed={borrador.tipo === k} onClick={() => setBorrador({ ...borrador, tipo: k })}>{t}</button>)}
            </div>
            <div className="campos-fila">
              <div className="campo" style={{ gridColumn: '1 / -1' }}><label htmlFor="m-prenda">Prenda</label>
                <select id="m-prenda" value={borrador.cod} onChange={(e) => setBorrador({ ...borrador, cod: e.target.value, color: '', talla: '' })}>
                  <option value="">Elige la prenda…</option>
                  {prendas.map((p) => <option key={p.cod} value={p.cod}>{p.nombre} — {p.cod} · {prendaCorta(p.nombreErp)}</option>)}
                </select></div>
              <div className="campo"><label htmlFor="m-color">Color</label>
                <select id="m-color" value={borrador.color} onChange={(e) => setBorrador({ ...borrador, color: e.target.value })}>
                  <option value="">—</option>{[...new Set(tallasDe(borrador.cod).map((t) => t.color))].map((c) => <option key={c} value={c}>{c} · {(catalogo.colores || {})[c] || ''}</option>)}
                </select></div>
              <div className="campo"><label htmlFor="m-talla">Talla</label>
                <select id="m-talla" value={borrador.talla} onChange={(e) => setBorrador({ ...borrador, talla: e.target.value })}>
                  <option value="">—</option>{tallasDe(borrador.cod).filter((t) => !borrador.color || t.color === borrador.color).map((t) => t.talla).filter((t, i, a) => a.indexOf(t) === i).sort(compararTallas).map((t) => <option key={t}>{t}</option>)}
                </select></div>
              <div className="campo"><label htmlFor="m-cant">Cantidad</label><input id="m-cant" type="number" min={1} value={borrador.cant} onChange={(e) => setBorrador({ ...borrador, cant: Math.max(1, Number(e.target.value) || 1) })} /></div>
            </div>
            <div className="segmento" role="group" aria-label="Cómo se hace" style={{ marginTop: 10 }}>
              <button aria-pressed={borrador.via === 'plano'} onClick={() => setBorrador({ ...borrador, via: 'plano' })}>Va en el plano</button>
              <button aria-pressed={borrador.via === 'manual'} onClick={() => setBorrador({ ...borrador, via: 'manual' })}>Ya lo hice manual en el ERP</button>
            </div>
            <div className="acciones" style={{ marginTop: 10 }}>
              <button className="boton boton-secundario" disabled={guardando} onClick={() => setBorrador(null)}>Cancelar</button>
              <button className="boton boton-principal" disabled={guardando || !borrador.cod || !borrador.talla} onClick={guardarBorrador}>Guardar movimiento</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/** Reclamo al proveedor: queda pendiente aparte, aunque la novedad ya esté resuelta. */
function ReclamoNovedad({ nov, guardando, onGuardar }) {
  const r = nov.reclamo;
  return (
    <section>
      <h3>Reclamo al proveedor</h3>
      <div className="tarjeta" style={{ padding: '12px 16px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="fila-sub" style={{ flex: 1, minWidth: 220 }}>
          {!r && nov.estado !== 'proveedor' ? 'Sin reclamo. En error de color o calidad, déjalo pendiente aunque la pases a Resuelta.'
            : enReclamo(nov) ? `Pendiente con el proveedor desde ${fechaCorta((r && r.desde) || nov.fechas.proveedor || nov.fechas.recibida)}. Sale en Pedidos → Reclamos.`
            : `El proveedor respondió el ${fechaCorta(r.cerrado)}.`}
        </span>
        {!enReclamo(nov) && <button className="boton boton-secundario" disabled={guardando}
          onClick={() => onGuardar((x) => { x.reclamo = { estado: 'pendiente', desde: new Date().toISOString() }; }, 'Dejó el reclamo pendiente con el proveedor')}>Dejar reclamo pendiente</button>}
        {enReclamo(nov) && <button className="boton boton-secundario" disabled={guardando}
          onClick={() => onGuardar((x) => { x.reclamo = { ...(x.reclamo || { desde: x.fechas.proveedor || x.fechas.recibida }), estado: 'cerrado', cerrado: new Date().toISOString() }; if (x.estado === 'proveedor') x.estado = 'resuelta'; }, 'El proveedor respondió: cerró el reclamo')}>El proveedor ya respondió</button>}
      </div>
    </section>
  );
}

/* ---------- Plano de novedades (salidas SDO y reintegros) ---------- */

/**
 * Saca en un Excel los movimientos "por plano" que no han salido en otro plano,
 * registrados entre dos fechas: hoja PLANO_SDO (salidas) y hoja PLANO_REINTEGRO.
 * Los Id de sede, unidad y centro de costo salen del colaborador (Personas);
 * si la novedad no tiene colaborador (sobrante), se usa la sede.
 */
function DialogoPlanoNovedades({ novedades, catalogo, raiz, usuario, avisar, onListo, onCancelar }) {
  const [desde, setDesde] = useState(inicioDeMes());
  const [hasta, setHasta] = useState(hoyISO());
  const [consSalida, setConsSalida] = useState('');
  const [consReintegro, setConsReintegro] = useState('');
  const [personas, setPersonas] = useState(null);
  const [guardando, setGuardando] = useState(false);
  useCerrarConEscape(onCancelar, !guardando);
  const tipoReintegro = CONFIG.tipoDocumentoReintegro || '';
  const idSedePorNombre = useMemo(() => Object.fromEntries(Object.entries((catalogo && catalogo.sedes) || {}).map(([k, v]) => [txt(v).toUpperCase(), k])), [catalogo]);

  const dia = (m) => String(m.registrado || '').slice(0, 10);
  const pendientes = [];
  for (const n of novedades) for (const m of n.movimientos || []) {
    if (m.via === 'plano' && !m.plano && dia(m) >= desde && dia(m) <= hasta) pendientes.push({ nov: n, mov: m });
  }
  useEffect(() => { (async () => {
    const carpeta = await subcarpeta(raiz, C.personas); const mapa = {};
    for (const { nov } of pendientes) if (nov.colaborador && !(nov.colaborador.cedula in mapa)) mapa[nov.colaborador.cedula] = await leerJson(carpeta, archivoPersona(nov.colaborador.cedula));
    setPersonas(mapa);
  })(); }, [desde, hasta]);

  const problemas = []; const salidas = []; const reintegros = [];
  if (personas) for (const { nov, mov } of pendientes) {
    const per = nov.colaborador ? personas[nov.colaborador.cedula] : null;
    const ids = per || { idSede: idSedePorNombre[txt(nov.sede).toUpperCase()] || '' };
    if (!per) problemas.push(`${nov.id}: sin colaborador en Personas; se usa la sede y quedan vacíos la unidad y el centro de costo`);
    const lista = mov.tipo === 'salida' ? salidas : reintegros;
    lista.push(filaPlano({ tipoDocumento: mov.tipo === 'salida' ? SDO_FIJOS.tipoDocumento : tipoReintegro, consecutivo: mov.tipo === 'salida' ? consSalida : consReintegro,
      numero: lista.length + 1, cod: mov.cod, talla: mov.talla, color: mov.color, ids, cantidad: mov.cant }));
  }
  if (reintegros.length && !tipoReintegro) problemas.push('Falta el tipo de documento del reintegro en Ajustes → Solicitudes (la columna sale vacía).');

  async function descargar() {
    setGuardando(true);
    try {
      const libro = XLSX.utils.book_new();
      if (salidas.length) XLSX.utils.book_append_sheet(libro, hojaPlano(salidas), 'PLANO_SDO');
      if (reintegros.length) XLSX.utils.book_append_sheet(libro, hojaPlano(reintegros), 'PLANO_REINTEGRO');
      const nombre = `PLANO_NOVEDADES_${desde}_a_${hasta}.xlsx`;
      XLSX.writeFile(libro, nombre);
      const marca = { fecha: new Date().toISOString(), usuario, archivo: nombre };
      const porNovedad = new Map();
      for (const { nov, mov } of pendientes) { if (!porNovedad.has(nov.id)) porNovedad.set(nov.id, { nov, ids: [] }); porNovedad.get(nov.id).ids.push(mov.id); }
      let fallas = 0;
      for (const { nov, ids } of porNovedad.values()) {
        try {
          const copia = JSON.parse(JSON.stringify(nov));
          copia.movimientos.forEach((m) => { if (ids.includes(m.id)) m.plano = { ...marca, consecutivo: m.tipo === 'salida' ? consSalida : consReintegro }; });
          anotar(copia, usuario, `Sus movimientos salieron en el plano de novedades (${nombre})`);
          await guardarConRev(raiz, C.novedades, archivoNovedad(copia), copia, usuario);
        } catch (e) { fallas++; }
      }
      avisar(fallas ? `Plano descargado, pero ${fallas} novedades no quedaron marcadas.` : `Plano descargado: ${salidas.length} salidas y ${reintegros.length} reintegros.`, fallas ? 'error' : undefined);
      onListo();
    } catch (e) { avisar(`No se pudo armar el plano: ${e.message}`, 'error'); } finally { setGuardando(false); }
  }

  return (
    <div className="dialogo-fondo" onClick={() => !guardando && onCancelar()}>
      <div className="dialogo dialogo-ancho" role="dialog" aria-modal="true" aria-labelledby="t-pnov" onClick={(e) => e.stopPropagation()}>
        <h2 id="t-pnov">Plano de novedades</h2>
        <p>Los reintegros y salidas marcados “Va en el plano”, registrados entre las dos fechas. Lo que se hizo manual no sale aquí.</p>
        <div className="campos-fila">
          <div className="campo"><label htmlFor="pn-desde">Desde</label><input id="pn-desde" type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} /></div>
          <div className="campo"><label htmlFor="pn-hasta">Hasta</label><input id="pn-hasta" type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} /></div>
          <div className="campo"><label htmlFor="pn-cs">Consecutivo salidas (SDO)</label><input id="pn-cs" inputMode="numeric" value={consSalida} onChange={(e) => setConsSalida(e.target.value.replace(/\D/g, ''))} /></div>
          <div className="campo"><label htmlFor="pn-cr">Consecutivo reintegros{tipoReintegro ? ` (${tipoReintegro})` : ''}</label><input id="pn-cr" inputMode="numeric" value={consReintegro} onChange={(e) => setConsReintegro(e.target.value.replace(/\D/g, ''))} /></div>
        </div>
        <div className="cifras" style={{ margin: '12px 0' }}>
          <div className="cifra"><strong>{salidas.length}</strong><span>salidas</span></div>
          <div className="cifra"><strong>{reintegros.length}</strong><span>reintegros</span></div>
          <div className={`cifra ${problemas.length ? 'mala' : ''}`}><strong>{problemas.length}</strong><span>por revisar</span></div>
        </div>
        {problemas.length > 0 && <div className="mensajes" style={{ marginBottom: 12 }}>{problemas.slice(0, 6).map((t, i) => <div key={i} className="mensaje aviso">{t}</div>)}</div>}
        <div className="acciones">
          <button className="boton boton-secundario" disabled={guardando} onClick={onCancelar}>Cancelar</button>
          <button className="boton boton-principal" disabled={guardando || !personas || !(salidas.length + reintegros.length)} onClick={descargar}>{guardando ? 'Guardando…' : 'Descargar plano'}</button>
        </div>
      </div>
    </div>
  );
}
