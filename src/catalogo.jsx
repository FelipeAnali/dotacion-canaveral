/* ============================================================================
   CATÁLOGO DE DOTACIÓN (va dentro de panel.jsx al construir; ver herramientas/construir.js)
   ----------------------------------------------------------------------------
   El catálogo es la BASE de todo: el formulario de las personas, las solicitudes,
   el pedido, los paquetes y las novedades leen de aquí. Vive en un solo archivo:
       Dotacion/Fuentes/catalogo.json
   y las existencias de bodega en:
       Dotacion/Fuentes/existencias.json
   (cada reporte del ERP que se sube queda guardado en Fuentes/ERP/).

   DOS CARAS DE LA MISMA PRENDA:
     - nombreErp: "DOTA.CAMISA AC CABALLERO BLANCA CANAVERA" → lo que usamos nosotros (con Cod_Item).
     - nombre:    "Camisa"                                   → lo que ve el colaborador en el formulario.
   El colaborador nunca escribe códigos: elige "Camisa talla L" y la regla de su
   cargo (por sede, centro de costo o global, y por género) dice cuál es el ítem real.

   FORMATO DE catalogo.json
     { version, rev, actualizado, actualizadoPor,
       proveedores: ["RT", "FERREZOL", ...],
       tiposTalla:  { CAMISA: "Superior...", JEAN: "...", BOTAS: "...", UNICA: "..." },
       colores: { "BCO": "Blanco", ... }, cargos: { "187": "ASESOR DE EXPERIENCIA", ... },
       sedes:   { "901": "SEDE ADMINISTRATIVA", ... }, ccostos: { "200303": "CARNES ROJAS", ... },
       prendas: [{ cod, nombreErp, nombre, tipoTalla, proveedor, activa, linea, grupoCantidad }],
       tallas:  [{ cod, color, talla }],                  ← tallas válidas por prenda y color
       reglas:  [{ id, idCargo, ambito: GLOBAL|CENTRO COSTO|SEDE, idAmbito, genero: ""|F|M, cod, color }],
       bitacora: [{ fecha, usuario, accion }] }           ← últimas 300 acciones
   ============================================================================ */

const ARCHIVO_CATALOGO = 'catalogo.json';
const ARCHIVO_EXISTENCIAS = 'existencias.json';
const CARPETA_ERP = 'ERP';
const AMBITOS = { GLOBAL: 'Todo el cargo', 'CENTRO COSTO': 'Centro de costo', SEDE: 'Sede' };
const GENEROS = { '': 'Ambos', F: 'Mujer', M: 'Hombre' };

/**
 * Nombre simple que ve el colaborador, propuesto desde el nombre del ERP.
 * "DOTA.CAMIBUSO DAMA TIPO POLO" → "Camibuso"; "...MATERNO..." → "Camibuso materno".
 * Es solo una PROPUESTA: la gestora lo corrige en la ficha de la prenda.
 */
const PALABRAS_PRENDA = {
  CAMIBUSO: 'Camibuso', CAMISA: 'Camisa', BLUSA: 'Blusa', JEAN: 'Jean', PANTALON: 'Pantalón', BOTA: 'Botas', BOTAS: 'Botas',
  OVEROL: 'Overol', SACO: 'Saco', COFIA: 'Cofia', GORRA: 'Gorra', DELANTAL: 'Delantal', BATOLA: 'Batola', TAPABOCAS: 'Tapabocas',
  TAPABOCA: 'Tapabocas', CHAQUETA: 'Chaqueta', ZUECO: 'Zuecos', MONJA: 'Monja', UNIFORME: 'Uniforme', BRAZALETES: 'Brazalete',
  MEDIA: 'Medias', MEDIAS: 'Medias', PASAMONTANAS: 'Pasamontañas', CHALECO: 'Chaleco', GUANTES: 'Guantes', PETO: 'Peto',
};
function nombreSimplePropuesto(nombreErp) {
  const mayus = txt(nombreErp).toUpperCase();
  const palabras = mayus.replace(/^DOTA\.?\s*/, '').split(/\s+/);
  const base = palabras.map((w) => PALABRAS_PRENDA[w]).find(Boolean) || nombreBonito(palabras[0] || nombreErp);
  const femenina = ['Camisa', 'Blusa', 'Batola', 'Chaqueta', 'Medias', 'Gorra', 'Cofia', 'Monja'].includes(base);
  const extra = [];
  if (/MATERN/.test(mayus)) extra.push(femenina ? 'materna' : 'materno');
  if (/TERMIC/.test(mayus)) extra.push(base === 'Medias' ? 'térmicas' : femenina ? 'térmica' : 'térmico');
  if (base === 'Botas' && /PLASTIC/.test(mayus)) extra.push('de caucho');
  return [base, ...extra].join(' ');
}

/** Tallas válidas por NOMBRE de prenda (lo que usa la revisión automática de las solicitudes). */
function tallasValidasDesdeCatalogo(cat) {
  if (!cat) return {};
  const idx = indexarCatalogo(cat);
  const salida = {};
  (cat.prendas || []).forEach((p) => {
    salida[p.nombreErp.toUpperCase()] = [...new Set((idx.tallasPorCod.get(p.cod) || []).map((t) => t.talla.toUpperCase()))];
  });
  return salida;
}

/* ---------- Leer Excel en el navegador (SheetJS, incluido en el archivo) ---------- */

/** Lee un .xlsx / .xlsm y devuelve { nombreHoja: [[celdas], ...] }. Solo LEE: nunca escribe el Excel. */
async function leerExcel(archivo) {
  const libro = XLSX.read(await archivo.arrayBuffer(), { type: 'array', cellDates: true });
  const hojas = {};
  libro.SheetNames.forEach((n) => { hojas[n] = XLSX.utils.sheet_to_json(libro.Sheets[n], { header: 1, raw: true, defval: null }); });
  return hojas;
}

/** Busca la fila de títulos que tenga TODAS las columnas pedidas. Devuelve { fila, col: {nombre: índice} } o null. */
function buscarTitulos(filas, columnas) {
  for (let i = 0; i < Math.min(filas.length, 15); i++) {
    const celdas = (filas[i] || []).map((c) => txt(c));
    if (columnas.every((c) => celdas.includes(c))) {
      const col = {}; celdas.forEach((c, j) => { if (c && !(c in col)) col[c] = j; });
      return { fila: i, col };
    }
  }
  return null;
}

/** Filas de una hoja como objetos, desde su fila de títulos. */
function tablaDeHoja(hojas, nombre, columnas) {
  const filas = hojas[nombre];
  if (!filas) throw new Error(`El Excel no tiene la hoja "${nombre}".`);
  const t = buscarTitulos(filas, columnas);
  if (!t) throw new Error(`La hoja "${nombre}" no tiene las columnas ${columnas.join(', ')}.`);
  return filas.slice(t.fila + 1).filter((f) => f && f.some((c) => c != null && c !== '')).map((f) => {
    const o = {}; Object.entries(t.col).forEach(([k, j]) => { o[k] = f[j]; }); return o;
  });
}

/**
 * CARGA INICIAL: arma catalogo.json desde EXCEL_DE_DOTACION (hojas CAT_Item, CAT_ItemTalla,
 * REL_CargoItem, CAT_Cargo, CAT_Sede, CAT_CentroCosto, CAT_Color y, si está, EXISTENCIAS).
 * Si CAT_Item ya trae la columna PROVEEDOR (la del archivo de actualización), la usa.
 */
async function catalogoDesdeExcelDotacion(archivo, usuario) {
  const h = await leerExcel(archivo);
  const items = tablaDeHoja(h, 'CAT_Item', ['Cod_Item', 'Descripcion_Item']);
  const dic = (hoja, k, v) => { try { return Object.fromEntries(tablaDeHoja(h, hoja, [k, v]).filter((r) => txt(r[k])).map((r) => [txt(r[k]), txt(r[v])])); } catch (e) { return {}; } };
  const prendas = items.filter((r) => txt(r.Cod_Item)).map((r) => {
    const proveedor = txt(r.PROVEEDOR || r.Proveedor);
    return {
      cod: codigoItem(r.Cod_Item), nombreErp: txt(r.Descripcion_Item), nombre: nombreSimplePropuesto(r.Descripcion_Item),
      tipoTalla: txt(r.Tipo_Talla).toUpperCase() || 'UNICA', proveedor,
      activa: 'PROVEEDOR' in r || 'Proveedor' in r ? !!proveedor : txt(r.Activo).toUpperCase() !== 'NO',
      linea: txt(r.LINEA), grupoCantidad: txt(r.Grupo_Cantidad),
    };
  });
  const tallas = tablaDeHoja(h, 'CAT_ItemTalla', ['Cod_Item', 'Talla']).filter((r) => txt(r.Cod_Item))
    .map((r) => ({ cod: codigoItem(r.Cod_Item), color: txt(r.Cod_Color), talla: txt(r.Talla) }));
  const reglas = tablaDeHoja(h, 'REL_CargoItem', ['Id_Cargo', 'Cod_Item']).filter((r) => txt(r.Cod_Item))
    .map((r, i) => ({ id: txt(r.Id_RCI) || `RCI${String(i + 1).padStart(4, '0')}`, idCargo: txt(r.Id_Cargo), ambito: txt(r.Ambito).toUpperCase() || 'GLOBAL',
      idAmbito: txt(r.Id_Ambito), genero: txt(r.Cod_Genero).toUpperCase(), cod: codigoItem(r.Cod_Item), color: txt(r.Cod_Color) }));
  const proveedores = [...new Set(prendas.map((p) => p.proveedor).filter(Boolean))].sort();
  const catalogo = {
    version: 1, rev: 0, proveedores,
    tiposTalla: { CAMISA: 'Superior (camisa, camibuso, saco, overol)', JEAN: 'Inferior (jean, pantalón)', BOTAS: 'Calzado', UNICA: 'Única (no lleva talla)' },
    colores: dic('CAT_Color', 'Cod_Color', 'Nombre_Color'), cargos: dic('CAT_Cargo', 'Id_Cargo', 'Nombre_Cargo'),
    sedes: dic('CAT_Sede', 'Id_Sede', 'Nombre_Sede'), ccostos: dic('CAT_CentroCosto', 'Id_Ccosto', 'Nombre_Ccosto'),
    prendas, tallas, reglas, bitacora: [],
  };
  anotar(catalogo, usuario, `Cargó el catálogo desde ${archivo.name}: ${prendas.length} prendas, ${tallas.length} tallas, ${reglas.length} reglas`);
  let existencias = null;
  try { const inv = inventarioDesdeHojas({ EXISTENCIAS: h.EXISTENCIAS }); existencias = inv.bodegas.length ? inv.bodegas.sort((a, b) => b.total - a.total)[0] : null; } catch (e) { /* sin existencias */ }
  return { catalogo, existencias };
}

/**
 * Lee el reporte de inventario del ERP (como dota_3_dic): columnas Item, Desc. item,
 * Desc. detalle ext. 1 (talla), Desc. detalle ext. 2 (color), Existencia y, si están,
 * LINEA N2 y Proveedor. Las filas "90101", "90104"... marcan el inicio de cada bodega.
 * El Proveedor puede venir solo en la primera fila de cada ítem: se copia a las demás.
 */
function inventarioDesdeHojas(hojas) {
  const columnas = ['Item', 'Desc. detalle ext. 1', 'Desc. detalle ext. 2', 'Existencia'];
  const encontradas = Object.entries(hojas).map(([n, f]) => ({ n, f, t: f && buscarTitulos(f, columnas) })).filter((x) => x.t);
  if (!encontradas.length) throw new Error('No encontré una hoja con las columnas del reporte de inventario (Item, Desc. detalle ext. 1, Desc. detalle ext. 2, Existencia).');
  // Si hay varias hojas con ese formato, se usa la que tenga más filas (el reporte completo)
  const { n, f, t } = encontradas.sort((a, b) => b.f.length - a.f.length)[0];
  const c = t.col;
  const bodegas = []; let actual = null; let provItem = {}; let ultimoItem = '';
  for (const fila of f.slice(t.fila + 1)) {
    if (!fila) continue;
    const item = txt(fila[c.Item]);
    if (!item) continue;
    const esBodega = /^9\d{4}$/.test(item) && !txt(fila[c['Desc. item']]);
    if (esBodega) { actual = { id: item, filas: [], total: 0 }; bodegas.push(actual); continue; }
    if (!actual) { actual = { id: 'ÚNICA', filas: [], total: 0 }; bodegas.push(actual); }
    const cod = codigoItem(item);
    const prov = c.Proveedor != null ? txt(fila[c.Proveedor]) : '';
    if (cod !== ultimoItem) { ultimoItem = cod; }
    if (prov) provItem[cod] = prov;
    const existencia = Number(fila[c.Existencia]) || 0;
    actual.filas.push({ cod, nombreErp: txt(fila[c['Desc. item']]), talla: txt(fila[c['Desc. detalle ext. 1']]), color: txt(fila[c['Desc. detalle ext. 2']]),
      existencia, linea: c['LINEA N2'] != null ? txt(fila[c['LINEA N2']]) : '' });
    actual.total += existencia;
  }
  bodegas.forEach((b) => b.filas.forEach((x) => { x.proveedor = provItem[x.cod] || ''; }));
  return { hoja: n, bodegas: bodegas.filter((b) => b.filas.length) };
}

/** Compara el catálogo con una bodega del ERP: qué hay nuevo, qué falta y cómo cambian las existencias. */
function compararConErp(cat, bodega, existenciasAntes) {
  const idx = indexarCatalogo(cat);
  const llaveTalla = (x) => `${x.cod}|${x.color}|${x.talla}`;
  const tallasCat = new Set((cat.tallas || []).map(llaveTalla));
  const codsErp = new Map();
  bodega.filas.forEach((x) => { if (!codsErp.has(x.cod)) codsErp.set(x.cod, x); });
  const nuevasPrendas = [...codsErp.values()].filter((x) => !idx.porCod.has(x.cod))
    .map((x) => ({ cod: x.cod, nombreErp: x.nombreErp, linea: x.linea, proveedor: x.proveedor }));
  const vistas = new Set();
  const nuevasTallas = bodega.filas.filter((x) => idx.porCod.has(x.cod) && !tallasCat.has(llaveTalla(x)))
    .filter((x) => !vistas.has(llaveTalla(x)) && vistas.add(llaveTalla(x)))
    .map((x) => ({ cod: x.cod, color: x.color, talla: x.talla }));
  const faltanEnErp = (cat.prendas || []).filter((p) => p.activa && !codsErp.has(p.cod)).map((p) => p.cod);
  const proveedorDistinto = [...codsErp.values()].filter((x) => x.proveedor && idx.porCod.has(x.cod) && idx.porCod.get(x.cod).proveedor !== x.proveedor)
    .map((x) => ({ cod: x.cod, antes: idx.porCod.get(x.cod).proveedor || '(sin proveedor)', despues: x.proveedor }));
  const antes = new Map(((existenciasAntes && existenciasAntes.filas) || []).map((x) => [llaveTalla(x), x.existencia]));
  let suben = 0; let bajan = 0;
  bodega.filas.forEach((x) => { const a = antes.get(llaveTalla(x)) || 0; if (x.existencia > a) suben++; else if (x.existencia < a) bajan++; });
  return {
    nuevasPrendas, nuevasTallas, faltanEnErp, proveedorDistinto,
    existencias: { antes: ((existenciasAntes && existenciasAntes.filas) || []).reduce((s, x) => s + x.existencia, 0), despues: bodega.total, suben, bajan, fechaAntes: existenciasAntes && existenciasAntes.fecha },
  };
}

/* ---------- Pantalla: Catálogo ---------- */
function Catalogo({ raiz, usuario, avisar, catalogo, existencias, onCambio }) {
  const [pestana, setPestana] = useState('prendas');
  const [abierta, setAbierta] = useState(null);   // código de la prenda con la ficha abierta
  const [guardando, setGuardando] = useState(false);

  /** Guarda el catálogo completo (con control de choques) y avisa. Devuelve true si salió bien. */
  async function guardar(nuevo, accion) {
    setGuardando(true);
    try {
      const copia = { ...nuevo, bitacora: [...(nuevo.bitacora || []), { fecha: new Date().toISOString(), usuario, accion }].slice(-300) };
      await guardarConRev(raiz, C.fuentes, ARCHIVO_CATALOGO, copia, usuario);
      await onCambio();
      return true;
    } catch (e) {
      console.error(e);
      avisar(e instanceof ErrorChoque ? e.message : `No se pudo guardar el catálogo: ${e.message}`, 'error');
      if (e instanceof ErrorChoque) await onCambio();
      return false;
    } finally { setGuardando(false); }
  }

  /* "Para el formulario": arma catalogo_formulario.js con lo que necesita el
     link de solicitudes (prendas, tallas, reglas, cargos, sedes, secciones,
     colores y fotos pequeñas). No lleva existencias ni bitácora. */
  const [exportando, setExportando] = useState(false);
  async function exportarParaFormulario() {
    setExportando(true);
    try {
      const texto = await catalogoParaFormulario(raiz, catalogo);
      descargarTexto('catalogo_formulario.js', texto, 'text/javascript;charset=utf-8');
      avisar('Listo: sube catalogo_formulario.js a la carpeta del formulario en GitHub (reemplaza el anterior).');
    } catch (e) {
      console.error(e);
      avisar(`No se pudo armar el catálogo del formulario: ${e.message}`, 'error');
    } finally { setExportando(false); }
  }

  if (!catalogo) return <CargaInicialCatalogo raiz={raiz} usuario={usuario} avisar={avisar} onCambio={onCambio} />;

  const prendaAbierta = abierta && catalogo.prendas.find((p) => p.cod === abierta);
  return (
    <RaizContexto.Provider value={raiz}>
      <header className="encabezado">
        <div>
          <h1>Catálogo</h1>
          <p>La base de todo: lo que ve el colaborador (nombre simple) y lo que usamos nosotros (código del ERP, proveedor y tallas). Actualizado {fechaCorta(catalogo.modificado || catalogo.actualizado)}{catalogo.modificadoPor ? ` por ${catalogo.modificadoPor}` : ''}.</p>
        </div>
        <button className="boton boton-secundario" disabled={exportando} onClick={exportarParaFormulario}
                title="Descarga catalogo_formulario.js para subirlo al lado del formulario en GitHub Pages">
          {exportando ? 'Preparando…' : 'Para el formulario'}
        </button>
      </header>
      <div className="pestanas" role="tablist">
        {[['prendas', 'Prendas', catalogo.prendas.length], ['reglas', 'Reglas por cargo', Object.keys(catalogo.cargos || {}).length], ['erp', 'Actualizar desde el ERP', null]].map(([id, t, n]) => (
          <button key={id} role="tab" aria-selected={pestana === id} className={pestana === id ? 'activa' : ''} onClick={() => setPestana(id)}>
            {t} {n != null && <span className="cuenta">{n}</span>}
          </button>
        ))}
      </div>
      {pestana === 'prendas' && <ListaPrendas catalogo={catalogo} existencias={existencias} onAbrir={setAbierta} />}
      {pestana === 'reglas' && <ReglasPorCargo catalogo={catalogo} guardar={guardar} guardando={guardando} avisar={avisar} />}
      {pestana === 'erp' && <ActualizarDesdeErp raiz={raiz} usuario={usuario} catalogo={catalogo} existencias={existencias} guardar={guardar} avisar={avisar} onCambio={onCambio} />}
      {prendaAbierta && <FichaPrenda key={prendaAbierta.cod} prenda={prendaAbierta} catalogo={catalogo} existencias={existencias} guardar={guardar} guardando={guardando} avisar={avisar} onCerrar={() => setAbierta(null)} />}
    </RaizContexto.Provider>
  );
}

/* Primera vez: no hay catalogo.json en la carpeta → se carga desde EXCEL_DE_DOTACION */
function CargaInicialCatalogo({ raiz, usuario, avisar, onCambio }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  async function cargar(archivo) {
    if (!archivo) return;
    setOcupado(true); setError('');
    try {
      const { catalogo, existencias } = await catalogoDesdeExcelDotacion(archivo, usuario);
      const fuentes = await subcarpeta(raiz, C.fuentes);
      if (await leerJson(fuentes, ARCHIVO_CATALOGO)) throw new Error('Ya hay un catálogo en la carpeta. Actualiza la página.');
      await escribirJson(fuentes, ARCHIVO_CATALOGO, { ...catalogo, rev: 1, actualizado: new Date().toISOString(), actualizadoPor: usuario });
      if (existencias) await escribirJson(fuentes, ARCHIVO_EXISTENCIAS, { version: 1, fecha: hoyISO(), origen: archivo.name, bodega: existencias.id, filas: existencias.filas.map(({ cod, color, talla, existencia }) => ({ cod, color, talla, existencia })) });
      avisar(`Catálogo cargado: ${plural(catalogo.prendas.length, 'prenda', 'prendas')}, ${plural(catalogo.reglas.length, 'regla', 'reglas')}. Revisa los nombres simples.`);
      await onCambio();
    } catch (e) { console.error(e); setError(e.message); } finally { setOcupado(false); }
  }
  return (
    <>
      <header className="encabezado"><div><h1>Catálogo</h1><p>Todavía no hay catálogo en esta carpeta.</p></div></header>
      <div className="tarjeta" style={{ padding: '18px 20px' }}>
        <h3 style={{ marginTop: 0 }}>Cargarlo desde EXCEL_DE_DOTACION</h3>
        <p className="fila-sub">Se leen las hojas CAT_Item, CAT_ItemTalla, REL_CargoItem, CAT_Cargo, CAT_Sede, CAT_CentroCosto, CAT_Color y EXISTENCIAS. El Excel <strong>no se modifica</strong>. Cada prenda queda con un nombre simple propuesto, que después puedes corregir.</p>
        <label className="boton boton-principal" style={{ display: 'inline-flex', cursor: ocupado ? 'wait' : 'pointer' }}>
          <Icono nombre="archivo" tamano={18} /> {ocupado ? 'Leyendo el Excel…' : 'Elegir EXCEL_DE_DOTACION (.xlsm)'}
          <input type="file" accept=".xlsx,.xlsm" hidden disabled={ocupado} onChange={(e) => cargar(e.target.files[0])} />
        </label>
        {error && <div className="alerta error" style={{ marginTop: 12 }}>{error}</div>}
      </div>
    </>
  );
}

/* Lista de prendas con filtros */
function ListaPrendas({ catalogo, existencias, onAbrir }) {
  const [filtro, setFiltro] = useState('activas');
  const [proveedor, setProveedor] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const idx = useMemo(() => indexarCatalogo(catalogo), [catalogo]);
  const stock = useMemo(() => {
    const m = new Map(); ((existencias && existencias.filas) || []).forEach((x) => m.set(x.cod, (m.get(x.cod) || 0) + x.existencia)); return m;
  }, [existencias]);
  const reglas = (cod) => (idx.reglasPorCod.get(cod) || []).length;
  const filtros = [
    ['activas', 'Activas', (p) => p.activa],
    ['descontinuadas', 'Descontinuadas', (p) => !p.activa],
    ['sinproveedor', 'Activas sin proveedor', (p) => p.activa && !p.proveedor],
    ['sinregla', 'Activas sin regla', (p) => p.activa && !reglas(p.cod) && !/MATERN/i.test(p.nombreErp)],
    ['todas', 'Todas', () => true],
  ];
  const regla = filtros.find((f) => f[0] === filtro)[2];
  const q = paraBuscar(busqueda.trim());
  const visibles = catalogo.prendas.filter(regla).filter((p) => !proveedor || p.proveedor === proveedor)
    .filter((p) => !q || paraBuscar(`${p.cod} ${p.nombre} ${p.nombreErp}`).includes(q))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.nombreErp.localeCompare(b.nombreErp));
  return (
    <>
      <div className="filtros">
        <div className="chips">
          {filtros.map(([id, t, r]) => <button key={id} className={`chip ${filtro === id ? 'activa' : ''}`} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{t} · {catalogo.prendas.filter(r).length}</button>)}
        </div>
        <select className="buscador" style={{ maxWidth: 200 }} value={proveedor} onChange={(e) => setProveedor(e.target.value)} aria-label="Proveedor">
          <option value="">Todos los proveedores</option>
          {catalogo.proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input className="buscador" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por código o nombre" aria-label="Buscar prenda" />
      </div>
      <div className="tarjeta">
        {!visibles.length ? <div className="vacio"><h3>Ninguna prenda con ese filtro</h3></div> : (
          <>
            <div className="cand sol-fila cabecera-lista prenda-fila" aria-hidden="true"><span>Lo que ve el colaborador · ERP</span><span>Tallas</span><span>Proveedor</span><span>Stock</span><span /></div>
            {visibles.map((p) => {
              const tallas = [...new Set((idx.tallasPorCod.get(p.cod) || []).map((t) => t.talla))].sort(compararTallas);
              return (
                <div key={p.cod} className="cand fila-tocable sol-fila prenda-fila" role="button" tabIndex={0} onClick={() => onAbrir(p.cod)}
                     onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), onAbrir(p.cod))}>
                  <div className="fila-texto con-foto">
                    <FotoPrenda prenda={p} tamano={42} />
                    <span className="fila-texto">
                      <span className="fila-titulo">{p.nombre}{!p.activa && <span className="chip-proc p-novedad" style={{ marginLeft: 8 }}>Descontinuada</span>}</span>
                      <span className="fila-sub numeros">{p.cod} — {p.nombreErp}</span>
                    </span>
                  </div>
                  <div className="fila-texto"><span className="fila-sub">{p.tipoTalla === 'UNICA' ? 'Única' : tallas.join(' · ') || '—'}</span>
                    {/* Las maternas no van por regla de cargo: salen cuando la persona marca embarazo */}
                    {!reglas(p.cod) && p.activa && (/MATERN/i.test(p.nombreErp)
                      ? <span className="fila-pista">Solo dotación materna</span>
                      : <span className="fila-pista pista-mala">Ningún cargo la recibe</span>)}</div>
                  <div className="fila-texto">{p.proveedor ? <span className="etiqueta-estado c-citada">{p.proveedor}</span> : <span className={`fila-pista ${p.activa ? 'pista-mala' : ''}`}>Sin proveedor</span>}</div>
                  <div className="cand-dias"><strong>{(stock.get(p.cod) || 0).toLocaleString('es-CO')}</strong><span>en bodega</span></div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}

/* ---------- Fotos de las prendas ----------
   Una foto por prenda en Fuentes/Fotos/<código>.jpg. La prenda guarda "foto" con el nombre
   del archivo y la fecha (para que se vea la nueva al cambiarla). La ve la gestora en el
   catálogo y el colaborador en el formulario cuando pide. */
const CARPETA_FOTOS = 'Fotos';

/** Achica la foto (máx. 800 px) y la deja en JPG, para que la carpeta no pese. */
async function achicarFoto(archivo) {
  const img = await createImageBitmap(archivo);
  const escala = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
  const g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}

/**
 * Arma el texto de catalogo_formulario.js (el catálogo que usa el formulario
 * de solicitudes). Las fotos van dentro, achicadas a 480 px, como data URL,
 * para que el colaborador las vea sin acceso a la carpeta de OneDrive.
 */
async function catalogoParaFormulario(raiz, catalogo) {
  const fotos = {};
  let carpeta = null;
  try { carpeta = await subcarpeta(await subcarpeta(raiz, C.fuentes), CARPETA_FOTOS); } catch (e) { /* sin fotos */ }
  for (const p of catalogo.prendas) {
    if (!p.activa || !p.foto || !carpeta) continue;
    try {
      const archivo = await (await carpeta.getFileHandle(p.foto.archivo)).getFile();
      const img = await createImageBitmap(archivo);
      const escala = Math.min(1, 480 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      const g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      fotos[p.cod] = c.toDataURL('image/jpeg', 0.78);
    } catch (e) { /* esa foto no está: la prenda sale sin foto */ }
  }
  const datos = { version: 1, generado: new Date().toISOString(), prendas: catalogo.prendas, tallas: catalogo.tallas, reglas: catalogo.reglas,
    cargos: catalogo.cargos, sedes: catalogo.sedes, ccostos: catalogo.ccostos, colores: catalogo.colores, fotos };
  return `// Catálogo para el formulario de solicitud. Exportado desde el panel (Catálogo → "Para el formulario") el ${new Date().toLocaleString('es-CO')}.\n`
    + `window.CATALOGO_FORMULARIO = ${JSON.stringify(datos)};\n`;
}

/** Contexto para que cualquier pantalla del catálogo pueda leer las fotos sin pasar "raiz" por todos lados. */
const RaizContexto = React.createContext(null);

/** Muestra la foto de una prenda (o un ícono si no tiene). */
function FotoPrenda({ prenda, tamano = 44 }) {
  const raiz = React.useContext(RaizContexto);
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let u = null; setUrl(null);
    if (!raiz || !prenda.foto) return undefined;
    (async () => {
      try {
        const f = await (await (await subcarpeta(await subcarpeta(raiz, C.fuentes), CARPETA_FOTOS)).getFileHandle(prenda.foto.archivo)).getFile();
        u = URL.createObjectURL(f); setUrl(u);
      } catch (e) { /* la foto no está: se muestra el ícono */ }
    })();
    return () => u && URL.revokeObjectURL(u);
  }, [raiz, prenda.foto && prenda.foto.fecha]);
  return (
    <span className="foto-prenda" style={{ width: tamano, height: tamano }}>
      {url ? <img src={url} alt={`Foto de ${prenda.nombre}`} /> : <Icono nombre="prenda" tamano={Math.round(tamano * 0.5)} />}
    </span>
  );
}

/* Ficha de una prenda: nombre simple, tipo de talla, proveedor, tallas válidas y quién la recibe */
function FichaPrenda({ prenda, catalogo, existencias, guardar, guardando, avisar, onCerrar }) {
  const raiz = React.useContext(RaizContexto);
  /** Guarda la foto (achicada) en Fuentes/Fotos/<código>.jpg y la anota en la prenda. */
  async function subirFoto(archivo) {
    if (!archivo) return;
    try {
      const fotos = await subcarpeta(await subcarpeta(raiz, C.fuentes), CARPETA_FOTOS);
      const nombre = `${prenda.cod}.jpg`;
      await escribir(fotos, nombre, await achicarFoto(archivo));
      const foto = { archivo: nombre, fecha: new Date().toISOString() };
      if (await guardar({ ...catalogo, prendas: catalogo.prendas.map((p) => (p.cod === prenda.cod ? { ...p, foto } : p)) }, `Prenda ${prenda.cod}: cambió la foto`)) avisar('Foto guardada.');
    } catch (e) { avisar(`No se pudo guardar la foto: ${e.message}`, 'error'); }
  }
  async function quitarFoto() {
    const { foto, ...sinFoto } = prenda;
    if (await guardar({ ...catalogo, prendas: catalogo.prendas.map((p) => (p.cod === prenda.cod ? sinFoto : p)) }, `Prenda ${prenda.cod}: quitó la foto`)) avisar('Foto quitada.');
  }
  const [datos, setDatos] = useState({ nombre: prenda.nombre, tipoTalla: prenda.tipoTalla, proveedor: prenda.proveedor, activa: prenda.activa, grupoCantidad: prenda.grupoCantidad || '' });
  const [nuevaTalla, setNuevaTalla] = useState({ color: '', talla: '' });
  useCerrarConEscape(onCerrar, !guardando);
  const idx = indexarCatalogo(catalogo);
  const tallas = idx.tallasPorCod.get(prenda.cod) || [];
  const porColor = {};
  tallas.forEach((t) => { (porColor[t.color] = porColor[t.color] || []).push(t.talla); });
  const stock = new Map(((existencias && existencias.filas) || []).filter((x) => x.cod === prenda.cod).map((x) => [`${x.color}|${x.talla}`, x.existencia]));
  const reglas = idx.reglasPorCod.get(prenda.cod) || [];
  // ¿Cambió algo respecto a lo guardado? (activa es sí/no; lo demás es texto)
  const CAMPOS = ['nombre', 'tipoTalla', 'proveedor', 'activa', 'grupoCantidad'];
  const igual = (k) => (k === 'activa' ? !!datos.activa === !!prenda.activa : (datos[k] || '').trim() === (prenda[k] || '').trim());
  const cambio = CAMPOS.some((k) => !igual(k));

  async function guardarDatos() {
    const cambios = CAMPOS.filter((k) => !igual(k)).map((k) => `${k}: ${datos[k] === true ? 'activa' : datos[k] === false ? 'descontinuada' : datos[k] || '(vacío)'}`);
    const nuevo = { ...catalogo, prendas: catalogo.prendas.map((p) => (p.cod === prenda.cod ? { ...p, ...datos, nombre: datos.nombre.trim() } : p)) };
    if (datos.proveedor && !catalogo.proveedores.includes(datos.proveedor)) nuevo.proveedores = [...catalogo.proveedores, datos.proveedor].sort();
    if (await guardar(nuevo, `Prenda ${prenda.cod}: ${cambios.join(', ')}`)) avisar('Prenda guardada.');
  }
  async function agregarTalla() {
    const t = { cod: prenda.cod, color: nuevaTalla.color.trim().toUpperCase(), talla: nuevaTalla.talla.trim().toUpperCase() };
    if (!t.talla) return;
    if (tallas.some((x) => x.color === t.color && x.talla === t.talla)) { avisar('Esa talla ya está.', 'error'); return; }
    if (await guardar({ ...catalogo, tallas: [...catalogo.tallas, t] }, `Prenda ${prenda.cod}: agregó talla ${t.talla} color ${t.color || '—'}`)) { setNuevaTalla({ ...nuevaTalla, talla: '' }); avisar(`Talla ${t.talla} agregada.`); }
  }
  async function quitarTalla(color, talla) {
    if (await guardar({ ...catalogo, tallas: catalogo.tallas.filter((x) => !(x.cod === prenda.cod && x.color === color && x.talla === talla)) }, `Prenda ${prenda.cod}: quitó talla ${talla} color ${color || '—'}`)) avisar(`Talla ${talla} quitada.`);
  }

  return (
    <>
      <div className="velo" onClick={() => !guardando && onCerrar()} />
      <aside className="detalle ficha" role="dialog" aria-modal="true" aria-label={`Prenda ${prenda.cod}`}>
        <div className="agarre" aria-hidden="true" />
        <div className="detalle-cabeza">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <div className="fila-texto">
              <h2>{prenda.nombre}</h2>
              <span className="fila-sub numeros">{prenda.cod} — {prenda.nombreErp}</span>
              {prenda.linea && <span className="fila-sub">{prenda.linea}</span>}
            </div>
            <button className="boton boton-texto" style={{ fontWeight: 600, fontSize: 17 }} onClick={onCerrar}>Listo</button>
          </div>
        </div>
        <div className="detalle-cuerpo">
          <section>
            <h3>Foto (la ve el colaborador al pedir)</h3>
            <div className="tarjeta foto-ficha">
              <FotoPrenda prenda={prenda} tamano={150} />
              <div style={{ display: 'grid', gap: 8 }}>
                <label className="boton boton-secundario" style={{ cursor: 'pointer' }}>
                  {prenda.foto ? 'Cambiar foto' : 'Subir foto'}
                  <input type="file" accept="image/*" style={{ display: 'none' }} disabled={guardando} onChange={(e) => { subirFoto(e.target.files[0]); e.target.value = ''; }} />
                </label>
                {prenda.foto && <button className="boton boton-texto rojo" disabled={guardando} onClick={quitarFoto}>Quitar foto</button>}
                <span className="fila-sub" style={{ fontSize: 13 }}>Una foto clara de la prenda sola, de frente. Se achica sola.</span>
              </div>
            </div>
          </section>
          <section>
            <h3>Datos de la prenda</h3>
            <div className="tarjeta">
              <div className="fila-campo"><label htmlFor="p-nombre">Nombre para el colaborador</label>
                <input id="p-nombre" value={datos.nombre} maxLength={40} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} /></div>
              <div className="fila-campo"><label htmlFor="p-tipo">Tipo de talla</label>
                <select id="p-tipo" value={datos.tipoTalla} onChange={(e) => setDatos({ ...datos, tipoTalla: e.target.value })}>
                  {Object.entries(catalogo.tiposTalla).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></div>
              <div className="fila-campo"><label htmlFor="p-prov">Proveedor</label>
                <input id="p-prov" list="lista-proveedores" value={datos.proveedor} onChange={(e) => setDatos({ ...datos, proveedor: e.target.value.toUpperCase() })} placeholder="Sin proveedor" />
                <datalist id="lista-proveedores">{catalogo.proveedores.map((p) => <option key={p} value={p} />)}</datalist></div>
              <div className="fila-campo"><label htmlFor="p-grupo">Grupo de cantidad</label>
                <input id="p-grupo" value={datos.grupoCantidad} onChange={(e) => setDatos({ ...datos, grupoCantidad: e.target.value.toUpperCase() })} placeholder="Vacío = por tipo de talla" /></div>
              <div className="fila-campo"><label>Estado</label>
                <div className="segmento" role="group">
                  <button aria-pressed={datos.activa} onClick={() => setDatos({ ...datos, activa: true })}>Activa</button>
                  <button aria-pressed={!datos.activa} onClick={() => setDatos({ ...datos, activa: false })}>Descontinuada</button>
                </div></div>
            </div>
            <p className="nota-seccion">El nombre es lo que ve el colaborador en el formulario. Una prenda descontinuada no se pide al proveedor ni aparece en el formulario.</p>
            <div className="acciones" style={{ justifyContent: 'flex-end' }}>
              <button className="boton boton-principal" disabled={!cambio || !datos.nombre.trim() || guardando} onClick={guardarDatos}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
            </div>
          </section>

          <section>
            <h3>Tallas válidas {prenda.tipoTalla === 'UNICA' && '(talla única)'}</h3>
            <div className="tarjeta" style={{ padding: '10px 14px' }}>
              {!tallas.length && <p className="fila-sub" style={{ margin: 0 }}>No tiene tallas. Si alguien la pide, la revisión dirá que la talla no existe.</p>}
              {Object.entries(porColor).map(([color, ts]) => (
                <div key={color} style={{ marginBottom: 8 }}>
                  <div className="fila-sub" style={{ marginBottom: 4 }}>{(catalogo.colores || {})[color] || color || 'Sin color'}</div>
                  <div className="chips">
                    {ts.sort(compararTallas).map((t) => (
                      <span key={t} className="chip" title={`En bodega: ${stock.get(`${color}|${t}`) || 0}`}>
                        {t} <small style={{ opacity: 0.6 }}>· {stock.get(`${color}|${t}`) || 0}</small>
                        <button className="quitar-talla" aria-label={`Quitar talla ${t}`} disabled={guardando} onClick={() => quitarTalla(color, t)}>×</button>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <div className="acciones" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
                <select value={nuevaTalla.color} onChange={(e) => setNuevaTalla({ ...nuevaTalla, color: e.target.value })} aria-label="Color">
                  {[...new Set([...Object.keys(porColor), ...Object.keys(catalogo.colores || {})])].map((c) => <option key={c} value={c}>{(catalogo.colores || {})[c] || c || 'Sin color'}</option>)}
                </select>
                <input value={nuevaTalla.talla} maxLength={6} style={{ width: 90 }} onChange={(e) => setNuevaTalla({ ...nuevaTalla, talla: e.target.value })} placeholder="Talla" aria-label="Talla nueva" onKeyDown={(e) => e.key === 'Enter' && agregarTalla()} />
                <button className="boton boton-secundario" disabled={!nuevaTalla.talla.trim() || guardando} onClick={agregarTalla}>Agregar talla</button>
              </div>
            </div>
            <p className="nota-seccion">El número pequeño es lo que hay en bodega según el último reporte del ERP.</p>
          </section>

          <section>
            <h3>Quién la recibe ({plural(reglas.length, 'regla', 'reglas')})</h3>
            <div className="tarjeta">
              {!reglas.length ? <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Ningún cargo la recibe. Agrégale una regla en la pestaña “Reglas por cargo”.</p>
                : reglas.map((r) => (
                  <div key={r.id} className="item-ficha sin-punto"><div className="fila-texto">
                    <span className="item-titulo">{(catalogo.cargos || {})[r.idCargo] || `Cargo ${r.idCargo}`}</span>
                    <span className="fila-sub">{nombreAmbito(catalogo, r)} · {GENEROS[r.genero || '']}{r.color ? ` · ${(catalogo.colores || {})[r.color] || r.color}` : ''}</span>
                  </div></div>
                ))}
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}

/** "Sede: SC PASOANCHO" / "Centro de costo: CAJAS" / "Todo el cargo". */
function nombreAmbito(cat, r) {
  if (r.ambito === 'SEDE') return `Sede: ${(cat.sedes || {})[r.idAmbito] || r.idAmbito}`;
  if (r.ambito === 'CENTRO COSTO') return `Centro de costo: ${(cat.ccostos || {})[r.idAmbito] || r.idAmbito}`;
  return 'Todo el cargo';
}

/* Reglas cargo → prenda, y cómo lo ve el colaborador */
function ReglasPorCargo({ catalogo, guardar, guardando, avisar }) {
  const idx = useMemo(() => indexarCatalogo(catalogo), [catalogo]);
  const [busqueda, setBusqueda] = useState('');
  const [cargo, setCargo] = useState(null);
  const [nueva, setNueva] = useState({ ambito: 'GLOBAL', idAmbito: '', genero: '', cod: '', color: '' });
  const [vista, setVista] = useState({ genero: 'F', idSede: '', idCcosto: '' });
  const cargos = Object.entries(catalogo.cargos || {}).map(([id, nombre]) => ({ id, nombre, n: (idx.reglasPorCargo.get(idNorm(id)) || []).length }));
  const q = paraBuscar(busqueda.trim());
  const lista = cargos.filter((c) => !q || paraBuscar(`${c.id} ${c.nombre}`).includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const reglas = cargo ? (idx.reglasPorCargo.get(idNorm(cargo)) || []) : [];
  const activas = catalogo.prendas.filter((p) => p.activa).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.nombreErp.localeCompare(b.nombreErp));
  const coloresDe = (cod) => [...new Set((idx.tallasPorCod.get(cod) || []).map((t) => t.color))];
  // Para la vista previa: sedes y centros de costo que aparecen en las reglas de este cargo
  const sedesCargo = [...new Set(reglas.filter((r) => r.ambito === 'SEDE').map((r) => r.idAmbito))];
  const ccCargo = [...new Set(reglas.filter((r) => r.ambito === 'CENTRO COSTO').map((r) => r.idAmbito))];
  const previa = cargo ? prendasDelColaborador(catalogo, { idCargo: cargo, ...vista }) : [];
  // Al elegir un cargo sin reglas globales, la vista previa arranca en su primer centro de costo o sede
  useEffect(() => {
    if (!cargo) return;
    const rs = idx.reglasPorCargo.get(idNorm(cargo)) || [];
    const tieneGlobal = rs.some((r) => r.ambito === 'GLOBAL');
    const cc = rs.find((r) => r.ambito === 'CENTRO COSTO'); const se = rs.find((r) => r.ambito === 'SEDE');
    setVista((v) => ({ ...v, idCcosto: !tieneGlobal && cc ? cc.idAmbito : '', idSede: !tieneGlobal && !cc && se ? se.idAmbito : '' }));
  }, [cargo]);

  async function agregar() {
    const n = (catalogo.reglas || []).reduce((m, r) => Math.max(m, Number(String(r.id).replace(/\D/g, '')) || 0), 0) + 1;
    const regla = { id: `RCI${String(n).padStart(4, '0')}`, idCargo: cargo, ...nueva, idAmbito: nueva.ambito === 'GLOBAL' ? '' : nueva.idAmbito };
    if (await guardar({ ...catalogo, reglas: [...catalogo.reglas, regla] }, `Regla nueva: ${catalogo.cargos[cargo]} recibe ${idx.porCod.get(nueva.cod).nombreErp} (${nombreAmbito(catalogo, regla)}, ${GENEROS[regla.genero]})`)) {
      setNueva({ ...nueva, cod: '', color: '' }); avisar('Regla agregada.');
    }
  }
  async function quitar(r) {
    if (await guardar({ ...catalogo, reglas: catalogo.reglas.filter((x) => x.id !== r.id) }, `Quitó la regla ${r.id}: ${catalogo.cargos[r.idCargo]} ya no recibe ${(idx.porCod.get(r.cod) || {}).nombreErp || r.cod} (${nombreAmbito(catalogo, r)})`)) avisar('Regla quitada.');
  }

  return (
    <div className="dos-columnas">
      <div>
        <input className="buscador" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar cargo" aria-label="Buscar cargo" style={{ width: '100%', marginBottom: 10 }} />
        <div className="tarjeta lista-cargos">
          {lista.map((c) => (
            <button key={c.id} className={`fila fila-tocable ${cargo === c.id ? 'elegida' : ''}`} onClick={() => setCargo(c.id)}>
              <div className="fila-texto"><span className="fila-titulo" style={{ fontSize: 15 }}>{nombreBonito(c.nombre)}</span><span className="fila-sub">{c.id} — {c.n ? plural(c.n, 'regla', 'reglas') : 'sin dotación'}</span></div>
            </button>
          ))}
        </div>
      </div>
      <div>
        {!cargo ? <div className="tarjeta"><div className="vacio"><h3>Elige un cargo</h3><p>Verás qué prendas recibe, dónde y para quién, y cómo lo ve el colaborador en el formulario.</p></div></div> : (
          <>
            <h3 className="grupo-titulo">{catalogo.cargos[cargo]} · {plural(reglas.length, 'regla', 'reglas')}</h3>
            <div className="tarjeta" style={{ marginBottom: 16 }}>
              {!reglas.length ? <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Este cargo no recibe dotación.</p> : (
                <table className="tabla">
                  <thead><tr><th style={{ width: '24%' }}>Dónde</th><th>Para</th><th>Prenda</th><th>Color</th><th /></tr></thead>
                  <tbody>
                    {[...reglas].sort((a, b) => a.ambito.localeCompare(b.ambito) || a.idAmbito.localeCompare(b.idAmbito)).map((r) => {
                      const p = idx.porCod.get(r.cod);
                      return (
                        <tr key={r.id}>
                          <td>{nombreAmbito(catalogo, r)}</td><td>{GENEROS[r.genero || '']}</td>
                          <td><strong>{p ? p.nombre : r.cod}</strong><br /><span className="fila-sub">{p ? `${p.cod} · ${prendaCorta(p.nombreErp)}` : 'No está en el catálogo'}{p && !p.activa ? ' · DESCONTINUADA' : ''}</span></td>
                          <td>{(catalogo.colores || {})[r.color] || r.color || '—'}</td>
                          <td className="der"><button className="boton boton-texto" disabled={guardando} onClick={() => quitar(r)}>Quitar</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <div className="acciones regla-nueva">
                <select value={nueva.ambito} onChange={(e) => setNueva({ ...nueva, ambito: e.target.value, idAmbito: '' })} aria-label="Dónde aplica">
                  {Object.entries(AMBITOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {nueva.ambito !== 'GLOBAL' && (
                  <select value={nueva.idAmbito} onChange={(e) => setNueva({ ...nueva, idAmbito: e.target.value })} aria-label="Sede o centro de costo">
                    <option value="">Elige…</option>
                    {Object.entries(nueva.ambito === 'SEDE' ? catalogo.sedes : catalogo.ccostos).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                )}
                <select value={nueva.genero} onChange={(e) => setNueva({ ...nueva, genero: e.target.value })} aria-label="Género">
                  {Object.entries(GENEROS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <select value={nueva.cod} onChange={(e) => setNueva({ ...nueva, cod: e.target.value, color: coloresDe(e.target.value)[0] || '' })} aria-label="Prenda" style={{ minWidth: 220 }}>
                  <option value="">Prenda…</option>
                  {activas.map((p) => <option key={p.cod} value={p.cod}>{p.nombre} — {prendaCorta(p.nombreErp)}</option>)}
                </select>
                {nueva.cod && coloresDe(nueva.cod).length > 1 && (
                  <select value={nueva.color} onChange={(e) => setNueva({ ...nueva, color: e.target.value })} aria-label="Color">
                    {coloresDe(nueva.cod).map((c) => <option key={c} value={c}>{(catalogo.colores || {})[c] || c}</option>)}
                  </select>
                )}
                <button className="boton boton-principal" disabled={!nueva.cod || (nueva.ambito !== 'GLOBAL' && !nueva.idAmbito) || guardando} onClick={agregar}>Agregar regla</button>
              </div>
            </div>

            <h3 className="grupo-titulo">Así lo ve el colaborador en el formulario</h3>
            <div className="tarjeta" style={{ padding: '12px 16px' }}>
              <div className="acciones" style={{ justifyContent: 'flex-start', marginBottom: 10 }}>
                <div className="segmento" role="group" aria-label="Género">
                  {[['F', 'Mujer'], ['M', 'Hombre']].map(([k, v]) => <button key={k} aria-pressed={vista.genero === k} onClick={() => setVista({ ...vista, genero: k })}>{v}</button>)}
                </div>
                {sedesCargo.length > 0 && (
                  <select value={vista.idSede} onChange={(e) => setVista({ ...vista, idSede: e.target.value })} aria-label="Sede">
                    <option value="">Otra sede</option>{sedesCargo.map((s) => <option key={s} value={s}>{catalogo.sedes[s] || s}</option>)}
                  </select>
                )}
                {ccCargo.length > 0 && (
                  <select value={vista.idCcosto} onChange={(e) => setVista({ ...vista, idCcosto: e.target.value })} aria-label="Centro de costo">
                    <option value="">Otro centro de costo</option>{ccCargo.map((s) => <option key={s} value={s}>{catalogo.ccostos[s] || s}</option>)}
                  </select>
                )}
              </div>
              {!previa.length ? <p className="fila-sub" style={{ margin: 0 }}>Con esos datos no le aparece ninguna prenda.</p> : (
                <div className="vista-colaborador">
                  {previa.map(({ prenda, tallas, regla }) => (
                    <div key={regla.id} className="vc-prenda">
                      <FotoPrenda prenda={prenda} tamano={96} />
                      <strong>{prenda.nombre}</strong>
                      <div className="chips">{prenda.tipoTalla === 'UNICA' ? <span className="chip">Talla única</span> : tallas.map((t) => <span key={t} className="chip">{t}</span>)}</div>
                      <small className="fila-pista">Por dentro: {prenda.cod} · {prenda.proveedor || 'sin proveedor'}</small>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* Actualizar el catálogo y las existencias con el reporte de inventario del ERP */
function ActualizarDesdeErp({ raiz, usuario, catalogo, existencias, guardar, avisar, onCambio }) {
  const [archivo, setArchivo] = useState(null);
  const [inventario, setInventario] = useState(null);
  const [bodega, setBodega] = useState('');
  const [elegidos, setElegidos] = useState({});
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function leer(f) {
    if (!f) return;
    setOcupado(true); setError(''); setInventario(null);
    try {
      const inv = inventarioDesdeHojas(await leerExcel(f));
      const mayor = [...inv.bodegas].sort((a, b) => b.total - a.total)[0];
      setArchivo(f); setInventario(inv); setBodega(mayor.id); setElegidos({});
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }
  const b = inventario && inventario.bodegas.find((x) => x.id === bodega);
  const dif = b ? compararConErp(catalogo, b, existencias) : null;
  // Por defecto: se agregan prendas y tallas nuevas y se toma el proveedor del ERP; NO se descontinúa nada solo
  const marcado = (k, porDefecto) => (k in elegidos ? elegidos[k] : porDefecto);
  const alternar = (k, porDefecto) => setElegidos({ ...elegidos, [k]: !marcado(k, porDefecto) });
  const idx = indexarCatalogo(catalogo);

  async function aplicar() {
    setOcupado(true);
    try {
      const nuevo = JSON.parse(JSON.stringify(catalogo));
      const resumen = [];
      const agregar = dif.nuevasPrendas.filter((p) => marcado(`p:${p.cod}`, true));
      agregar.forEach((p) => nuevo.prendas.push({ cod: p.cod, nombreErp: p.nombreErp, nombre: nombreSimplePropuesto(p.nombreErp), tipoTalla: 'UNICA', proveedor: p.proveedor, activa: true, linea: p.linea, grupoCantidad: '' }));
      // las tallas de las prendas nuevas también entran
      const codsNuevos = new Set(agregar.map((p) => p.cod));
      b.filas.filter((x) => codsNuevos.has(x.cod)).forEach((x) => { if (!nuevo.tallas.some((t) => t.cod === x.cod && t.color === x.color && t.talla === x.talla)) nuevo.tallas.push({ cod: x.cod, color: x.color, talla: x.talla }); });
      if (agregar.length) resumen.push(`${plural(agregar.length, 'prenda nueva', 'prendas nuevas')}`);
      const tallas = dif.nuevasTallas.filter((t) => marcado(`t:${t.cod}|${t.color}|${t.talla}`, true));
      nuevo.tallas.push(...tallas);
      if (tallas.length) resumen.push(`${plural(tallas.length, 'talla nueva', 'tallas nuevas')}`);
      const prov = dif.proveedorDistinto.filter((x) => marcado(`v:${x.cod}`, true));
      prov.forEach((x) => { const p = nuevo.prendas.find((y) => y.cod === x.cod); p.proveedor = x.despues; });
      nuevo.proveedores = [...new Set([...nuevo.proveedores, ...nuevo.prendas.map((p) => p.proveedor).filter(Boolean)])].sort();
      if (prov.length) resumen.push(`${plural(prov.length, 'proveedor cambiado', 'proveedores cambiados')}`);
      const desc = dif.faltanEnErp.filter((c) => marcado(`d:${c}`, false));
      desc.forEach((c) => { nuevo.prendas.find((p) => p.cod === c).activa = false; });
      if (desc.length) resumen.push(`${plural(desc.length, 'descontinuada', 'descontinuadas')}`);
      // líneas del ERP para las prendas que no la tenían
      const lineas = new Map(b.filas.filter((x) => x.linea).map((x) => [x.cod, x.linea]));
      nuevo.prendas.forEach((p) => { if (!p.linea && lineas.has(p.cod)) p.linea = lineas.get(p.cod); });

      if (!(await guardar(nuevo, `Actualizó desde el ERP (${archivo.name}, bodega ${b.id}): ${resumen.join(', ') || 'solo existencias'}`))) return;
      const fuentes = await subcarpeta(raiz, C.fuentes);
      await escribirJson(fuentes, ARCHIVO_EXISTENCIAS, { version: 1, fecha: hoyISO(), origen: archivo.name, bodega: b.id, cargadoPor: usuario,
        filas: b.filas.map(({ cod, color, talla, existencia }) => ({ cod, color, talla, existencia })) });
      // copia del reporte original, para tener el histórico de inventarios
      await escribir(await subcarpeta(fuentes, CARPETA_ERP), await nombreLibre(await subcarpeta(fuentes, CARPETA_ERP), `inventario_${hoyISO()}_${archivo.name}`), archivo);
      await onCambio();
      avisar(`Listo: ${resumen.join(', ') || 'catálogo sin cambios'}; existencias actualizadas (${b.total.toLocaleString('es-CO')} unidades).`);
      setInventario(null); setArchivo(null);
    } catch (e) { console.error(e); avisar(`No se pudo aplicar: ${e.message}`, 'error'); } finally { setOcupado(false); }
  }

  const Casilla = ({ k, porDefecto, children }) => (
    <label className="item-ficha sin-punto casilla"><input type="checkbox" checked={marcado(k, porDefecto)} onChange={() => alternar(k, porDefecto)} /><div className="fila-texto">{children}</div></label>
  );
  return (
    <>
      <div className="tarjeta" style={{ padding: '16px 18px', marginBottom: 16 }}>
        <p className="fila-sub" style={{ marginTop: 0 }}>Sube el reporte de inventario de dotación que sale del ERP (el mismo formato de dota_3_dic: Item, Desc. item, tallas, color, Existencia, LINEA N2 y, si lo tiene, Proveedor). El panel te muestra qué cambió y tú eliges qué aplicar. Nada se borra.</p>
        <label className="boton boton-principal" style={{ display: 'inline-flex', cursor: ocupado ? 'wait' : 'pointer' }}>
          <Icono nombre="archivo" tamano={18} /> {ocupado ? 'Leyendo…' : archivo ? `Cambiar archivo (${archivo.name})` : 'Elegir reporte del ERP (.xlsx)'}
          <input type="file" accept=".xlsx,.xlsm,.xls" hidden disabled={ocupado} onChange={(e) => leer(e.target.files[0])} />
        </label>
        {existencias && <p className="nota-seccion">Existencias actuales: {fechaLarga(existencias.fecha)} ({existencias.origen}, bodega {existencias.bodega}).</p>}
        {error && <div className="alerta error" style={{ marginTop: 12 }}>{error}</div>}
      </div>
      {inventario && dif && (
        <>
          {inventario.bodegas.length > 1 && (
            <div className="filtros"><div className="chips">
              {inventario.bodegas.map((x) => <button key={x.id} className={`chip ${bodega === x.id ? 'activa' : ''}`} aria-pressed={bodega === x.id} onClick={() => { setBodega(x.id); setElegidos({}); }}>Bodega {x.id} · {x.total.toLocaleString('es-CO')} un.</button>)}
            </div></div>
          )}
          <div className="cifras">
            <div className="cifra fuerte"><strong>{dif.existencias.despues.toLocaleString('es-CO')}</strong><span>unidades en bodega (antes {dif.existencias.antes.toLocaleString('es-CO')})</span></div>
            <div className="cifra"><strong>{dif.existencias.suben}</strong><span>tallas con más stock</span></div>
            <div className="cifra"><strong>{dif.existencias.bajan}</strong><span>tallas con menos stock</span></div>
          </div>
          {[
            ['Prendas nuevas (están en el ERP y no en el catálogo)', dif.nuevasPrendas, (p) => <Casilla key={p.cod} k={`p:${p.cod}`} porDefecto><span className="item-titulo">{p.cod} — {p.nombreErp}</span><span className="fila-sub">Se agrega como “{nombreSimplePropuesto(p.nombreErp)}” · {p.proveedor || 'sin proveedor'} · después ponle tipo de talla y regla</span></Casilla>],
            ['Tallas o colores nuevos', dif.nuevasTallas, (t) => <Casilla key={`${t.cod}|${t.color}|${t.talla}`} k={`t:${t.cod}|${t.color}|${t.talla}`} porDefecto><span className="item-titulo">{(idx.porCod.get(t.cod) || {}).nombre} · talla {t.talla} · {(catalogo.colores || {})[t.color] || t.color}</span><span className="fila-sub">{t.cod} — {(idx.porCod.get(t.cod) || {}).nombreErp}</span></Casilla>],
            ['Proveedor distinto en el ERP', dif.proveedorDistinto, (x) => <Casilla key={x.cod} k={`v:${x.cod}`} porDefecto><span className="item-titulo">{(idx.porCod.get(x.cod) || {}).nombre} — {x.antes} → {x.despues}</span><span className="fila-sub">{x.cod} — {(idx.porCod.get(x.cod) || {}).nombreErp}</span></Casilla>],
            ['Activas en el catálogo que el ERP ya no trae (márcalas si quieres descontinuarlas)', dif.faltanEnErp, (c) => <Casilla key={c} k={`d:${c}`} porDefecto={false}><span className="item-titulo">{(idx.porCod.get(c) || {}).nombre} — descontinuar</span><span className="fila-sub">{c} — {(idx.porCod.get(c) || {}).nombreErp}</span></Casilla>],
          ].map(([titulo, lista, fila]) => (
            <section key={titulo} style={{ marginBottom: 18 }}>
              <h3 className="grupo-titulo">{titulo} · {lista.length}</h3>
              <div className="tarjeta">{lista.length ? lista.map(fila) : <p className="fila-sub" style={{ margin: 0, padding: '12px 16px' }}>Nada.</p>}</div>
            </section>
          ))}
          <div className="acciones" style={{ justifyContent: 'flex-end' }}>
            <button className="boton boton-secundario" disabled={ocupado} onClick={() => { setInventario(null); setArchivo(null); }}>Cancelar</button>
            <button className="boton boton-principal" disabled={ocupado} onClick={aplicar}>{ocupado ? 'Aplicando…' : 'Aplicar cambios y actualizar existencias'}</button>
          </div>
        </>
      )}
    </>
  );
}
