/* ==========================================================================
   ENTREGA MASIVA (ronda de dotación: cada 3 o 6 meses, o ingresos nuevos)
   Reemplaza las hojas FILTRO, Reporte_Dotacion, Compra_vs_Existencias,
   Paquetes_Proveedor y Faltan_Talla del EXCEL_DE_DOTACION.

   Cómo se calcula (igual que el Excel):
   1. Se toman las personas ACTIVAS de la carpeta Personas.
   2. Recibe dotación quien gana hasta N salarios mínimos (tope, por defecto 2 SMMLV).
   3. Es apta quien a la fecha de entrega lleva al menos MESES_MINIMO meses.
   4. Lo que le toca sale de las reglas del catálogo (cargo + sede / centro de costo + género).
   5. La cantidad sale del "grupo de cantidad" de la prenda (OTROS), si no de su tipo
      de talla (CAMISA, JEAN, BOTAS, UNICA) y, si ninguno tiene valor, de la cantidad GENERAL.
   6. La talla sale de las tallas guardadas de la persona.
   7. Se suma por prenda + color + talla. Se compra TODO lo que se necesita: la bodega es solo
      informativa, salvo lo que la gestora decida usar de bodega en un ítem (sobre-stock).

   Cada ronda se guarda en Rondas/<RD-xxxx>.json. Mientras está "En preparación"
   se recalcula sola con los datos de hoy; cuando se marca "Enviada al proveedor"
   queda congelada tal como se pidió.
   ========================================================================== */

const CARPETA_RONDAS = C.rondas; // se cambia en config.js

/**
 * Parámetros con los que arranca una ronda nueva. SMMLV, tope, meses y cantidades
 * salen de Ajustes → Rondas (por defecto, los mismos de la hoja FILTRO del Excel).
 */
function parametrosPorDefecto() {
  const d = CONFIG.rondaPorDefecto || { smmlv: 1750905, numSmmlv: 2, mesesMinimo: 2, cantidades: { CAMISA: 1, JEAN: 1, BOTAS: 0, UNICA: 1, OTROS: 1 } };
  // Fecha sugerida: el próximo día 15 (este mes si todavía no ha pasado)
  const h = new Date(); const f = new Date(h.getFullYear(), h.getMonth() + (h.getDate() < 15 ? 0 : 1), 15);
  const fecha = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-15`;
  const mes = f.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  return {
    nombre: `Dotación ${mes}`,
    fechaEntrega: fecha,
    mesesMinimo: d.mesesMinimo,
    smmlv: d.smmlv,
    numSmmlv: d.numSmmlv,
    cantidadGeneral: '',
    cantidades: { ...d.cantidades },
    entregas: 1,           // 1 o 2 entregas en la ronda (doble dotación = el doble de unidades)
    ingresoDesde: '',      // solo para rondas de ingresos nuevos: personas que entraron desde esta fecha
  };
}

/**
 * Meses de antigüedad a la fecha de entrega. Igual que el Excel (Power Query):
 * se restan año*12 + mes, sin mirar el día (ingreso 21-nov-2024 → dic-2026 = 25 meses).
 */
function mesesEntre(desde, hasta) {
  const [ay, am] = desde.split('-').map(Number), [by, bm] = hasta.split('-').map(Number);
  return (by * 12 + bm) - (ay * 12 + am);
}

/**
 * Cuántas unidades de una prenda le tocan a cada persona. Igual que el Excel (FILTRO2):
 * 1) su grupo de cantidad (OTROS…), 2) su tipo de talla (CAMISA, JEAN, BOTAS, UNICA),
 * 3) si ninguno tiene valor, la cantidad GENERAL.
 */
function cantidadDePrenda(prenda, par) {
  const vale = (v) => v !== '' && v != null;
  if (prenda.grupoCantidad && vale(par.cantidades[prenda.grupoCantidad])) return Number(par.cantidades[prenda.grupoCantidad]) || 0;
  if (vale(par.cantidades[prenda.tipoTalla])) return Number(par.cantidades[prenda.tipoTalla]) || 0;
  return Number(par.cantidadGeneral) || 0;
}

/** Por qué una persona activa NO entra en la ronda (los nombres se muestran en pantalla). */
const MOTIVOS_FUERA = {
  sinCargo: 'Sin cargo en el maestro',
  sinReglas: 'Su cargo no tiene dotación en el catálogo',
  tope: 'Gana más del tope',
  antiguedad: 'Lleva poco tiempo',
  ingreso: 'Ingresó antes de la fecha de la ronda',
};

/**
 * Calcula la ronda completa.
 * Devuelve { personas: [...], fuera: [...], totales: [...], cifras }.
 *  - personas: las que reciben, cada una con sus prendas (estado ok / falta / noExiste)
 *  - fuera: activas que no reciben, con el motivo
 *  - totales: por prenda + color + talla: necesita, en bodega y a comprar
 */
function calcularRonda(gente, catalogo, existencias, par) {
  const idx = indexarCatalogo(catalogo);
  const tope = Number(par.smmlv) * Number(par.numSmmlv);
  const veces = Number(par.entregas) === 2 ? 2 : 1;
  const personas = [], fuera = [];

  for (const p of gente) {
    if (p.activo === false) continue;
    if (par.ingresoDesde && (!p.fechaIngreso || p.fechaIngreso < par.ingresoDesde)) continue; // ni se lista
    const base = { cedula: p.cedula, nombre: p.nombre, cargo: p.cargo, sede: p.sede, ccosto: p.ccosto };
    const meses = p.fechaIngreso ? mesesEntre(p.fechaIngreso, par.fechaEntrega) : null;
    let motivo = null;
    let leToca = [];
    if (!p.idCargo) motivo = 'sinCargo';
    else {
      leToca = prendasDelColaborador(catalogo, { idCargo: p.idCargo, idSede: p.idSede, idCcosto: p.idCcosto, genero: p.genero });
      if (!leToca.length) motivo = 'sinReglas';
      else if (p.salario && p.salario > tope) motivo = 'tope';
      else if (meses != null && meses < Number(par.mesesMinimo)) motivo = 'antiguedad';
    }
    if (motivo) { fuera.push({ ...base, motivo, meses }); continue; }

    const items = [];
    for (const { prenda, regla } of leToca) {
      const cantidad = cantidadDePrenda(prenda, par) * veces;
      if (cantidad <= 0) continue;
      const talla = tallaAsignada(p, prenda);
      // Las tallas que existen de esa prenda en el color de la regla
      const opciones = (idx.tallasPorCod.get(prenda.cod) || []).filter((t) => !regla.color || t.color === regla.color);
      const hallada = talla && opciones.find((t) => t.talla.toUpperCase() === (talla === 'U' ? 'U' : talla.toUpperCase()));
      const unica = prenda.tipoTalla === 'UNICA';
      const elegida = hallada || (unica ? opciones[0] : null);
      const estado = elegida ? 'ok' : !talla ? 'falta' : 'noExiste';
      items.push({
        cod: prenda.cod, nombre: prenda.nombre, nombreErp: prenda.nombreErp, proveedor: prenda.proveedor || '',
        color: (elegida && elegida.color) || regla.color || (opciones[0] && opciones[0].color) || '',
        talla: elegida ? elegida.talla : talla, cantidad, estado,
      });
    }
    personas.push({ ...base, meses, items });
  }

  // Existencias en bodega por prenda + color + talla
  const enBodega = new Map();
  for (const f of (existencias && existencias.filas) || []) {
    const k = `${f.cod}|${f.color}|${String(f.talla).toUpperCase()}`;
    enBodega.set(k, (enBodega.get(k) || 0) + (Number(f.existencia) || 0));
  }
  // Totales (solo prendas con talla correcta: las demás no se pueden pedir todavía)
  const suma = new Map();
  for (const p of personas) for (const it of p.items) {
    if (it.estado !== 'ok') continue;
    const k = `${it.cod}|${it.color}|${String(it.talla).toUpperCase()}`;
    if (!suma.has(k)) suma.set(k, { cod: it.cod, nombre: it.nombre, nombreErp: it.nombreErp, proveedor: it.proveedor, color: it.color, talla: it.talla, necesita: 0 });
    suma.get(k).necesita += it.cantidad;
  }
  const totales = [...suma.entries()].map(([k, t]) => {
    const bodega = enBodega.get(k) || 0;
    // La bodega es INFORMATIVA: lo del proveedor viene personalizado (rótulo por persona) y el stock
    // cambia entre el pedido y la entrega. Solo se descuenta lo que la gestora decida usar de bodega
    // en ese ítem (por ejemplo, para salir de un sobre-stock): parametros.usarBodega["cod|color|talla"].
    const usar = Math.min(Number(((par.usarBodega || {})[k])) || 0, bodega, t.necesita);
    const calculado = t.necesita - usar;
    // La gestora puede cambiar cuánto comprar (p. ej. el proveedor vende por docena): parametros.comprarAMano["cod|color|talla"]
    const aMano = (par.comprarAMano || {})[k];
    const cambiado = aMano != null && aMano !== '' && Number(aMano) >= 0 && Number(aMano) !== calculado;
    return { ...t, clave: k, bodega, usar, calculado, aMano: cambiado, comprar: cambiado ? Number(aMano) : calculado };
  }).sort((a, b) => (a.proveedor || 'ZZZ').localeCompare(b.proveedor || 'ZZZ') || a.nombre.localeCompare(b.nombre, 'es') || a.cod.localeCompare(b.cod) || compararTallas(a.talla, b.talla));

  const conFaltantes = personas.filter((p) => p.items.some((it) => it.estado !== 'ok'));
  const cifras = {
    reciben: personas.length,
    fuera: fuera.length,
    faltanTallas: conFaltantes.length,
    unidades: totales.reduce((a, t) => a + t.necesita, 0),
    comprar: totales.reduce((a, t) => a + t.comprar, 0),
    referenciasComprar: totales.filter((t) => t.comprar > 0).length,
  };
  return { personas, fuera, totales, cifras };
}

/* ---------- Archivo para proveedores (.xlsx: una hoja por proveedor) ---------- */

/** Nombre de hoja válido en Excel (máx. 31 caracteres, sin : \ / ? * [ ]). */
const nombreHoja = (t) => String(t).replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);

/**
 * Arma y descarga el Excel para los proveedores:
 *  - una hoja por proveedor con el paquete de cada persona (como Paquetes_Proveedor),
 *    ordenada por sede y persona, CON el código del ítem;
 *  - "Comprar": lo que falta por prenda, color y talla después de mirar la bodega;
 *  - "SIN PROVEEDOR" y "Faltan tallas" si hay, para que no se pierda nadie.
 */
function descargarArchivoProveedores(ronda, resultado, catalogo) {
  const color = (c) => (catalogo.colores && catalogo.colores[c]) || c;
  const libro = XLSX.utils.book_new();
  const porProveedor = new Map();
  const ordenadas = [...resultado.personas].sort((a, b) => (a.sede || '').localeCompare(b.sede || '', 'es') || a.nombre.localeCompare(b.nombre, 'es'));
  for (const p of ordenadas) for (const it of p.items) {
    if (it.estado !== 'ok') continue;
    const prov = it.proveedor || 'SIN PROVEEDOR';
    if (!porProveedor.has(prov)) porProveedor.set(prov, []);
    porProveedor.get(prov).push([p.sede, p.cedula, p.nombre, p.cargo, it.cod, it.nombreErp, color(it.color), it.talla, it.cantidad]);
  }
  const titulos = ['Sede', 'Cédula', 'Nombre', 'Cargo', 'Cod_Item', 'Prenda', 'Color', 'Talla', 'Cantidad'];
  const anchos = [26, 13, 36, 34, 10, 40, 12, 7, 9].map((wch) => ({ wch }));
  const provs = [...porProveedor.keys()].sort((a, b) => (a === 'SIN PROVEEDOR') - (b === 'SIN PROVEEDOR') || a.localeCompare(b));
  for (const prov of provs) {
    const hoja = XLSX.utils.aoa_to_sheet([titulos, ...porProveedor.get(prov)]);
    hoja['!cols'] = anchos;
    hoja['!autofilter'] = { ref: hoja['!ref'] };
    XLSX.utils.book_append_sheet(libro, hoja, nombreHoja(prov));
  }
  const compra = XLSX.utils.aoa_to_sheet([
    ['Proveedor', 'Cod_Item', 'Prenda', 'Color', 'Talla', 'Necesita', 'Usar de bodega', 'A comprar'],
    ...resultado.totales.filter((t) => t.comprar > 0).map((t) => [t.proveedor || 'SIN PROVEEDOR', t.cod, t.nombreErp, color(t.color), t.talla, t.necesita, t.usar || 0, t.comprar]),
  ]);
  compra['!cols'] = [14, 10, 40, 12, 7, 10, 10, 10].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(libro, compra, 'Comprar');
  const faltan = resultado.personas.filter((p) => p.items.some((it) => it.estado !== 'ok'));
  if (faltan.length) {
    const hoja = XLSX.utils.aoa_to_sheet([['Sede', 'Cédula', 'Nombre', 'Cargo', 'Le falta'],
      ...faltan.map((p) => [p.sede, p.cedula, p.nombre, p.cargo, p.items.filter((it) => it.estado !== 'ok').map((it) => `${it.nombre}${it.estado === 'noExiste' ? ` (talla ${it.talla} no existe)` : ''}`).join(', ')])]);
    hoja['!cols'] = [26, 13, 36, 34, 50].map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(libro, hoja, 'Faltan tallas');
  }
  XLSX.writeFile(libro, `Paquetes_Proveedor_${ronda.id}_${ronda.parametros.fechaEntrega}.xlsx`);
}

/* ---------- Pantalla: lista de rondas ---------- */
function EntregaMasiva({ raiz, usuario, avisar, catalogo, existencias, onIrA }) {
  const [rondas, setRondas] = useState(null);
  const [gente, setGente] = useState(null);
  const [abierta, setAbierta] = useState(null);

  /** Lee las rondas guardadas y las personas (las dos cosas que usa el cálculo). */
  const cargar = useCallback(async () => {
    const [r, g] = await Promise.all([leerTodos(raiz, CARPETA_RONDAS), leerTodos(raiz, C.personas)]);
    setRondas(r.map((x) => x.datos).filter(Boolean).sort((a, b) => (b.creada || '').localeCompare(a.creada || '')));
    setGente(g.map((x) => x.datos).filter(Boolean));
  }, [raiz]);
  useEffect(() => { cargar(); }, [cargar]);

  function nuevaRonda() {
    const id = siguienteId('RD', (rondas || []).map((r) => r.id));
    setAbierta({ version: 1, id, estado: 'preparacion', creada: new Date().toISOString(), creadaPor: usuario, parametros: parametrosPorDefecto(), bitacora: [] });
  }

  if (!rondas || !gente) return <div className="vacio"><span className="girando"><Icono nombre="cargando" tamano={28} /></span><p>Leyendo rondas y personas…</p></div>;
  if (abierta) return <RondaDotacion inicial={abierta} gente={gente} catalogo={catalogo} existencias={existencias} raiz={raiz} usuario={usuario} avisar={avisar}
                                     onVolver={async () => { setAbierta(null); await cargar(); }} />;
  const activas = gente.filter((p) => p.activo !== false).length;
  return (
    <>
      <header className="encabezado">
        <div><h1>Entrega masiva</h1><p>Las rondas de dotación (cada 3 o 6 meses) y las de ingresos nuevos: quién recibe, qué hay que comprar y el archivo para cada proveedor.</p></div>
        <div className="acciones"><button className="boton boton-principal" onClick={nuevaRonda} disabled={!catalogo || !activas}>+ Nueva ronda</button></div>
      </header>
      {(!catalogo || !activas) && (
        <div className="alerta aviso" style={{ marginBottom: 18 }}>
          {!catalogo ? 'Primero carga el catálogo. ' : ''}{!activas ? 'Primero carga las personas (maestro y tallas). ' : ''}
          <button className="boton boton-texto" style={{ padding: 0, minHeight: 0 }} onClick={() => onIrA(!catalogo ? 'catalogo' : 'personas')}>Ir allá →</button>
        </div>
      )}
      <div className="tarjeta">
        {!rondas.length ? (
          <div className="vacio"><h3>Todavía no hay rondas</h3><p>Una ronda reemplaza el EXCEL_DE_DOTACION: se ponen los parámetros (tope, cantidades, fecha) y el panel calcula todo con las personas y el catálogo.</p></div>
        ) : rondas.map((r) => (
          <div key={r.id} className="fila fila-tocable" role="button" tabIndex={0} onClick={() => setAbierta(r)}
               onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), setAbierta(r))}>
            <div className="icono-caja"><Icono nombre="paquete" /></div>
            <div className="fila-texto">
              <span className="fila-titulo">{r.parametros.nombre}</span>
              <span className="fila-sub">{r.id} — entrega {fechaLarga(r.parametros.fechaEntrega)}{r.parametros.ingresoDesde ? ' — ingresos nuevos' : ''}</span>
            </div>
            <div className="fila-lado">
              <span className={`etiqueta-estado ${r.estado === 'enviada' ? 'c-recibida' : 'c-aprobada'}`}>{r.estado === 'enviada' ? 'Entregando' : 'En preparación'}</span>
              {r.cifras && <span className="fila-sub numeros">{r.estado === 'enviada' && r.resultado ? (() => { const a = avanceEntrega(r, '1'); return `${a.entregadas.toLocaleString('es-CO')} de ${a.total.toLocaleString('es-CO')} entregadas`; })() : `${r.cifras.reciben.toLocaleString('es-CO')} personas · ${r.cifras.unidades.toLocaleString('es-CO')} un.`}</span>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- Pantalla: una ronda ---------- */
function RondaDotacion({ inicial, gente, catalogo, existencias, raiz, usuario, avisar, onVolver }) {
  const [ronda, setRonda] = useState(inicial);
  const [par, setPar] = useState(inicial.parametros);
  const [pestana, setPestana] = useState(inicial.estado === 'enviada' ? 'entrega' : inicial.rev ? 'quienes' : 'parametros');
  const [guardando, setGuardando] = useState(false);
  const congelada = ronda.estado === 'enviada';
  const cambiar = (campo, valor) => setPar((x) => ({ ...x, [campo]: valor }));

  // En preparación se recalcula con los datos de hoy; enviada muestra lo que se pidió.
  const resultado = useMemo(() => (congelada ? ronda.resultado : calcularRonda(gente, catalogo, existencias, par)), [congelada, ronda, gente, catalogo, existencias, par]);
  const { cifras } = resultado;

  /** Guarda la ronda (con el cálculo de este momento) en Rondas/<id>.json. */
  async function guardar(estado, accion) {
    setGuardando(true);
    try {
      const datos = { ...ronda, estado, parametros: par, cifras, resultado };
      anotar(datos, usuario, accion);
      const nuevo = await guardarConRev(raiz, CARPETA_RONDAS, `${ronda.id}.json`, datos, usuario);
      setRonda(nuevo);
      avisar(estado === 'enviada' ? 'Ronda marcada como enviada: queda congelada tal como se pidió.' : 'Ronda guardada.');
    } catch (e) { avisar(e.message, 'error'); } finally { setGuardando(false); }
  }

  const num = (n) => Number(n || 0).toLocaleString('es-CO');
  return (
    <>
      <header className="encabezado">
        <div>
          <button className="boton boton-texto" style={{ padding: 0, minHeight: 0 }} onClick={onVolver}>← Entrega masiva</button>
          <h1>{par.nombre || 'Ronda sin nombre'}</h1>
          <p>{ronda.id} — entrega {fechaLarga(par.fechaEntrega)} — {congelada ? `enviada al proveedor ${fechaCorta(ronda.modificado)}` : 'en preparación: se recalcula con los datos de hoy'}</p>
        </div>
        <div className="acciones">
          {!congelada && <button className="boton boton-secundario" disabled={guardando} onClick={() => guardar('preparacion', 'guardó la ronda')}>Guardar</button>}
          <button className="boton boton-principal" disabled={!cifras.unidades} onClick={() => { descargarArchivoProveedores(ronda, resultado, catalogo); avisar('Archivo para proveedores descargado.'); }}>Archivo para proveedores</button>
        </div>
      </header>

      {!congelada && (
        <div className="pasos-ronda">
          <span className="paso hecho">1 · Parámetros</span><span className="paso hecho">2 · Revisar quiénes y qué comprar</span>
          <span className="paso actual">3 · Archivo para proveedores y marcarla enviada</span><span className="paso">4 · Entrega por sede</span>
        </div>
      )}
      <div className="cifras">
        <div className="cifra fuerte"><strong>{num(cifras.reciben)}</strong><span>personas reciben</span></div>
        <div className="cifra"><strong>{num(cifras.unidades)}</strong><span>unidades en total</span></div>
        <div className="cifra"><strong>{num(cifras.comprar)}</strong><span>unidades a comprar</span></div>
        <div className={`cifra ${cifras.faltanTallas ? 'mala' : ''}`}><strong>{num(cifras.faltanTallas)}</strong><span>con tallas pendientes</span></div>
        <div className="cifra"><strong>{num(cifras.fuera)}</strong><span>activas que no reciben</span></div>
      </div>

      <div className="pestanas" role="tablist">
        {[...(congelada ? [['entrega', 'Entrega']] : []), ['parametros', 'Parámetros'], ['quienes', 'Quiénes reciben'], ['comprar', 'Qué comprar'], ['proveedores', 'Por proveedor']].map(([id, t]) => (
          <button key={id} role="tab" aria-selected={pestana === id} className={pestana === id ? 'activa' : ''} onClick={() => setPestana(id)}>{t}</button>
        ))}
      </div>

      {pestana === 'entrega' && congelada && <EntregaDeRonda ronda={ronda} onRonda={setRonda} catalogo={catalogo} raiz={raiz} usuario={usuario} avisar={avisar} />}
      {pestana === 'parametros' && <ParametrosRonda par={par} cambiar={cambiar} congelada={congelada} />}
      {pestana === 'quienes' && <QuienesReciben resultado={resultado} />}
      {pestana === 'comprar' && <QueComprar resultado={resultado} catalogo={catalogo} existencias={existencias} ronda={ronda} congelada={congelada}
                                             onUsar={(clave, cant) => cambiar('usarBodega', { ...(par.usarBodega || {}), [clave]: cant })}
                                             onComprar={(clave, cant) => { const x = { ...(par.comprarAMano || {}) }; if (cant == null) delete x[clave]; else x[clave] = cant; cambiar('comprarAMano', x); }} />}
      {pestana === 'proveedores' && <PorProveedor resultado={resultado} catalogo={catalogo} ronda={ronda} />}

      {!congelada && (
        <div className="tarjeta" style={{ marginTop: 24, padding: '14px 16px', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <p className="fila-sub" style={{ margin: 0, flex: 1, minWidth: 240 }}>Cuando le envíes el archivo a los proveedores, márcala como enviada: la ronda queda congelada tal como se pidió, aunque después cambien las personas o el catálogo.</p>
          <button className="boton boton-secundario" disabled={guardando || !cifras.unidades} onClick={() => guardar('enviada', 'marcó la ronda como enviada al proveedor')}>Marcar enviada al proveedor</button>
        </div>
      )}
    </>
  );
}

/** Parámetros de la ronda (lo que antes estaba en la hoja FILTRO). */
function ParametrosRonda({ par, cambiar, congelada }) {
  const campo = (id, texto, tipo, valor, alCambiar, extra = {}) => (
    <div className="fila-campo" {...(extra.ancho ? { className: 'fila-campo ancho' } : {})}>
      <label htmlFor={id}>{texto}</label>
      <input id={id} type={tipo} value={valor} disabled={congelada} onChange={(e) => alCambiar(e.target.value)} placeholder={extra.placeholder} min={extra.min} />
    </div>
  );
  const tope = Number(par.smmlv) * Number(par.numSmmlv);
  return (
    <>
      <h3 className="grupo-titulo">La ronda</h3>
      <div className="tarjeta formulario" style={{ marginBottom: 18 }}>
        {campo('r-nombre', 'Nombre', 'text', par.nombre, (v) => cambiar('nombre', v), { ancho: true })}
        {campo('r-fecha', 'Fecha de entrega', 'date', par.fechaEntrega, (v) => cambiar('fechaEntrega', v))}
        {campo('r-meses', 'Meses mínimos de antigüedad a esa fecha', 'number', par.mesesMinimo, (v) => cambiar('mesesMinimo', v), { min: 0 })}
        <div className="fila-campo"><label>Entregas en esta ronda</label>
          <div className="segmento" role="group" aria-label="Entregas en esta ronda">
            <button aria-pressed={Number(par.entregas) !== 2} disabled={congelada} onClick={() => cambiar('entregas', 1)}>Una</button>
            <button aria-pressed={Number(par.entregas) === 2} disabled={congelada} onClick={() => cambiar('entregas', 2)}>Doble dotación</button>
          </div></div>
        {Number(par.entregas) === 2 && campo('r-fecha2', 'Fecha de la segunda entrega', 'date', par.fechaEntrega2 || '', (v) => cambiar('fechaEntrega2', v))}
        {campo('r-ingreso', 'Solo ingresos nuevos desde (vacío = todos)', 'date', par.ingresoDesde, (v) => cambiar('ingresoDesde', v))}
        {campo('r-tipo', 'En el formato, “Tipo de vinculación”', 'text', par.tipoFormato || '', (v) => cambiar('tipoFormato', v), { placeholder: `1 ENTREGA ${String(par.fechaEntrega).slice(0, 4)}` })}
      </div>

      <h3 className="grupo-titulo">Quién recibe por salario</h3>
      <div className="tarjeta formulario" style={{ marginBottom: 8 }}>
        {campo('r-smmlv', 'Salario mínimo (SMMLV)', 'number', par.smmlv, (v) => cambiar('smmlv', v), { min: 0 })}
        {campo('r-num', 'Hasta cuántos salarios mínimos', 'number', par.numSmmlv, (v) => cambiar('numSmmlv', v), { min: 0 })}
      </div>
      <p className="nota-seccion" style={{ marginBottom: 18 }}>Reciben quienes ganan hasta {tope.toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })}. Si alguien no tiene salario en el maestro, se incluye.</p>

      <h3 className="grupo-titulo">Cantidad por persona</h3>
      <div className="tarjeta formulario" style={{ marginBottom: 8 }}>
        {[['CAMISA', 'Superior (camisa, camibuso…)'], ['JEAN', 'Inferior (jean, pantalón)'], ['BOTAS', 'Calzado'], ['UNICA', 'Talla única (gorra, delantal…)'], ['OTROS', 'Grupo OTROS (chaqueta, delantal especial…)']].map(([k, t]) => (
          <React.Fragment key={k}>{campo(`r-c-${k}`, t, "number", par.cantidades[k], (v) => cambiar("cantidades", { ...par.cantidades, [k]: v }), { min: 0 })}</React.Fragment>
        ))}
        {campo('r-gen', 'GENERAL: prendas sin cantidad arriba', 'number', par.cantidadGeneral, (v) => cambiar('cantidadGeneral', v), { placeholder: 'Vacío = 0', min: 0 })}
      </div>
      <p className="nota-seccion">Con 0 esa prenda no sale en la ronda (por ejemplo, botas que se entregan una vez al año). El grupo de cada prenda se cambia en Catálogo.</p>
    </>
  );
}

/** Quiénes reciben, a quiénes les faltan tallas y quiénes quedan por fuera (con el motivo). */
function QuienesReciben({ resultado }) {
  const [filtro, setFiltro] = useState('reciben');
  const [busqueda, setBusqueda] = useState('');
  const faltan = resultado.personas.filter((p) => p.items.some((it) => it.estado !== 'ok'));
  const grupos = [
    ['reciben', 'Reciben', resultado.personas],
    ['faltan', 'Tallas pendientes', faltan],
    ...Object.keys(MOTIVOS_FUERA).map((m) => [m, MOTIVOS_FUERA[m], resultado.fuera.filter((p) => p.motivo === m)]).filter((g) => g[2].length),
  ];
  const actual = (grupos.find((g) => g[0] === filtro) || grupos[0])[2];
  const palabras = paraBuscar(busqueda.trim()).split(/\s+/).filter(Boolean);
  const lista = actual.filter((p) => { const t = paraBuscar(`${p.nombre} ${p.cedula} ${p.cargo} ${p.sede}`); return palabras.every((w) => t.includes(w)); })
    .sort((a, b) => (a.sede || '').localeCompare(b.sede || '', 'es') || a.nombre.localeCompare(b.nombre, 'es'));
  const resumenItems = (p) => p.items.map((it) => (
    <span key={it.cod} className={it.estado === 'ok' ? '' : 'pista-mala'}>
      {it.nombre} {it.estado === 'ok' ? (it.talla === 'U' ? '' : it.talla) : it.estado === 'falta' ? '· falta talla' : `· ${it.talla} no existe`}{it.cantidad > 1 ? ` ×${it.cantidad}` : ''}
    </span>
  ));
  return (
    <>
      <div className="filtros">
        <div className="chips">
          {grupos.map(([id, t, l]) => <button key={id} className={`chip ${filtro === id ? 'activa' : ''}`} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{t} · {l.length.toLocaleString('es-CO')}</button>)}
        </div>
        <input className="buscador" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre, cédula, cargo o sede" aria-label="Buscar en la ronda" />
      </div>
      {filtro === 'faltan' && <p className="nota-seccion" style={{ marginTop: 0 }}>Lo que les falta no entra en el pedido. Cuando den la talla (encuesta o cambio de talla) la ronda se recalcula sola.</p>}
      <div className="tarjeta">
        {!lista.length ? <div className="vacio"><h3>Nadie aquí</h3></div> : lista.slice(0, 200).map((p) => (
          <div key={p.cedula} className="fila ronda-fila">
            <div className="fila-texto">
              <span className="fila-titulo">{nombreBonito(p.nombre)}</span>
              <span className="fila-sub numeros">C.C. {p.cedula} — {p.cargo} — {p.sede}{p.meses != null ? ` — ${p.meses} meses` : ''}</span>
            </div>
            <div className="ronda-items fila-sub">
              {p.items ? resumenItems(p) : MOTIVOS_FUERA[p.motivo]}
            </div>
          </div>
        ))}
        {lista.length > 200 && <p className="fila-sub" style={{ margin: 0, padding: '10px 16px' }}>Mostrando 200 de {lista.length.toLocaleString('es-CO')}. Usa el buscador.</p>}
      </div>
    </>
  );
}

/** Descarga un Excel de una sola hoja (títulos + filas). */
function descargarExcel(nombreArchivo, nombreHoja, titulos, filas, anchos) {
  const hoja = XLSX.utils.aoa_to_sheet([titulos, ...filas]);
  if (anchos) hoja['!cols'] = anchos.map((wch) => ({ wch }));
  hoja['!autofilter'] = { ref: hoja['!ref'] };
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, nombreHoja.slice(0, 31));
  XLSX.writeFile(libro, nombreArchivo);
}

/**
 * Lo que se necesita por prenda, color y talla. Se compra todo; la bodega es informativa.
 * En cada ítem se puede poner cuánto usar de bodega (para salir de un sobre-stock) y eso
 * se descuenta de lo que se compra. onUsar(clave, cantidad) lo guarda en los parámetros.
 */
function QueComprar({ resultado, catalogo, existencias, ronda, congelada, onUsar, onComprar }) {
  const [soloComprar, setSoloComprar] = useState(true);
  const [soloStock, setSoloStock] = useState(false);
  const filas = resultado.totales.filter((t) => (!soloComprar || t.comprar > 0) && (!soloStock || t.bodega > 0));
  const color = (c) => (catalogo.colores && catalogo.colores[c]) || c;
  const usando = resultado.totales.filter((t) => t.usar > 0);
  const aMano = resultado.totales.filter((t) => t.aMano);
  function excel() {
    descargarExcel(`Que_comprar_${ronda.id}.xlsx`, 'Qué comprar',
      ['Proveedor', 'Cod_Item', 'Prenda', 'Nombre simple', 'Color', 'Talla', 'Necesita', 'En bodega (informativo)', 'Usar de bodega', 'A comprar', 'Cambiado a mano (el cálculo decía)'],
      resultado.totales.map((t) => [t.proveedor || 'SIN PROVEEDOR', t.cod, t.nombreErp, t.nombre, color(t.color), t.talla, t.necesita, t.bodega, t.usar || 0, t.comprar, t.aMano ? t.calculado : '']),
      [14, 10, 40, 16, 12, 7, 10, 12, 12, 10, 14]);
  }
  let provAnterior = null;
  return (
    <>
      <div className="filtros">
        <div className="chips">
          <button className={`chip ${soloComprar ? 'activa' : ''}`} aria-pressed={soloComprar} onClick={() => setSoloComprar(true)}>A comprar · {resultado.totales.filter((t) => t.comprar > 0).length}</button>
          <button className={`chip ${!soloComprar ? 'activa' : ''}`} aria-pressed={!soloComprar} onClick={() => setSoloComprar(false)}>Todo · {resultado.totales.length}</button>
          <button className={`chip ${soloStock ? 'activa' : ''}`} aria-pressed={soloStock} onClick={() => setSoloStock(!soloStock)}>Con stock en bodega · {resultado.totales.filter((t) => t.bodega > 0).length}</button>
        </div>
        <button className="boton boton-secundario" onClick={excel}><Icono nombre="archivo" tamano={18} /> Excel</button>
      </div>
      <p className="nota-seccion" style={{ marginTop: 0 }}>
        Se compra todo lo que se necesita: el proveedor lo arma personalizado por persona y la bodega cambia antes de la entrega.
        La columna “En bodega” es informativa{existencias ? ` (bodega ${existencias.bodega} al ${fechaLarga(existencias.fecha)})` : ''}. Si quieres salir de un sobre-stock, pon en ese ítem cuánto usar de bodega.
        {usando.length > 0 && <strong> Usando bodega en {plural(usando.length, 'ítem', 'ítems')}: {usando.reduce((a, t) => a + t.usar, 0)} unidades menos por comprar.</strong>}
        {' '}“A comprar” también se puede cambiar (p. ej. si el proveedor vende por docena); queda marcado.
        {aMano.length > 0 && <strong> Cambiado a mano en {plural(aMano.length, 'ítem', 'ítems')}.</strong>}
      </p>
      <div className="tarjeta">
        {!filas.length ? <div className="vacio"><h3>Nada con este filtro</h3></div> : (
          <table className="tabla">
            <thead><tr><th>Prenda</th><th>Código</th><th>Color</th><th>Talla</th><th className="der">Necesita</th><th className="der">En bodega</th><th className="der">Usar de bodega</th><th className="der">A comprar</th></tr></thead>
            <tbody>
              {filas.map((t) => {
                const cabecera = t.proveedor !== provAnterior; provAnterior = t.proveedor;
                return (
                  <React.Fragment key={t.clave}>
                    {cabecera && <tr className="fila-grupo"><td colSpan={8}><strong>{t.proveedor || 'SIN PROVEEDOR'}</strong></td></tr>}
                    <tr>
                      <td><strong>{t.nombre}</strong><br /><span className="fila-sub">{prendaCorta(t.nombreErp)}</span></td>
                      <td className="numeros">{t.cod}</td><td>{color(t.color)}</td><td>{t.talla === 'U' ? 'Única' : t.talla}</td>
                      <td className="der numeros">{t.necesita}</td><td className="der numeros fila-sub">{t.bodega}</td>
                      <td className="der">{congelada || !t.bodega ? <span className="numeros">{t.usar || ''}</span>
                        : <input className="usar-bodega" type="number" min={0} max={Math.min(t.bodega, t.necesita)} value={t.usar || ''} placeholder="0"
                                 aria-label={`Usar de bodega en ${t.nombre} ${t.talla}`} onChange={(e) => onUsar(t.clave, Math.max(0, Math.min(Number(e.target.value) || 0, t.bodega, t.necesita)))} />}</td>
                      <td className="der">
                        {congelada ? <strong className="numeros">{t.comprar}</strong>
                          : <input className="usar-bodega" type="number" min={0} value={t.comprar} aria-label={`A comprar de ${t.nombre} ${t.talla}`}
                                   style={t.aMano ? { borderColor: 'var(--naranja, #c77700)', fontWeight: 700 } : { fontWeight: 700 }}
                                   onChange={(e) => onComprar(t.clave, e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0))} />}
                        {/* Si se cambió a mano: cuánto decía el cálculo y cómo volver a él */}
                        {t.aMano && <span className="fila-sub" style={{ display: 'block', fontSize: 12 }}>cálculo: {t.calculado}{!congelada && <> · <button className="boton boton-texto" style={{ padding: 0, minHeight: 0, fontSize: 12 }} onClick={() => onComprar(t.clave, null)}>volver</button></>}</span>}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

/**
 * Por proveedor: el resumen (personas, sedes, unidades) y, al abrir uno, el detalle por
 * ítem, talla y color. Se descarga en Excel (todos los proveedores, una fila por ítem/talla/color).
 */
function PorProveedor({ resultado, catalogo, ronda }) {
  const [abierto, setAbierto] = useState(null);
  const color = (c) => (catalogo.colores && catalogo.colores[c]) || c;
  const mapa = new Map();
  for (const p of resultado.personas) for (const it of p.items) {
    if (it.estado !== 'ok') continue;
    const k = it.proveedor || 'SIN PROVEEDOR';
    if (!mapa.has(k)) mapa.set(k, { personas: new Set(), sedes: new Set(), unidades: 0, comprar: 0 });
    const m = mapa.get(k); m.personas.add(p.cedula); m.sedes.add(p.sede); m.unidades += it.cantidad;
  }
  for (const t of resultado.totales) { const k = t.proveedor || 'SIN PROVEEDOR'; if (mapa.has(k)) mapa.get(k).comprar += t.comprar; }
  const lista = [...mapa.entries()].sort((a, b) => (a[0] === 'SIN PROVEEDOR') - (b[0] === 'SIN PROVEEDOR') || b[1].unidades - a[1].unidades);
  const detalle = (prov) => resultado.totales.filter((t) => (t.proveedor || 'SIN PROVEEDOR') === prov);
  function excel() {
    descargarExcel(`Detalle_proveedores_${ronda.id}.xlsx`, 'Detalle por proveedor',
      ['Proveedor', 'Cod_Item', 'Prenda', 'Nombre simple', 'Color', 'Talla', 'Unidades', 'A comprar'],
      resultado.totales.map((t) => [t.proveedor || 'SIN PROVEEDOR', t.cod, t.nombreErp, t.nombre, color(t.color), t.talla, t.necesita, t.comprar]),
      [14, 10, 40, 16, 12, 7, 10, 10]);
  }
  return (
    <>
      <div className="filtros" style={{ marginTop: 0 }}>
        <p className="nota-seccion" style={{ margin: 0, flex: 1 }}>Toca un proveedor para ver el detalle por ítem, talla y color. “Archivo para proveedores” trae además el paquete de cada persona por sede.</p>
        <button className="boton boton-secundario" onClick={excel}><Icono nombre="archivo" tamano={18} /> Excel del detalle</button>
      </div>
      <div className="tarjeta">
        {!lista.length ? <div className="vacio"><h3>Nada para los proveedores</h3></div> : (
          <table className="tabla">
            <thead><tr><th>Proveedor</th><th className="der">Personas</th><th className="der">Sedes</th><th className="der">Unidades</th><th className="der">A comprar</th></tr></thead>
            <tbody>{lista.map(([prov, m]) => (
              <React.Fragment key={prov}>
                <tr className={`fila-tocable ${prov === 'SIN PROVEEDOR' ? 'malo' : ''}`} onClick={() => setAbierto(abierto === prov ? null : prov)} style={{ cursor: 'pointer' }}>
                  <td><strong>{abierto === prov ? '▾' : '▸'} {prov}</strong></td><td className="der numeros">{m.personas.size.toLocaleString('es-CO')}</td><td className="der numeros">{m.sedes.size}</td>
                  <td className="der numeros">{m.unidades.toLocaleString('es-CO')}</td><td className="der numeros"><strong>{m.comprar.toLocaleString('es-CO')}</strong></td>
                </tr>
                {abierto === prov && detalle(prov).map((t) => (
                  <tr key={t.clave} className="fila-detalle">
                    <td style={{ paddingLeft: 28 }}>{t.nombre} <span className="fila-sub">· {t.cod} · {prendaCorta(t.nombreErp)}</span></td>
                    <td colSpan={2}>{color(t.color)} · talla {t.talla === 'U' ? 'única' : t.talla}</td>
                    <td className="der numeros">{t.necesita}</td><td className="der numeros">{t.comprar}</td>
                  </tr>
                ))}
              </React.Fragment>
            ))}</tbody>
          </table>
        )}
      </div>
    </>
  );
}

/* ==========================================================================
   PASO 4 · LA ENTREGA DE LA RONDA
   Cuando la ronda ya se envió al proveedor y llegan los paquetes, la gestora:
   - ve el avance por sede (cuántos ya recibieron),
   - imprime los formatos SC-ERP-GHU-FOR-020 de la sede (uno por persona;
     con doble dotación, uno por cada entrega),
   - marca quién recibió (queda en el historial de la persona) o quién no y por qué,
   - saca el plano SDO para el ERP con lo entregado entre dos fechas.
   Se guarda en la misma ronda: entregas: { "1": { cédula: {...} }, "2": {...} }.
   ========================================================================== */

const MOTIVOS_NO_ENTREGA = ['No vino a recibir', 'Incapacidad o vacaciones', 'Se retiró', 'Llegó la talla equivocada', 'Falta una prenda en el paquete'];

/** Lo que se entrega a una persona en la entrega n (con doble dotación, la mitad en cada una). */
function itemsDeEntrega(persona, par) {
  const veces = Number(par.entregas) === 2 ? 2 : 1;
  return persona.items.filter((it) => it.estado === 'ok').map((it) => ({ ...it, cantidad: Math.max(1, Math.round(it.cantidad / veces)) }));
}

/** Una persona de la ronda vestida de "solicitud", para reutilizar el formato y el plano. */
function comoSolicitud(ronda, persona, n, registro) {
  const par = ronda.parametros;
  return {
    id: `${ronda.id}-${persona.cedula}${Number(par.entregas) === 2 ? `-E${n}` : ''}`,
    proceso: 'ronda', estado: registro && registro.estado === 'entregada' ? 'entregada' : 'pendiente',
    subtipo: par.tipoFormato || `${n} ENTREGA ${String(par.fechaEntrega).slice(0, 4)}`,
    persona: { cedula: persona.cedula, nombre: persona.nombre, cargo: persona.cargo, sede: persona.sede, ccosto: persona.ccosto },
    fechas: { entregada: (registro && registro.fecha) || (n === 2 ? par.fechaEntrega2 : par.fechaEntrega) || par.fechaEntrega },
    items: itemsDeEntrega(persona, par).map((it) => ({ prenda: it.nombreErp, talla: it.talla, cant: it.cantidad, color: it.color })),
    plano: registro && registro.plano,
    cedula: persona.cedula,
  };
}

/** Avance de la entrega: por sede, cuántos tienen paquete, cuántos ya recibieron y cuántos no. */
function avanceEntrega(ronda, n) {
  const registros = ((ronda.entregas || {})[n]) || {};
  const conPaquete = ronda.resultado.personas.filter((p) => p.items.some((it) => it.estado === 'ok'));
  const sedes = new Map();
  for (const p of conPaquete) {
    if (!sedes.has(p.sede)) sedes.set(p.sede, { sede: p.sede, total: 0, entregadas: 0, no: 0 });
    const s = sedes.get(p.sede); s.total += 1;
    const r = registros[p.cedula];
    if (r && r.estado === 'entregada') s.entregadas += 1; else if (r && r.estado === 'no_entregada') s.no += 1;
  }
  const lista = [...sedes.values()].sort((a, b) => a.sede.localeCompare(b.sede, 'es'));
  const total = lista.reduce((a, s) => a + s.total, 0), entregadas = lista.reduce((a, s) => a + s.entregadas, 0), no = lista.reduce((a, s) => a + s.no, 0);
  return { conPaquete, registros, sedes: lista, total, entregadas, no };
}

/** Pestaña "Entrega" de una ronda enviada al proveedor. */
function EntregaDeRonda({ ronda, onRonda, catalogo, raiz, usuario, avisar }) {
  const par = ronda.parametros;
  const doble = Number(par.entregas) === 2;
  const [n, setN] = useState('1');
  const av = avanceEntrega(ronda, n);
  const [sede, setSede] = useState(() => (av.sedes.find((s) => s.entregadas + s.no < s.total) || av.sedes[0] || {}).sede || '');
  const [filtro, setFiltro] = useState('pendientes');
  const [busqueda, setBusqueda] = useState('');
  const [marcadas, setMarcadas] = useState(new Set());
  const [fecha, setFecha] = useState(hoyISO());
  const [formatos, setFormatos] = useState(null);
  const [plano, setPlano] = useState(false);
  const [noEntrega, setNoEntrega] = useState(null);   // { motivo } mientras está abierto el diálogo
  const [guardando, setGuardando] = useState(false);
  const [armandoPdf, setArmandoPdf] = useState(null);  // "Armando 40 de 152…" mientras se hacen los PDF

  /** Descarga un .zip con el FOR-020 en PDF de cada persona de la ronda: una carpeta por sede, archivo = cédula. */
  async function pdfsPorPersona() {
    const sols = [...av.conPaquete].sort((a, b) => (a.sede || '').localeCompare(b.sede || '', 'es') || a.nombre.localeCompare(b.nombre, 'es'))
      .map((p) => comoSolicitud(ronda, p, n, av.registros[p.cedula]));
    setArmandoPdf(`Armando 0 de ${sols.length}…`);
    try {
      const blob = await zipFormatosPorSede(sols, raiz, catalogo, (h, t) => setArmandoPdf(`Armando ${h} de ${t}…`));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `Formatos_${ronda.id}${doble ? `_entrega${n}` : ''}.zip`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      avisar(`Listo: ${sols.length} formatos en PDF, una carpeta por sede.`);
    } catch (e) { avisar(`No se pudieron armar los PDF: ${e.message}`, 'error'); } finally { setArmandoPdf(null); }
  }

  const deSede = av.conPaquete.filter((p) => p.sede === sede);
  const estadoDe = (p) => (av.registros[p.cedula] || {}).estado || 'pendiente';
  const palabras = paraBuscar(busqueda.trim()).split(/\s+/).filter(Boolean);
  const lista = deSede
    .filter((p) => filtro === 'todas' || (filtro === 'pendientes' ? estadoDe(p) === 'pendiente' : estadoDe(p) === filtro))
    .filter((p) => { const t = paraBuscar(`${p.nombre} ${p.cedula} ${p.cargo}`); return palabras.every((w) => t.includes(w)); })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const elegidas = lista.filter((p) => marcadas.has(p.cedula));
  const todasMarcadas = lista.length > 0 && lista.every((p) => marcadas.has(p.cedula));
  const alternar = (ced) => setMarcadas((m) => { const x = new Set(m); x.has(ced) ? x.delete(ced) : x.add(ced); return x; });

  /**
   * Guarda en la ronda el estado de varias personas (entregada / no_entregada / null = pendiente)
   * y, a las que recibieron, les deja la entrega en su historial de Personas.
   */
  async function guardarEstados(personas, valor, accion) {
    setGuardando(true);
    try {
      const datos = JSON.parse(JSON.stringify(ronda));
      datos.entregas = datos.entregas || {};
      datos.entregas[n] = datos.entregas[n] || {};
      for (const p of personas) {
        if (valor) datos.entregas[n][p.cedula] = { ...valor, usuario, guardado: new Date().toISOString() };
        else delete datos.entregas[n][p.cedula];
      }
      anotar(datos, usuario, accion);
      datos.bitacora = (datos.bitacora || []).slice(-80);
      const nuevo = await guardarConRev(raiz, CARPETA_RONDAS, `${ronda.id}.json`, datos, usuario);
      onRonda(nuevo);
      if (valor && valor.estado === 'entregada') {
        let fallas = 0;
        for (const p of personas) {
          try { await registrarEntregaEnPersona(raiz, usuario, comoSolicitud(nuevo, p, n, valor)); } catch (e) { fallas++; }
        }
        if (fallas) avisar(`${fallas} personas no quedaron con la entrega en su historial.`, 'error');
      }
      setMarcadas(new Set());
      avisar(`${plural(personas.length, 'persona', 'personas')}: ${accion.toLowerCase()}.`);
    } catch (e) { avisar(e.message, 'error'); } finally { setGuardando(false); }
  }

  /** Para el plano: las entregadas, vestidas de solicitud, con su fecha real de entrega. */
  const entregadasComoSol = av.conPaquete.filter((p) => estadoDe(p) === 'entregada').map((p) => comoSolicitud(ronda, p, n, av.registros[p.cedula]));
  async function marcarPlano(elegidasPlano, marca) {
    const datos = JSON.parse(JSON.stringify(ronda));
    for (const s of elegidasPlano) if (datos.entregas[n][s.cedula]) datos.entregas[n][s.cedula].plano = marca;
    anotar(datos, usuario, `Salió en el plano SDO${marca.consecutivo ? ` ${marca.consecutivo}` : ''} (${elegidasPlano.length} entregas)`);
    onRonda(await guardarConRev(raiz, CARPETA_RONDAS, `${ronda.id}.json`, datos, usuario));
  }

  const etiqueta = { pendiente: ['Pendiente', 'c-aprobada'], entregada: ['Entregada', 'c-enviada'], no_entregada: ['No se entregó', 'c-rechazada'] };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  return (
    <>
      <div className="filtros" style={{ alignItems: 'center' }}>
        {doble && (
          <div className="segmento" role="group" aria-label="Qué entrega">
            <button aria-pressed={n === '1'} onClick={() => { setN('1'); setMarcadas(new Set()); }}>Primera entrega</button>
            <button aria-pressed={n === '2'} onClick={() => { setN('2'); setMarcadas(new Set()); }}>Segunda entrega</button>
          </div>
        )}
        <div className="campo-en-linea"><label htmlFor="e-fecha">Fecha de entrega</label><input id="e-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
        <span className="fila-sub" style={{ flex: 1 }}>Llevas <strong>{av.entregadas.toLocaleString('es-CO')} de {av.total.toLocaleString('es-CO')}</strong> entregadas ({pct(av.entregadas, av.total)} %){av.no ? ` · ${av.no} no se entregaron` : ''}.</span>
        <button className="boton boton-secundario" disabled={!!armandoPdf || !av.conPaquete.length} onClick={pdfsPorPersona}
                title="Un PDF del formato por persona, con la cédula como nombre, en una carpeta por sede">
          <Icono nombre="archivo" tamano={18} /> {armandoPdf || 'PDF por persona (todas las sedes)'}
        </button>
        <button className="boton boton-secundario" disabled={!entregadasComoSol.length} onClick={() => setPlano(true)}><Icono nombre="archivo" tamano={18} /> Plano para el ERP</button>
      </div>

      <div className="dos-columnas">
        {/* Sedes con su avance */}
        <div className="tarjeta lista-cargos" style={{ maxHeight: 620, overflowY: 'auto' }}>
          {av.sedes.map((s) => (
            <button key={s.sede} className={`fila fila-tocable sede-avance ${sede === s.sede ? 'elegida' : ''}`} onClick={() => { setSede(s.sede); setMarcadas(new Set()); }}>
              <span className="fila-texto">
                <span className="fila-titulo">{s.sede}</span>
                <span className="barra-progreso fina"><span style={{ width: `${pct(s.entregadas, s.total)}%` }} /></span>
                <span className="fila-sub numeros">{s.entregadas} de {s.total}{s.no ? ` · ${s.no} no` : ''}</span>
              </span>
            </button>
          ))}
        </div>

        {/* Personas de la sede elegida */}
        <section>
          <div className="filtros" style={{ marginTop: 0 }}>
            <div className="chips">
              {[['pendientes', 'Pendientes'], ['entregada', 'Entregadas'], ['no_entregada', 'No se entregaron'], ['todas', 'Todas']].map(([id, t]) => {
                const c = deSede.filter((p) => id === 'todas' || (id === 'pendientes' ? estadoDe(p) === 'pendiente' : estadoDe(p) === id)).length;
                return <button key={id} className={`chip ${filtro === id ? 'activa' : ''}`} aria-pressed={filtro === id} onClick={() => { setFiltro(id); setMarcadas(new Set()); }}>{t} · {c}</button>;
              })}
            </div>
            <input className="buscador" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre, cédula o cargo" aria-label="Buscar en la sede" />
          </div>
          <div className="acciones" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
            <button className="boton boton-secundario" disabled={!lista.length}
                    onClick={() => setFormatos((elegidas.length ? elegidas : lista).map((p) => comoSolicitud(ronda, p, n, av.registros[p.cedula])))}>
              <Icono nombre="archivo" tamano={18} /> Formatos {elegidas.length ? `(${elegidas.length})` : `de ${filtro === 'todas' ? 'la sede' : 'la lista'} (${lista.length})`}
            </button>
            <button className="boton boton-principal" disabled={guardando || !elegidas.length || elegidas.some((p) => estadoDe(p) === 'entregada')}
                    onClick={() => guardarEstados(elegidas, { estado: 'entregada', fecha }, 'Marcó como entregadas')}>Recibieron ({elegidas.length})</button>
            <button className="boton boton-secundario" disabled={guardando || !elegidas.length} onClick={() => setNoEntrega({ motivo: MOTIVOS_NO_ENTREGA[0], detalle: '' })}>No se entregó</button>
            {elegidas.some((p) => estadoDe(p) !== 'pendiente') && <button className="boton boton-texto" disabled={guardando} onClick={() => guardarEstados(elegidas, null, 'Volvió a pendiente')}>Volver a pendiente</button>}
          </div>
          <div className="tarjeta">
            {!lista.length ? <div className="vacio"><h3>{filtro === 'pendientes' ? 'Nadie pendiente en esta sede' : 'Nadie aquí'}</h3></div> : (
              <>
                <label className="fila con-casilla-flex">
                  <input type="checkbox" checked={todasMarcadas} onChange={() => setMarcadas(todasMarcadas ? new Set() : new Set(lista.map((p) => p.cedula)))} />
                  <span className="fila-sub">Marcar las {lista.length} de la lista</span>
                </label>
                {lista.map((p) => {
                  const r = av.registros[p.cedula]; const [t, cls] = etiqueta[estadoDe(p)];
                  return (
                    <label key={p.cedula} className={`fila ronda-fila con-casilla-flex ${marcadas.has(p.cedula) ? 'marcada' : ''}`}>
                      <input type="checkbox" checked={marcadas.has(p.cedula)} onChange={() => alternar(p.cedula)} aria-label={`Elegir a ${nombreBonito(p.nombre)}`} />
                      <span className="fila-texto">
                        <span className="fila-titulo">{nombreBonito(p.nombre)}</span>
                        <span className="fila-sub numeros">C.C. {p.cedula} — {p.cargo}</span>
                        <span className="fila-sub">{itemsDeEntrega(p, par).map((it) => `${it.nombre} ${it.talla === 'U' ? '' : it.talla}${it.cantidad > 1 ? ` ×${it.cantidad}` : ''}`).join(' · ')}</span>
                      </span>
                      <span className="fila-lado" style={{ textAlign: 'right' }}>
                        <span className={`etiqueta-estado ${cls}`}>{t}</span>
                        {r && <span className="fila-sub">{r.estado === 'entregada' ? `Recibió el ${fechaDMA(r.fecha)}` : r.motivo}{r.plano ? ' · en plano' : ''}</span>}
                      </span>
                    </label>
                  );
                })}
              </>
            )}
          </div>
        </section>
      </div>

      {noEntrega && (
        <div className="dialogo-fondo" onClick={() => !guardando && setNoEntrega(null)}>
          <div className="dialogo dialogo-ancho" role="dialog" aria-modal="true" aria-labelledby="t-noent" onClick={(e) => e.stopPropagation()}>
            <h2 id="t-noent">No se entregó · {plural(elegidas.length, 'persona', 'personas')}</h2>
            <p>Queda anotado el motivo; si después reciben, se marcan como entregadas.</p>
            <div className="campo"><label htmlFor="ne-motivo">Motivo</label>
              <select id="ne-motivo" value={noEntrega.motivo} onChange={(e) => setNoEntrega({ ...noEntrega, motivo: e.target.value })}>
                {MOTIVOS_NO_ENTREGA.map((m) => <option key={m}>{m}</option>)}<option>Otro</option>
              </select></div>
            {noEntrega.motivo === 'Otro' && <div className="campo" style={{ marginTop: 8 }}><label htmlFor="ne-det">¿Cuál?</label><input id="ne-det" value={noEntrega.detalle} maxLength={120} onChange={(e) => setNoEntrega({ ...noEntrega, detalle: e.target.value })} /></div>}
            <div className="acciones" style={{ marginTop: 14 }}>
              <button className="boton boton-secundario" disabled={guardando} onClick={() => setNoEntrega(null)}>Cancelar</button>
              <button className="boton boton-principal" disabled={guardando || (noEntrega.motivo === 'Otro' && !noEntrega.detalle.trim())}
                      onClick={async () => { const motivo = noEntrega.motivo === 'Otro' ? noEntrega.detalle.trim() : noEntrega.motivo; await guardarEstados(elegidas, { estado: 'no_entregada', fecha, motivo }, `Marcó como no entregadas (${motivo})`); setNoEntrega(null); }}>Guardar</button>
            </div>
          </div>
        </div>
      )}
      {formatos && <HojaFormato sol={formatos} raiz={raiz} catalogo={catalogo} onCerrar={() => setFormatos(null)} />}
      {plano && <DialogoPlanoSdo proceso="ronda" titulo={`${par.nombre}${doble ? ` · entrega ${n}` : ''}`} prefijo={ronda.id} solicitudes={entregadasComoSol}
                                 catalogo={catalogo} raiz={raiz} usuario={usuario} avisar={avisar} alMarcar={marcarPlano}
                                 onCancelar={() => setPlano(false)} onListo={() => setPlano(false)} />}
    </>
  );
}

/* ==========================================================================
   EJEMPLO DE ENTREGA MASIVA
   Para que en la carpeta de ejemplo se pueda recorrer todo: ~160 personas
   inventadas (nombres y cédulas de mentira) con cargos, sedes y centros de costo
   REALES del catálogo, sus tallas, algunas sin tallas, nuevas o sobre el tope,
   y una ronda ya enviada al proveedor con parte de la entrega hecha.
   ========================================================================== */

const NOMBRES_EJ = ['MARIA FERNANDA', 'JUAN CAMILO', 'LUISA', 'CARLOS ANDRES', 'DIANA MARCELA', 'JHON JAIRO', 'PAOLA ANDREA', 'ANDRES FELIPE', 'YULIANA', 'DIEGO ALEJANDRO', 'SANDRA MILENA', 'BRAYAN', 'LEIDY JOHANA', 'OSCAR EDUARDO', 'VALENTINA', 'JORGE IVAN', 'ANGIE PAOLA', 'CRISTIAN DAVID', 'NATALIA', 'WILMER'];
const APELLIDOS_EJ = ['GOMEZ', 'RODRIGUEZ', 'MARTINEZ', 'LOPEZ', 'GARCIA', 'HERNANDEZ', 'CASTILLO', 'MOSQUERA', 'VALENCIA', 'RIASCOS', 'OSPINA', 'CAICEDO', 'MURILLO', 'BETANCUR', 'QUINTERO', 'ARANGO', 'ZAPATA', 'CARDONA', 'RENTERIA', 'PALACIOS'];

/** Números al azar pero siempre los mismos (el ejemplo sale igual cada vez). */
function azarFijo(semilla) { let x = semilla; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; }

/** Arma las personas inventadas a partir de las reglas reales del catálogo. */
function genteDeEjemplo(catalogo, cuantas = 160) {
  const azar = azarFijo(20261209);
  const elegir = (l) => l[Math.floor(azar() * l.length)];
  const idx = indexarCatalogo(catalogo);
  // Pocas sedes (tiendas) para que cada una tenga un grupo de gente, como en una entrega real
  const tiendas = Object.keys(catalogo.sedes).filter((k) => /^SC /.test(catalogo.sedes[k]));
  const conReglas = new Set(catalogo.reglas.filter((r) => r.ambito === 'SEDE').map((r) => r.idAmbito));
  const sedes = [...tiendas.filter((k) => conReglas.has(k)).slice(0, 3), ...tiendas.filter((k) => !conReglas.has(k)).slice(0, 5)];
  const ccostos = Object.keys(catalogo.ccostos);
  const reglas = catalogo.reglas.filter((r) => catalogo.cargos[r.idCargo]);
  const gente = []; const vistas = new Set();
  let intentos = 0;
  while (gente.length < cuantas && intentos++ < cuantas * 20) {
    const r = elegir(reglas);
    if (r.ambito === 'SEDE' && !sedes.includes(r.idAmbito)) continue;
    const genero = r.genero === 'F' || r.genero === 'M' ? r.genero : (azar() < 0.5 ? 'F' : 'M');
    const p = {
      idCargo: r.idCargo, cargo: catalogo.cargos[r.idCargo], genero,
      idSede: r.ambito === 'SEDE' ? r.idAmbito : elegir(sedes),
      idCcosto: r.ambito === 'CENTRO COSTO' ? r.idAmbito : elegir(ccostos),
    };
    if (!catalogo.sedes[p.idSede] || !catalogo.ccostos[p.idCcosto]) continue;
    const leToca = prendasDelColaborador(catalogo, p);
    if (!leToca.length) continue;
    const clave = `${p.idCargo}|${p.idSede}|${p.idCcosto}|${genero}`;
    if (vistas.has(clave) && azar() < 0.6) continue;
    vistas.add(clave);
    // Tallas: para cada prenda que le toca, una talla que exista en el catálogo
    const tallas = {};
    for (const { prenda, regla } of leToca) {
      if (prenda.tipoTalla === 'UNICA') continue;
      const tipo = prenda.tipoTalla === 'JEAN' ? 'inferior' : prenda.tipoTalla === 'BOTAS' ? 'calzado' : /OVEROL/i.test(prenda.nombreErp) ? 'overol' : /SACO/i.test(prenda.nombreErp) ? 'saco' : 'superior';
      const opciones = (idx.tallasPorCod.get(prenda.cod) || []).filter((t) => !regla.color || t.color === regla.color);
      if (!tallas[tipo] && opciones.length) tallas[tipo] = opciones[Math.min(opciones.length - 1, Math.floor(opciones.length * (0.25 + azar() * 0.5)))].talla;
    }
    const i = gente.length;
    const nombre = `${elegir(APELLIDOS_EJ)} ${elegir(APELLIDOS_EJ)} ${genero === 'F' ? elegir(NOMBRES_EJ.filter((_, k) => k % 2 === 0)) : elegir(NOMBRES_EJ.filter((_, k) => k % 2 === 1))}`;
    const anios = 0.3 + azar() * 6;
    const ingreso = new Date(); ingreso.setDate(ingreso.getDate() - Math.round(anios * 365));
    gente.push({
      ...p, nombre, cedula: String(1000100000 + i * 7919),
      sede: catalogo.sedes[p.idSede], ccosto: catalogo.ccostos[p.idCcosto], idUn: '99', un: 'UN EJEMPLO',
      fechaIngreso: i % 25 === 3 ? enDias(-20) : ingreso.toISOString().slice(0, 10),   // unas pocas recién llegadas
      salario: i % 30 === 7 ? 4800000 : 1750905 + Math.round(azar() * 900000),         // unas pocas sobre el tope
      activo: i % 53 !== 11,                                                            // y unas pocas retiradas
      tallas: i % 12 === 5 ? {} : tallas,                                               // y otras sin tallas
      correo: `persona${i + 1}@ejemplo.com`,
    });
  }
  return gente;
}

/**
 * Escribe en la carpeta de ejemplo las personas inventadas y una ronda ya enviada
 * al proveedor, con la primera sede entregada completa y la segunda a medias.
 */
async function ejemploEntregaMasiva(raiz, usuario) {
  const catalogo = window.CATALOGO_EJEMPLO, existencias = window.EXISTENCIAS_EJEMPLO;
  const carpeta = await subcarpeta(raiz, C.personas);
  const inventadas = genteDeEjemplo(catalogo);
  for (const p of inventadas) {
    await escribirJson(carpeta, archivoPersona(p.cedula), { version: 1, rev: 1, ...p, entregas: [], historialTallas: [], bitacora: [], tallasEncuesta: { fecha: enDias(-60) } });
  }
  const gente = (await leerTodos(raiz, C.personas)).map((x) => x.datos).filter(Boolean);
  const par = { ...parametrosPorDefecto(), nombre: 'Dotación de ejemplo', fechaEntrega: enDias(-3) };
  const resultado = calcularRonda(gente, catalogo, existencias, par);
  // Entrega a medias: la primera sede completa, la segunda la mitad y una persona que no vino
  const sedes = [...new Set(resultado.personas.map((p) => p.sede))].sort((a, b) => a.localeCompare(b, 'es'));
  const entregas = { 1: {} };
  const marca = { fecha: enDias(-2), usuario: 'Gestora de ejemplo', guardado: haceDias(2) };
  resultado.personas.filter((p) => p.sede === sedes[0]).forEach((p) => { entregas[1][p.cedula] = { ...marca, estado: 'entregada' }; });
  resultado.personas.filter((p) => p.sede === sedes[1]).forEach((p, i) => {
    if (i % 2 === 0) entregas[1][p.cedula] = { ...marca, estado: 'entregada' };
    else if (i === 1) entregas[1][p.cedula] = { ...marca, estado: 'no_entregada', motivo: 'Incapacidad o vacaciones' };
  });
  const ronda = {
    version: 1, rev: 1, id: 'RD-0001', estado: 'enviada', creada: haceDias(20), creadaPor: 'Gestora de ejemplo',
    parametros: par, cifras: resultado.cifras, resultado, entregas,
    modificado: haceDias(10), modificadoPor: 'Gestora de ejemplo',
    bitacora: [{ fecha: haceDias(20), usuario: 'Gestora de ejemplo', accion: 'Creó la ronda' }, { fecha: haceDias(10), usuario: 'Gestora de ejemplo', accion: 'Marcó la ronda como enviada al proveedor' }],
  };
  await escribirJson(await subcarpeta(raiz, C.rondas), 'RD-0001.json', ronda);
}
