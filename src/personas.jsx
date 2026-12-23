/* ============================================================================
   PERSONAS: CARGA DEL MAESTRO Y DE LAS TALLAS (va dentro de panel.jsx al construir)
   ----------------------------------------------------------------------------
   Cada colaborador vive en Dotacion/Personas/<cédula>.json. Aquí se llenan y se
   actualizan desde dos fuentes (pueden venir en el mismo Excel o separadas):

   1. EL MAESTRO de nómina (NomProConContratosGrid / hoja MAESTRO): columnas
      Empleado, Nombre del empleado, Id cargo, Descripcion del cargo, Id C.O.,
      Descripcion C.O., Id Ccosto, Descripcion ccosto, Genero del empleado,
      Fecha ingreso, Fecha retiro, Salario, Id UN, Descripcion un y el correo
      (columna "Columna1" o "Correo").
      - Una cédula puede tener varios contratos (retiro y reingreso): se usa el
        contrato ACTIVO (sin fecha de retiro); si no hay, la persona queda retirada.

   2. LAS TALLAS de la encuesta DOTACIÓN (Forms, hoja EXCEL): CEDULA + los 8
      tallajes en bloques (CAMIBUSO/CAMISA…, JEAN/PANTALON…, BOTAS…/ZAPATO,
      OVEROL, SACO). Se toma la ÚLTIMA respuesta de cada cédula y se normaliza a:
        superior · inferior · calzado · overol · saco
      - Si la talla de un tipo cambió después en el panel (por un cambio de talla
        aprobado), esa talla manda sobre la encuesta, que es más vieja.

   Nada se borra: quien ya no está en el maestro queda "retirado", con su
   historial de entregas y de tallas intacto.

   FORMATO DE Personas/<cédula>.json
     { version, rev, cedula, tipoId, nombre, idCargo, cargo, idSede, sede, idCcosto, ccosto,
       idUn, un, genero: "F"|"M", salario, fechaIngreso, fechaRetiro, activo, correo,
       tallas: { superior, inferior, calzado, overol, saco },
       tallasEncuesta: { fecha, id } , requiereMaterna, observacionTallas,
       usuarioCliente, entregas: [...], historialTallas: [...], bitacora: [...] }
   ============================================================================ */

/** Fecha de Excel (Date, número de serie o texto) → "2026-12-04". */
function fechaExcel(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  if (typeof v === 'number') return fechaExcel(new Date(Math.round((v - 25569) * MS_POR_DIA)));
  const s = String(v).trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s.slice(0, 10);
}
/** Cédula como texto sin puntos ni decimales: 1107096656.0 → "1107096656". */
const cedulaTexto = (v) => String(v == null ? '' : v).trim().replace(/\.0+$/, '').replace(/\D/g, '');

/** Lee el maestro: una persona por cédula, con su contrato activo (o el último si está retirada). */
function maestroDesdeHojas(hojas) {
  const nombre = Object.keys(hojas).find((n) => buscarTitulos(hojas[n] || [], ['Empleado', 'Nombre del empleado', 'Id cargo']));
  if (!nombre) return null;
  const filas = tablaDeHoja(hojas, nombre, ['Empleado', 'Nombre del empleado', 'Id cargo']);
  const porCedula = new Map();
  filas.forEach((r) => {
    const cedula = cedulaTexto(r.Empleado);
    if (!cedula) return;
    const contrato = {
      cedula, tipoId: txt(r['Id tipo identificación']), nombre: txt(r['Nombre del empleado']),
      idCargo: txt(r['Id cargo']), cargo: txt(r['Descripcion del cargo']),
      idSede: txt(r['Id C.O.']), sede: txt(r['Descripcion C.O.']),
      idCcosto: txt(r['Id Ccosto']), ccosto: txt(r['Descripcion ccosto']),
      idUn: txt(r['Id UN']), un: txt(r['Descripcion un']),
      genero: /^f/i.test(txt(r['Genero del empleado'])) ? 'F' : /^m/i.test(txt(r['Genero del empleado'])) ? 'M' : '',
      salario: Number(r.Salario) || 0,
      fechaIngreso: fechaExcel(r['Fecha ingreso']), fechaRetiro: fechaExcel(r['Fecha retiro']),
      correo: txt(r.Correo || r['Correo electrónico'] || r.Columna1).toLowerCase(),
    };
    contrato.activo = !contrato.fechaRetiro;
    const previo = porCedula.get(cedula);
    // Gana el contrato activo; entre dos del mismo tipo, el de ingreso más reciente
    if (!previo || (contrato.activo && !previo.activo) || (contrato.activo === previo.activo && contrato.fechaIngreso > previo.fechaIngreso)) porCedula.set(cedula, contrato);
  });
  return { hoja: nombre, personas: porCedula };
}

/** Columnas de la encuesta que traen cada tipo de talla (por cómo empieza su nombre). */
const COLUMNAS_TALLA = [
  ['superior', /^(CAMIBUSO|CAMISA)\d*$/],
  ['inferior', /^(JEAN|PANTALON)\d*$/],
  ['calzado', /^(BOTAS|ZAPATO)\d*$/],
  ['overol', /^OVEROL\d*$/],
  ['saco', /^SACO\d*$/],
];

/** Lee la encuesta de tallas: la última respuesta de cada cédula, normalizada a 5 tipos de talla. */
function tallasDesdeHojas(hojas) {
  const nombre = Object.keys(hojas).find((n) => {
    const t = buscarTitulos(hojas[n] || [], ['CEDULA']);
    return t && Object.keys(t.col).some((c) => COLUMNAS_TALLA.some(([, re]) => re.test(c.trim().toUpperCase())));
  });
  if (!nombre) return null;
  const filas = hojas[nombre];
  const t = buscarTitulos(filas, ['CEDULA']);
  const cols = Object.entries(t.col);
  const porCedula = new Map();
  filas.slice(t.fila + 1).forEach((f) => {
    if (!f) return;
    const cedula = cedulaTexto(f[t.col.CEDULA]);
    if (!cedula) return;
    const fecha = f[t.col['Hora de finalización']] || f[t.col['Hora de inicio']];
    const id = Number(f[t.col.Id] || f[t.col.ID]) || 0;
    const tallas = {};
    cols.forEach(([c, j]) => {
      const valor = txt(f[j]).toUpperCase();
      if (!valor) return;
      const tipo = COLUMNAS_TALLA.find(([, re]) => re.test(c.trim().toUpperCase()));
      if (tipo && !tallas[tipo[0]]) tallas[tipo[0]] = valor.replace(/\.0+$/, '');
    });
    const obs = cols.filter(([c]) => /^OBSERVACI/i.test(c.trim())).map(([, j]) => txt(f[j])).find(Boolean) || '';
    const embarazo = cols.find(([c]) => /embarazo/i.test(c));
    const respuesta = { cedula, id, fecha: fechaExcel(fecha), tallas, observacion: obs,
      requiereMaterna: embarazo ? /^s[ií]/i.test(txt(f[embarazo[1]])) : false };
    const previa = porCedula.get(cedula);
    // La última respuesta gana (por Id, que es consecutivo en Forms; si no hay Id, por fecha)
    if (!previa || id > previa.id || (id === previa.id && respuesta.fecha >= previa.fecha)) porCedula.set(cedula, respuesta);
  });
  return { hoja: nombre, respuestas: filas.length - t.fila - 1, porCedula };
}

/** Lee uno o varios archivos y junta lo que encuentre (maestro y/o encuesta de tallas). */
async function leerFuentesPersonas(archivos) {
  let maestro = null; let tallas = null;
  for (const a of archivos) {
    const hojas = await leerExcel(a);
    maestro = maestro || maestroDesdeHojas(hojas);
    tallas = tallas || tallasDesdeHojas(hojas);
  }
  if (!maestro && !tallas) throw new Error('No encontré ni el maestro (columnas Empleado, Nombre del empleado, Id cargo) ni la encuesta de tallas (columna CEDULA y las tallas).');
  return { maestro, tallas };
}

/** Campos del maestro que se comparan para saber si alguien cambió (traslado, cambio de cargo…). */
const CAMPOS_MAESTRO = ['nombre', 'idCargo', 'cargo', 'idSede', 'sede', 'idCcosto', 'ccosto', 'idUn', 'un', 'genero', 'salario', 'fechaIngreso', 'fechaRetiro', 'activo', 'correo', 'tipoId'];
const NOMBRES_CAMBIO = { idCargo: 'cargo', idSede: 'sede', idCcosto: 'centro de costo', activo: 'estado', salario: 'salario' };

/** Tallas de la encuesta que sí se aplican: solo los tipos que el panel no cambió después. */
function tallasAplicables(persona, respuesta) {
  const salida = {};
  Object.entries(respuesta.tallas).forEach(([tipo, valor]) => {
    const ultimaDelPanel = ((persona && persona.historialTallas) || []).filter((h) => h.tipo === tipo && h.origen !== 'encuesta').map((h) => h.fecha.slice(0, 10)).sort().pop();
    if (ultimaDelPanel && ultimaDelPanel > respuesta.fecha) return;           // el panel tiene algo más nuevo
    if (((persona && persona.tallas) || {})[tipo] !== valor) salida[tipo] = valor;
  });
  return salida;
}

/** Compara lo que hay en Personas con las fuentes nuevas. No escribe nada. */
function compararPersonas(actuales, { maestro, tallas }) {
  const r = { nuevas: [], cambian: [], retiradas: [], conTallasNuevas: 0, sinTallas: [], actualizar: [] };
  const cedulas = new Set([...actuales.keys(), ...(maestro ? maestro.personas.keys() : []), ...(tallas ? tallas.porCedula.keys() : [])]);
  cedulas.forEach((cedula) => {
    const antes = actuales.get(cedula) || null;
    const m = maestro ? maestro.personas.get(cedula) : null;
    const resp = tallas ? tallas.porCedula.get(cedula) : null;
    if (!antes && !m) return;                                               // respondió la encuesta pero no está en el maestro
    if (!antes && m && !m.activo) return;                                   // retirado que nunca estuvo en el panel: no se crea
    const cambios = [];
    if (m) {
      if (!antes) r.nuevas.push(m);
      else CAMPOS_MAESTRO.forEach((k) => { if (String(antes[k] ?? '') !== String(m[k] ?? '')) cambios.push(k); });
      if (antes && antes.activo !== false && !m.activo) r.retiradas.push(m);
    } else if (maestro && antes && antes.activo !== false) {
      r.retiradas.push(antes); cambios.push('activo');                     // ya no aparece en el maestro
    }
    const nuevasTallas = resp ? tallasAplicables(antes, resp) : {};
    if (Object.keys(nuevasTallas).length) r.conTallasNuevas++;
    const visibles = cambios.filter((k) => NOMBRES_CAMBIO[k]);
    if (antes && visibles.length) r.cambian.push({ cedula, nombre: (m || antes).nombre, cambios: visibles.map((k) => NOMBRES_CAMBIO[k]) });
    const activo = m ? m.activo : antes && antes.activo !== false;
    const tallasFinales = { ...((antes && antes.tallas) || {}), ...nuevasTallas };
    if (activo && !Object.keys(tallasFinales).length) r.sinTallas.push(cedula);
    if (!antes || cambios.length || Object.keys(nuevasTallas).length) r.actualizar.push({ cedula, antes, m, resp, nuevasTallas, quitarDelMaestro: maestro && !m });
  });
  return r;
}

/** Escribe los cambios en Personas/ (solo los archivos que cambian). avance(n, total) informa el progreso. */
async function aplicarPersonas(raiz, usuario, lista, avance) {
  const carpeta = await subcarpeta(raiz, C.personas);
  let n = 0;
  for (const x of lista) {
    // Se vuelve a leer la ficha del disco justo antes de guardar: si mientras tanto se procesaron tallas del link
    // (o la creó el link), se trabaja sobre esa versión y no sobre la copia que se leyó al subir el Excel.
    const enDisco = await leerJson(carpeta, archivoPersona(x.cedula));
    const base = enDisco || x.antes;
    const p = base ? JSON.parse(JSON.stringify(base)) : { version: 1, rev: 0, entregas: [], historialTallas: [], bitacora: [], tallas: {} };
    const nuevasTallas = x.resp ? tallasAplicables(base, x.resp) : {};   // la encuesta no pisa lo más nuevo del link ni del panel
    const acciones = [];
    if (x.m) { Object.assign(p, x.m); acciones.push(base ? 'Actualizado desde el maestro' : 'Creado desde el maestro'); }
    if (x.quitarDelMaestro && p.activo !== false) { p.activo = false; acciones.push('Ya no está en el maestro: queda retirado'); }
    if (x.resp) {
      Object.entries(nuevasTallas).forEach(([tipo, valor]) => {
        p.historialTallas = [...(p.historialTallas || []), { fecha: new Date().toISOString(), tipo, antes: (p.tallas || {})[tipo] || '—', despues: valor, origen: 'encuesta' }];
        p.tallas = { ...(p.tallas || {}), [tipo]: valor };
      });
      // Embarazo, observación y fecha de la encuesta: solo si esta respuesta es igual o más nueva que la guardada
      // (si ya llegó algo más nuevo por el link de tallas, eso manda)
      const guardada = (p.tallasEncuesta && p.tallasEncuesta.fecha) || '';
      if (!guardada || x.resp.fecha >= guardada) {
        p.tallasEncuesta = { fecha: x.resp.fecha, id: x.resp.id };
        p.requiereMaterna = x.resp.requiereMaterna;
        if (x.resp.observacion) p.observacionTallas = x.resp.observacion;
      }
      if (Object.keys(nuevasTallas).length) acciones.push(`Tallas de la encuesta: ${Object.entries(nuevasTallas).map(([k, v]) => `${NOMBRES_TALLA[k]} ${v}`).join(', ')}`);
    }
    anotar(p, usuario, acciones.join(' · ') || 'Revisado');
    p.bitacora = (p.bitacora || []).slice(-50);
    await escribirJson(carpeta, archivoPersona(p.cedula), { ...p, rev: (p.rev || 0) + 1, modificado: new Date().toISOString(), modificadoPor: usuario });
    n++;
    if (avance && (n % 25 === 0 || n === lista.length)) avance(n, lista.length);
  }
  return n;
}

/* ---------- Pantalla: actualizar personas (va dentro de Personas) ---------- */
function ActualizarPersonas({ raiz, usuario, gente, avisar, onListo, onCancelar }) {
  const [fuentes, setFuentes] = useState(null);
  const [nombres, setNombres] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [progreso, setProgreso] = useState(null);
  const actuales = useMemo(() => new Map(gente.map((p) => [p.cedula, p])), [gente]);
  const dif = fuentes ? compararPersonas(actuales, fuentes) : null;

  async function leer(lista) {
    if (!lista || !lista.length) return;
    setOcupado(true); setError(''); setFuentes(null);
    try { setFuentes(await leerFuentesPersonas([...lista])); setNombres([...lista].map((a) => a.name).join(', ')); }
    catch (e) { console.error(e); setError(e.message); } finally { setOcupado(false); }
  }
  async function aplicar() {
    setOcupado(true);
    try {
      const n = await aplicarPersonas(raiz, usuario, dif.actualizar, (i, t) => setProgreso({ i, t }));
      avisar(`Listo: ${plural(n, 'persona actualizada', 'personas actualizadas')}.`);
      await onListo();
    } catch (e) { console.error(e); avisar(`Se detuvo: ${e.message}. Lo que ya se guardó queda bien; puedes volver a intentarlo.`, 'error'); }
    finally { setOcupado(false); setProgreso(null); }
  }

  return (
    <div className="tarjeta" style={{ padding: '16px 18px', marginBottom: 18 }}>
      <h3 style={{ marginTop: 0 }}>Actualizar personas</h3>
      <p className="fila-sub">Sube el <strong>maestro</strong> (NomProConContratosGrid) y/o la <strong>encuesta de tallas</strong> (respuestas del formulario DOTACIÓN). Pueden ir en un mismo Excel (como EXCEL_DE_DOTACION) o en archivos separados. Solo se leen: no se modifican. Nada se borra: quien salga del maestro queda como retirado.</p>
      <div className="acciones" style={{ justifyContent: 'flex-start' }}>
        <label className="boton boton-principal" style={{ display: 'inline-flex', cursor: ocupado ? 'wait' : 'pointer' }}>
          <Icono nombre="archivo" tamano={18} /> {ocupado && !progreso ? 'Leyendo…' : fuentes ? 'Cambiar archivos' : 'Elegir archivo(s)'}
          <input type="file" accept=".xlsx,.xlsm,.xls" multiple hidden disabled={ocupado} onChange={(e) => leer(e.target.files)} />
        </label>
        <button className="boton boton-texto" disabled={ocupado} onClick={onCancelar}>Cerrar</button>
      </div>
      {error && <div className="alerta error" style={{ marginTop: 12 }}>{error}</div>}
      {dif && (
        <>
          <p className="nota-seccion">Leído de {nombres}: {fuentes.maestro ? `maestro (hoja ${fuentes.maestro.hoja}, ${plural(fuentes.maestro.personas.size, 'cédula', 'cédulas')})` : 'sin maestro'} · {fuentes.tallas ? `tallas (hoja ${fuentes.tallas.hoja}, ${plural(fuentes.tallas.respuestas, 'respuesta', 'respuestas')} de ${plural(fuentes.tallas.porCedula.size, 'persona', 'personas')})` : 'sin encuesta de tallas'}.</p>
          <div className="cifras" style={{ marginTop: 12 }}>
            <div className="cifra fuerte"><strong>{dif.actualizar.length.toLocaleString('es-CO')}</strong><span>personas para guardar</span></div>
            <div className="cifra"><strong>{dif.nuevas.length.toLocaleString('es-CO')}</strong><span>nuevas</span></div>
            <div className="cifra"><strong>{dif.cambian.length.toLocaleString('es-CO')}</strong><span>con traslado o cambio de cargo</span></div>
            <div className="cifra"><strong>{dif.retiradas.length.toLocaleString('es-CO')}</strong><span>pasan a retiradas</span></div>
            <div className="cifra"><strong>{dif.conTallasNuevas.toLocaleString('es-CO')}</strong><span>con tallas nuevas</span></div>
            <div className="cifra"><strong>{dif.sinTallas.length.toLocaleString('es-CO')}</strong><span>activas que siguen sin tallas</span></div>
          </div>
          {dif.cambian.length > 0 && (
            <details style={{ marginBottom: 12 }}>
              <summary className="fila-sub" style={{ cursor: 'pointer' }}>Ver quién cambia de cargo, sede o centro de costo ({dif.cambian.length})</summary>
              <div className="tarjeta" style={{ maxHeight: 260, overflow: 'auto', marginTop: 8 }}>
                {dif.cambian.slice(0, 200).map((c) => <div key={c.cedula} className="item-ficha sin-punto"><div className="fila-texto"><span className="item-titulo">{nombreBonito(c.nombre)}</span><span className="fila-sub">C.C. {c.cedula} — cambia: {c.cambios.join(', ')}</span></div></div>)}
              </div>
            </details>
          )}
          {progreso && <div className="barra-progreso" role="progressbar" aria-valuenow={progreso.i} aria-valuemax={progreso.t}><span style={{ width: `${(100 * progreso.i) / progreso.t}%` }} /><em>Guardando {progreso.i.toLocaleString('es-CO')} de {progreso.t.toLocaleString('es-CO')}…</em></div>}
          <div className="acciones" style={{ justifyContent: 'flex-end' }}>
            <button className="boton boton-principal" disabled={ocupado || !dif.actualizar.length} onClick={aplicar}>{ocupado ? 'Guardando…' : dif.actualizar.length ? `Guardar ${dif.actualizar.length.toLocaleString('es-CO')} personas` : 'Todo está al día'}</button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Talla que le corresponde a una persona para una prenda, según el tipo de talla de la prenda.
 * Igual que Reporte_Dotacion: dentro de "CAMISA", el overol y el saco usan su propia talla.
 * Devuelve '' si la persona no tiene esa talla todavía.
 */
function tallaAsignada(persona, prenda) {
  const t = (persona && persona.tallas) || {};
  if (prenda.tipoTalla === 'UNICA') return 'U';
  if (prenda.tipoTalla === 'JEAN') return t.inferior || '';
  if (prenda.tipoTalla === 'BOTAS') return t.calzado || '';
  if (/OVEROL/i.test(prenda.nombreErp)) return t.overol || '';
  if (/SACO/i.test(prenda.nombreErp)) return t.saco || '';
  // Prenda de torso: talla superior; si no la dio, la del saco y luego la del overol (igual que el Excel)
  return t.superior || t.saco || t.overol || '';
}
