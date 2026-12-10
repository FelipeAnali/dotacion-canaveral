/* ==========================================================================
   AJUSTES
   Lo que la gestora puede cambiar sin tocar código. Se guarda en
   Fuentes/ajustes.json y, al abrir la carpeta, manda sobre config.js:
     - Correos: asunto y texto de citación, envío a la sede y rechazo
     - Solicitudes: días para alerta, topes de cambio, motivos de rechazo y a quién va la factura de las compras
     - Rondas: valores con los que arranca cada ronda nueva (SMMLV, tope, cantidades)
     - Carpeta: revisar carpetas, versión y copia de seguridad
   Si ajustes.json no existe o le falta algo, se usa lo de config.js.
   ========================================================================== */

const ARCHIVO_AJUSTES = 'ajustes.json';

/** Copia intacta de config.js tal como vino (para "Restaurar" y para mezclar). */
const CONFIG_ORIGINAL = JSON.parse(JSON.stringify(CONFIG));

/** Valores de arranque de una ronda nueva (los mismos de la hoja FILTRO del Excel). */
const RONDA_ORIGINAL = { smmlv: 1750905, numSmmlv: 2, mesesMinimo: 2, cantidades: { CAMISA: 1, JEAN: 1, BOTAS: 0, UNICA: 1, OTROS: 1 } };

/** Ajustes efectivos: lo de config.js con lo guardado en ajustes.json encima. */
function ajustesEfectivos(guardados) {
  const g = guardados || {};
  const correos = {};
  for (const k of Object.keys(CONFIG_ORIGINAL.correos)) correos[k] = { ...CONFIG_ORIGINAL.correos[k], ...((g.correos || {})[k] || {}) };
  return {
    correos,
    motivosRechazo: Array.isArray(g.motivosRechazo) && g.motivosRechazo.length ? g.motivosRechazo : CONFIG_ORIGINAL.motivosRechazo,
    topesCambio: { ...CONFIG_ORIGINAL.topesCambio, ...(g.topesCambio || {}) },
    diasAlerta: g.diasAlerta != null ? Number(g.diasAlerta) : CONFIG_ORIGINAL.diasAlerta,
    correosFactura: Array.isArray(g.correosFactura) ? g.correosFactura : (CONFIG_ORIGINAL.correosFactura || []),
    tipoDocumentoReintegro: g.tipoDocumentoReintegro != null ? g.tipoDocumentoReintegro : (CONFIG_ORIGINAL.tipoDocumentoReintegro || ''),
    ronda: { ...RONDA_ORIGINAL, ...(g.ronda || {}), cantidades: { ...RONDA_ORIGINAL.cantidades, ...((g.ronda || {}).cantidades || {}) } },
  };
}

/** Pone los ajustes en CONFIG para que todo el panel los use (correos, alertas, topes, rondas). */
function aplicarAjustes(guardados) {
  const a = ajustesEfectivos(guardados);
  CONFIG.correos = a.correos;
  CONFIG.motivosRechazo = a.motivosRechazo;
  CONFIG.topesCambio = a.topesCambio;
  CONFIG.diasAlerta = a.diasAlerta;
  CONFIG.correosFactura = a.correosFactura;
  CONFIG.tipoDocumentoReintegro = a.tipoDocumentoReintegro;
  CONFIG.rondaPorDefecto = a.ronda;
}

/** Lee Fuentes/ajustes.json (o null) y lo aplica. Se llama cada vez que se carga la carpeta. */
async function cargarAjustes(raiz) {
  const guardados = await leerFuente(raiz, ARCHIVO_AJUSTES, null);
  aplicarAjustes(guardados);
  return guardados;
}

/* Datos de ejemplo para la vista previa de los correos */
const SOL_MUESTRA = {
  id: 'CO-0007', proceso: 'compra', persona: { nombre: 'GOMEZ RUIZ LAURA MARCELA', sede: 'SC PASOANCHO' },
  cita: { fecha: '2026-12-10' }, rechazo: { motivo: 'Falta el adjunto o no se lee bien', detalle: '' },
  items: [{ prenda: 'DOTA.CAMIBUSO DAMA TIPO POLO', talla: 'M', cant: 1 }, { prenda: 'DOTA.JEAN DAMA CLASICO CANAVERAL OSCURO', talla: '10', cant: 1 }],
};

function Ajustes({ raiz, usuario, avisar, esEjemplo, carpeta, catalogo, existencias, onCambio }) {
  const [guardados, setGuardados] = useState(null);
  const [aj, setAj] = useState(null);
  const [pestana, setPestana] = useState('correos');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => { (async () => {
    const g = await leerFuente(raiz, ARCHIVO_AJUSTES, null);
    setGuardados(g); setAj(ajustesEfectivos(g));
  })(); }, [raiz]);

  if (!aj) return <div className="vacio"><span className="girando"><Icono nombre="cargando" tamano={28} /></span><p>Leyendo ajustes…</p></div>;
  const cambio = JSON.stringify(aj) !== JSON.stringify(ajustesEfectivos(guardados));

  /** Guarda Fuentes/ajustes.json (con control de choques) y lo aplica en todo el panel. */
  async function guardar() {
    setGuardando(true);
    try {
      const datos = { version: 1, ...(guardados || {}), ...aj };
      anotar(datos, usuario, 'cambió los ajustes');
      datos.bitacora = datos.bitacora.slice(-50);
      const nuevo = await guardarConRev(raiz, C.fuentes, ARCHIVO_AJUSTES, datos, usuario);
      setGuardados(nuevo); aplicarAjustes(nuevo);
      avisar('Ajustes guardados. Ya se usan en todo el panel.');
      onCambio();
    } catch (e) { avisar(e.message, 'error'); } finally { setGuardando(false); }
  }

  return (
    <>
      <header className="encabezado">
        <div>
          <h1>Ajustes</h1>
          <p>Lo que se puede cambiar sin tocar el código. Se guarda en la carpeta (Fuentes/ajustes.json), así que vale para todos los que abran el panel.{guardados && guardados.modificadoPor ? ` Último cambio: ${guardados.modificadoPor}, ${fechaCorta(guardados.modificado)}.` : ''}</p>
        </div>
        <div className="acciones">
          {cambio && <button className="boton boton-secundario" disabled={guardando} onClick={() => setAj(ajustesEfectivos(guardados))}>Descartar</button>}
          <button className="boton boton-principal" disabled={!cambio || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar ajustes'}</button>
        </div>
      </header>
      <div className="pestanas" role="tablist">
        {[['correos', 'Correos'], ['solicitudes', 'Solicitudes'], ['rondas', 'Rondas'], ['carpeta', 'Carpeta y copia']].map(([id, t]) => (
          <button key={id} role="tab" aria-selected={pestana === id} className={pestana === id ? 'activa' : ''} onClick={() => setPestana(id)}>{t}</button>
        ))}
      </div>
      {pestana === 'correos' && <AjustesCorreos aj={aj} setAj={setAj} />}
      {pestana === 'solicitudes' && <AjustesSolicitudes aj={aj} setAj={setAj} />}
      {pestana === 'rondas' && <AjustesRondas aj={aj} setAj={setAj} />}
      {pestana === 'carpeta' && <AjustesCarpeta raiz={raiz} avisar={avisar} esEjemplo={esEjemplo} carpeta={carpeta} catalogo={catalogo} existencias={existencias} guardados={guardados} />}
    </>
  );
}

/** Plantillas de correo con vista previa. Power Automate envía exactamente esto. */
function AjustesCorreos({ aj, setAj }) {
  const [tipo, setTipo] = useState('citacion_presencial');
  const p = aj.correos[tipo];
  const cambiar = (campo, valor) => setAj({ ...aj, correos: { ...aj.correos, [tipo]: { ...p, [campo]: valor } } });
  // Vista previa con la plantilla que se está editando (sin guardar todavía)
  const previa = (() => {
    const antes = CONFIG.correos;
    try { CONFIG.correos = aj.correos; return textoCorreo(SOL_MUESTRA, tipo); } finally { CONFIG.correos = antes; }
  })();
  const distinto = JSON.stringify(p) !== JSON.stringify(CONFIG_ORIGINAL.correos[tipo]);
  return (
    <>
      <div className="filtros">
        <div className="chips">
          {Object.entries(TIPOS_CORREO).map(([k, t]) => <button key={k} className={`chip ${tipo === k ? 'activa' : ''}`} aria-pressed={tipo === k} onClick={() => setTipo(k)}>{t}</button>)}
        </div>
      </div>
      <div className="dos-columnas-iguales">
        <section>
          <h3 className="grupo-titulo">Plantilla</h3>
          <div className="tarjeta">
            <div className="fila-campo"><label htmlFor="c-asunto">Asunto</label>
              <input id="c-asunto" value={p.asunto} maxLength={120} onChange={(e) => cambiar('asunto', e.target.value)} /></div>
            <div className="fila-campo"><label htmlFor="c-cuerpo">Texto</label>
              <textarea id="c-cuerpo" className="area-texto" rows={10} value={p.cuerpo} onChange={(e) => cambiar('cuerpo', e.target.value)} /></div>
          </div>
          <p className="nota-seccion">Se reemplazan solos: {'{nombre} {nombreCompleto} {cedula} {cargo} {id} {proceso} {fecha} {sede} {prendas} {motivo} {factura} {valor}'}. Una línea en blanco separa párrafos.</p>
          {distinto && <button className="boton boton-texto" style={{ marginLeft: 6 }} onClick={() => setAj({ ...aj, correos: { ...aj.correos, [tipo]: { ...CONFIG_ORIGINAL.correos[tipo] } } })}>Restaurar el texto original</button>}
        </section>
        <section>
          <h3 className="grupo-titulo">Así le llega al colaborador</h3>
          <div className="tarjeta vista-correo">
            <p className="fila-sub" style={{ margin: 0 }}>Asunto</p>
            <p style={{ margin: '0 0 12px', fontWeight: 600 }}>{previa.asunto}</p>
            <div dangerouslySetInnerHTML={{ __html: previa.cuerpoHtml }} />
          </div>
        </section>
      </div>
    </>
  );
}

/** Alertas, topes de cambio y motivos rápidos de rechazo. */
function AjustesSolicitudes({ aj, setAj }) {
  const [nuevo, setNuevo] = useState('');
  // Lo que se escribe en "correos de facturación" tal cual (con comas), para poder seguir escribiendo
  const [textoFactura, setTextoFactura] = useState((aj.correosFactura || []).join(', '));
  const numero = (v) => (v === '' ? '' : Math.max(0, Number(v) || 0));
  const motivos = aj.motivosRechazo;
  const mover = (i, d) => { const m = [...motivos]; [m[i], m[i + d]] = [m[i + d], m[i]]; setAj({ ...aj, motivosRechazo: m }); };
  return (
    <>
      <h3 className="grupo-titulo">Reglas</h3>
      <div className="tarjeta formulario" style={{ marginBottom: 8 }}>
        <div className="fila-campo ancho"><label htmlFor="a-dias">Días esperando para que una solicitud salga en rojo (y en “Hoy”)</label>
          <input id="a-dias" type="number" min={1} value={aj.diasAlerta} onChange={(e) => setAj({ ...aj, diasAlerta: numero(e.target.value) })} /></div>
        <div className="fila-campo"><label htmlFor="a-tope">Cambio de talla y deterioro: máximo por prenda</label>
          <input id="a-tope" type="number" min={0} value={aj.topesCambio.porPrenda} onChange={(e) => setAj({ ...aj, topesCambio: { ...aj.topesCambio, porPrenda: numero(e.target.value) } })} /></div>
        <div className="fila-campo"><label htmlFor="a-botas">Cambio de talla y deterioro: máximo de botas</label>
          <input id="a-botas" type="number" min={0} value={aj.topesCambio.botas} onChange={(e) => setAj({ ...aj, topesCambio: { ...aj.topesCambio, botas: numero(e.target.value) } })} /></div>
      </div>
      <p className="nota-seccion" style={{ marginBottom: 18 }}>Si alguien pide más del máximo, la solicitud sale marcada para que ella lo revise.</p>

      <h3 className="grupo-titulo">Factura de las compras</h3>
      <div className="tarjeta formulario" style={{ marginBottom: 8 }}>
        <div className="fila-campo ancho"><label htmlFor="a-factura">Correos de facturación (separados por coma)</label>
          <input id="a-factura" type="text" inputMode="email" value={textoFactura} placeholder="Correos de facturación (separados por coma)"
                 onChange={(e) => { setTextoFactura(e.target.value); setAj({ ...aj, correosFactura: e.target.value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean) }); }} /></div>
      </div>
      <p className="nota-seccion" style={{ marginBottom: 18 }}>Al marcar entregada una compra se sube la factura en PDF y les llega por correo con la factura adjunta.
        {(aj.correosFactura || []).some((c) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) && <strong className="pista-mala"> Revisa: hay un correo mal escrito.</strong>}</p>

      <h3 className="grupo-titulo">Planos para el ERP</h3>
      <div className="tarjeta formulario" style={{ marginBottom: 8 }}>
        <div className="fila-campo ancho"><label htmlFor="a-reint">Tipo de documento del reintegro (novedades)</label>
          <input id="a-reint" type="text" maxLength={6} value={aj.tipoDocumentoReintegro} placeholder="El que usan en el ERP para la entrada"
                 onChange={(e) => setAj({ ...aj, tipoDocumentoReintegro: e.target.value.toUpperCase().trim() })} /></div>
      </div>
      <p className="nota-seccion" style={{ marginBottom: 18 }}>Las salidas siempre van como SDO, bodega 90104 y motivo vacío. Los reintegros de las novedades salen en su propia hoja con este tipo de documento.</p>

      <h3 className="grupo-titulo">Motivos rápidos de rechazo</h3>
      <div className="tarjeta">
        {motivos.map((m, i) => (
          <div key={i} className="fila motivo-fila">
            <input value={m} aria-label={`Motivo ${i + 1}`} maxLength={140} onChange={(e) => { const x = [...motivos]; x[i] = e.target.value; setAj({ ...aj, motivosRechazo: x }); }} />
            <button className="boton boton-texto" disabled={i === 0} aria-label="Subir" onClick={() => mover(i, -1)}>↑</button>
            <button className="boton boton-texto" disabled={i === motivos.length - 1} aria-label="Bajar" onClick={() => mover(i, 1)}>↓</button>
            <button className="boton boton-texto rojo" disabled={motivos.length <= 1} onClick={() => setAj({ ...aj, motivosRechazo: motivos.filter((_, j) => j !== i) })}>Quitar</button>
          </div>
        ))}
        <div className="fila motivo-fila">
          <input value={nuevo} placeholder="Escribe un motivo nuevo" aria-label="Motivo nuevo" maxLength={140} onChange={(e) => setNuevo(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Enter' && nuevo.trim()) { setAj({ ...aj, motivosRechazo: [...motivos, nuevo.trim()] }); setNuevo(''); } }} />
          <button className="boton boton-secundario" disabled={!nuevo.trim()} onClick={() => { setAj({ ...aj, motivosRechazo: [...motivos, nuevo.trim()] }); setNuevo(''); }}>Agregar</button>
        </div>
      </div>
      <p className="nota-seccion">El primero es el que sale marcado al rechazar. Al rechazar siempre se puede escribir otro.</p>
    </>
  );
}

/** Valores con los que arranca cada ronda nueva de Entrega masiva. */
function AjustesRondas({ aj, setAj }) {
  const r = aj.ronda;
  const poner = (campo, valor) => setAj({ ...aj, ronda: { ...r, [campo]: valor } });
  const num = (v) => (v === '' ? '' : Math.max(0, Number(v) || 0));
  return (
    <>
      <p className="nota-seccion" style={{ marginTop: 0, marginBottom: 12 }}>Cada ronda nueva arranca con estos valores; dentro de la ronda se pueden cambiar solo para esa. Las rondas ya creadas no cambian.</p>
      <h3 className="grupo-titulo">Quién recibe</h3>
      <div className="tarjeta formulario" style={{ marginBottom: 18 }}>
        <div className="fila-campo"><label htmlFor="ar-smmlv">Salario mínimo (SMMLV) — cámbialo cada enero</label>
          <input id="ar-smmlv" type="number" min={0} value={r.smmlv} onChange={(e) => poner('smmlv', num(e.target.value))} /></div>
        <div className="fila-campo"><label htmlFor="ar-num">Hasta cuántos salarios mínimos</label>
          <input id="ar-num" type="number" min={0} value={r.numSmmlv} onChange={(e) => poner('numSmmlv', num(e.target.value))} /></div>
        <div className="fila-campo"><label htmlFor="ar-meses">Meses mínimos de antigüedad</label>
          <input id="ar-meses" type="number" min={0} value={r.mesesMinimo} onChange={(e) => poner('mesesMinimo', num(e.target.value))} /></div>
      </div>
      <h3 className="grupo-titulo">Cantidad por persona</h3>
      <div className="tarjeta formulario">
        {[['CAMISA', 'Superior (camisa, camibuso…)'], ['JEAN', 'Inferior (jean, pantalón)'], ['BOTAS', 'Calzado'], ['UNICA', 'Talla única (gorra, delantal…)'], ['OTROS', 'Grupo OTROS (chaqueta, delantal especial…)']].map(([k, t]) => (
          <div key={k} className="fila-campo"><label htmlFor={`ar-${k}`}>{t}</label>
            <input id={`ar-${k}`} type="number" min={0} value={r.cantidades[k]} onChange={(e) => poner('cantidades', { ...r.cantidades, [k]: num(e.target.value) })} /></div>
        ))}
      </div>
    </>
  );
}

/** Carpeta: revisar que estén todas las subcarpetas, versión y copia de seguridad de lo importante. */
function AjustesCarpeta({ raiz, avisar, esEjemplo, carpeta, catalogo, existencias, guardados }) {
  const [revisando, setRevisando] = useState(false);
  const [conteo, setConteo] = useState(null);

  useEffect(() => { (async () => {
    const n = {};
    for (const [k, nombre] of Object.entries(C)) {
      if (k === 'procesados') continue;
      n[nombre] = (await listar(await subcarpeta(raiz, nombre))).filter((x) => x.tipo === 'file').length;
    }
    setConteo(n);
  })(); }, [raiz]);

  async function revisar() {
    setRevisando(true);
    try {
      const creadas = await prepararEstructura(raiz);
      avisar(creadas.length ? `Se crearon: ${creadas.join(', ')}.` : 'Todas las carpetas están en su sitio.');
    } catch (e) { avisar(e.message, 'error'); } finally { setRevisando(false); }
  }

  /** Descarga en un solo .json lo que no se puede volver a armar fácil: catálogo, existencias, ajustes y personas. */
  async function copia() {
    const personas = (await leerTodos(raiz, C.personas)).map((x) => x.datos).filter(Boolean);
    const datos = { version: 1, fecha: new Date().toISOString(), panel: VERSION_PANEL, catalogo, existencias, ajustes: guardados, personas };
    descargarTexto(`copia_dotacion_${hoyISO()}.json`, JSON.stringify(datos), 'application/json');
    avisar('Copia de seguridad descargada.');
  }

  return (
    <>
      <h3 className="grupo-titulo">Carpeta</h3>
      <div className="tarjeta" style={{ marginBottom: 18 }}>
        <div className="fila"><div className="icono-caja"><Icono nombre="carpeta" /></div>
          <div className="fila-texto"><span className="fila-titulo">{esEjemplo ? 'Carpeta de ejemplo (en memoria, no se guarda)' : carpeta}</span>
            <span className="fila-sub">Versión del panel {VERSION_PANEL}</span></div>
          <div className="fila-lado"><button className="boton boton-secundario" disabled={revisando} onClick={revisar}>Revisar carpetas</button></div>
        </div>
        {conteo && Object.entries(conteo).map(([nombre, n]) => (
          <div key={nombre} className="fila"><div className="icono-caja suave"><Icono nombre="carpeta" /></div>
            <div className="fila-texto"><span className="fila-titulo">{nombre}</span></div>
            <div className="fila-lado"><span className="fila-sub numeros">{n.toLocaleString('es-CO')} {n === 1 ? 'archivo' : 'archivos'}</span></div>
          </div>
        ))}
      </div>
      <h3 className="grupo-titulo">Copia de seguridad</h3>
      <div className="tarjeta" style={{ padding: '14px 16px', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <p className="fila-sub" style={{ margin: 0, flex: 1, minWidth: 240 }}>Descarga en un solo archivo el catálogo, las existencias, los ajustes y las personas con sus tallas. OneDrive ya guarda versiones, pero conviene bajar una copia antes de cambios grandes (por ejemplo, antes de actualizar el catálogo desde el ERP).</p>
        <button className="boton boton-principal" onClick={copia}>Descargar copia</button>
      </div>
    </>
  );
}
