/* ==========================================================================
   FORMULARIO DE SOLICITUD DE DOTACIÓN — Supertiendas Cañaveral S.A.S.
   Un solo link que reemplaza los 5 Microsoft Forms:
     · Comprar dotación                 → proceso "compra"   (CO-xxxx en el panel)
     · Cambio de talla o deterioro      → proceso "cambio"   (CT-xxxx)
     · Dotación SST / SGA               → proceso "sst_sga"  (SS-xxxx)
     · Novedad de un paquete (sedes)    → novedad            (NV-xxxx)

   Cómo llega al panel (no hay servidor):
   1. El formulario arma un .zip con "solicitud.json" y las fotos/PDF adentro.
   2. La persona lo descarga y lo sube con el link "Solicitar archivos" de
      OneDrive (CONFIG_FORMULARIO.enlaceSubida), que lo deja en Dotacion/Recibidos.
   3. El panel lo lee en la Bandeja. El contrato del .json está en el panel
      (sección 7, BANDEJA) y en COMO_FUNCIONA.md.

   Lo que le toca a cada quien sale del CATÁLOGO (nombres simples, tallas y reglas
   por cargo): window.CATALOGO_FORMULARIO (catalogo_formulario.js, se exporta
   desde el panel) o, si no está, el que viene dentro de este archivo.

   Secciones: 1 utilidades · 2 piezas de pantalla · 3 datos de la persona ·
   4 prendas · 5 fotos · 6 autorización de descuento (FOR-025) · 7 novedad ·
   8 envío · 9 app principal.
   ========================================================================== */

const { useState, useEffect, useMemo, useRef } = React;
const CF = window.CONFIG_FORMULARIO;
const CAT = window.CATALOGO_FORMULARIO || window.CATALOGO_EMBEBIDO;

/* ---------- 1. Utilidades ---------- */

const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Para buscar sin importar tildes ni mayúsculas. */
const paraBuscar = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** "GOMEZ RUIZ LAURA" → "Gomez Ruiz Laura" */
const bonito = (t) => String(t || '').toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase());
const nombreColor = (c) => (CAT.colores && CAT.colores[c]) || c;
const soloDigitos = (t) => String(t || '').replace(/\D/g, '');
const correoValido = (t) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(t || '').trim());
const idx = indexarCatalogo(CAT);

/** Tipo de talla de una prenda, para los topes: las botas tienen tope aparte. */
const esCalzado = (p) => p.tipoTalla === 'BOTAS';

/**
 * Achica una foto del celular (máx. CF.ladoFoto px) y la deja en JPG.
 * Así el .zip pesa poco y sube rápido aunque la señal sea mala.
 */
async function achicar(archivo) {
  if (!/^image\//.test(archivo.type)) return archivo;              // PDF u otro: tal cual
  try {
    const img = await createImageBitmap(archivo);
    const escala = Math.min(1, CF.ladoFoto / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
  } catch (e) { return archivo; }
}

/* ---------- 2. Piezas de pantalla ---------- */

/**
 * Un campo con su título, ayuda y error. Es un <div> (no <label>) porque adentro puede haber
 * botones (opciones, tallas): un <label> los "tocaría" solo al tocar el título.
 * Si adentro hay un cuadro de texto, se le pone el título como nombre accesible.
 */
function Campo({ etiqueta, ayuda, error, children }) {
  const hijo = React.isValidElement(children) && ['input', 'select', 'textarea'].includes(children.type)
    ? React.cloneElement(children, { 'aria-label': etiqueta, 'aria-invalid': !!error }) : children;
  return (
    <div className="f-campo">
      <span className="f-etiqueta">{etiqueta}</span>
      {hijo}
      {ayuda && !error && <span className="f-ayuda">{ayuda}</span>}
      {error && <span className="f-error" role="alert">{error}</span>}
    </div>
  );
}

/** Opciones en botones (se tocan fácil en el celular). */
function Opciones({ opciones, valor, onCambio, columnas }) {
  return (
    <div className="f-opciones" style={columnas ? { gridTemplateColumns: `repeat(${columnas}, 1fr)` } : undefined} role="radiogroup">
      {opciones.map(([v, t, sub]) => (
        <button key={v} type="button" role="radio" aria-checked={valor === v} className={`f-opcion ${valor === v ? 'elegida' : ''}`} onClick={() => onCambio(v)}>
          <strong>{t}</strong>{sub && <small>{sub}</small>}
        </button>
      ))}
    </div>
  );
}

/**
 * Lista con buscador (cargos, sedes, secciones, prendas): se escribe y se toca la opción.
 * opciones: [[valor, texto]]
 */
function Buscador({ opciones, valor, onCambio, placeholder }) {
  const [texto, setTexto] = useState('');
  const [abierto, setAbierto] = useState(false);
  const elegido = opciones.find((o) => o[0] === valor);
  const palabras = paraBuscar(texto).split(/\s+/).filter(Boolean);
  const encontradas = opciones.filter((o) => palabras.every((w) => paraBuscar(o[1]).includes(w))).slice(0, 30);
  if (elegido && !abierto) {
    return (
      <button type="button" className="f-elegido" onClick={() => { setAbierto(true); setTexto(''); }}>
        <span>{elegido[1]}</span><small>Cambiar</small>
      </button>
    );
  }
  return (
    <div className="f-buscador">
      <input type="search" value={texto} autoFocus={abierto} placeholder={placeholder} onChange={(e) => setTexto(e.target.value)} />
      <div className="f-resultados">
        {encontradas.map(([v, t]) => <button key={v} type="button" onClick={() => { onCambio(v); setAbierto(false); }}>{t}</button>)}
        {!encontradas.length && <p className="f-ayuda" style={{ padding: 10 }}>No hay coincidencias.</p>}
      </div>
    </div>
  );
}

function FotoDePrenda({ prenda, tamano = 64 }) {
  const foto = CAT.fotos && CAT.fotos[prenda.cod];
  return <span className="f-foto" style={{ width: tamano, height: tamano }}>{foto ? <img src={foto} alt="" /> : <span aria-hidden="true">👕</span>}</span>;
}

/* ---------- 3. Datos de la persona ---------- */

const CARGOS = Object.entries(CAT.cargos || {}).map(([k, v]) => [k, bonito(v)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
const SEDES = Object.entries(CAT.sedes || {}).map(([k, v]) => [k, v]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
const SECCIONES = Object.entries(CAT.ccostos || {}).map(([k, v]) => [k, bonito(v)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));

/** Trámites que NO preguntan la sección: piden por tipo de prenda y el panel la ajusta con el maestro. */
const PIDE_SECCION_NO = { compra: true, cambio: true, tallas: true };

/**
 * Mes y año de ingreso a Cañaveral: se pide en los trámites del colaborador para comprobar, en el panel,
 * que quien llena el link sea la persona (se compara con la fecha de ingreso del maestro; si no coincide,
 * el panel avisa, no bloquea). SST/SGA y Novedades no lo piden: los llena otra área o la sede.
 */
const PIDE_INGRESO = { compra: true, cambio: true, tallas: true };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const ANIOS_INGRESO = Array.from({ length: new Date().getFullYear() - 1979 }, (_, i) => String(new Date().getFullYear() - i));
/** "2021-03" con lo elegido, o '' si falta el mes o el año. */
const ingresoDe = (p) => (p.ingresoMes && p.ingresoAnio ? `${p.ingresoAnio}-${p.ingresoMes}` : '');
const ingresoTexto = (p) => (ingresoDe(p) ? `${MESES[Number(p.ingresoMes) - 1]} de ${p.ingresoAnio}` : '');

/** Qué falta en los datos de la persona (vacío = todo bien). */
function faltaPersona(p, tramite) {
  const f = {};
  if (soloDigitos(p.cedula).length < 5) f.cedula = 'Escribe la cédula (solo números).';
  if (String(p.nombre || '').trim().split(/\s+/).length < 2) f.nombre = 'Escribe nombre y apellido.';
  if (!p.genero) f.genero = 'Elige una opción.';
  if (!p.idCargo) f.idCargo = 'Elige el cargo.';
  if (!p.idSede) f.idSede = 'Elige la sede.';
  if (PIDE_INGRESO[tramite] && !ingresoDe(p)) f.ingreso = 'Elige el mes y el año en que entró a Cañaveral.';
  // Compra y Cambio no piden sección (como los Forms anteriores): el panel la saca del maestro
  if (!PIDE_SECCION_NO[tramite] && !p.idCcosto) f.idCcosto = 'Elige la sección.';
  // Actualizar tallas no pide correo (no hay citación que avisar)
  if (tramite !== 'tallas' && !correoValido(p.correo)) f.correo = 'Escribe un correo válido: ahí le llega la citación.';
  if (tramite === 'sst_sga' && !p.area) f.area = 'Elige SST o SGA.';
  if (tramite === 'sst_sga' && String(p.solicita || '').trim().length < 3) f.solicita = 'Escribe tu nombre.';
  return f;
}

function PasoPersona({ tramite, persona, setPersona, mostrarErrores }) {
  const f = mostrarErrores ? faltaPersona(persona, tramite) : {};
  const poner = (k, v) => setPersona({ ...persona, [k]: v });
  return (
    <>
      {tramite === 'sst_sga' && (
        <section className="f-tarjeta">
          <h3>Quién solicita</h3>
          <Campo etiqueta="Área" error={f.area}><Opciones columnas={2} valor={persona.area} onCambio={(v) => poner('area', v)} opciones={[['SST', 'SST', 'Seguridad y salud'], ['SGA', 'SGA', 'Gestión ambiental y calidad']]} /></Campo>
          <Campo etiqueta="Tu nombre" error={f.solicita}><input value={persona.solicita || ''} onChange={(e) => poner('solicita', e.target.value)} autoComplete="name" /></Campo>
        </section>
      )}
      <section className="f-tarjeta">
        <h3>{tramite === 'sst_sga' ? 'El colaborador' : 'Datos del colaborador'}</h3>
        {tramite !== 'sst_sga' && <p className="f-ayuda" style={{ marginTop: -6 }}>Si lo llena la sede, escribe los datos del colaborador (no los de la sede).</p>}
        <Campo etiqueta="Cédula" error={f.cedula}><input inputMode="numeric" value={persona.cedula || ''} onChange={(e) => poner('cedula', soloDigitos(e.target.value))} maxLength={12} /></Campo>
        <Campo etiqueta="Nombre completo" error={f.nombre}><input value={persona.nombre || ''} onChange={(e) => poner('nombre', e.target.value.toUpperCase())} autoComplete="name" /></Campo>
        {tramite !== 'tallas' && <Campo etiqueta="Correo del colaborador" ayuda="Ahí le llega el aviso de cuándo y dónde recoger." error={f.correo}>
          <input type="email" inputMode="email" value={persona.correo || ''} onChange={(e) => poner('correo', e.target.value.trim())} autoComplete="email" /></Campo>}
        <Campo etiqueta="Es" error={f.genero}><Opciones columnas={2} valor={persona.genero} onCambio={(v) => poner('genero', v)} opciones={[['F', 'Mujer'], ['M', 'Hombre']]} /></Campo>
        <Campo etiqueta="Cargo" error={f.idCargo}><Buscador opciones={CARGOS} valor={persona.idCargo} onCambio={(v) => poner('idCargo', v)} placeholder="Escribe parte del cargo" /></Campo>
        <Campo etiqueta="Sede" error={f.idSede}><Buscador opciones={SEDES} valor={persona.idSede} onCambio={(v) => poner('idSede', v)} placeholder="Escribe la sede" /></Campo>
        {PIDE_INGRESO[tramite] && (
          <Campo etiqueta="¿En qué mes y año entró a Cañaveral?" ayuda="Se compara con nómina. Si lo llena la sede, pregúntaselo al colaborador." error={f.ingreso}>
            <div className="f-dos">
              <select aria-label="Mes de ingreso" value={persona.ingresoMes || ''} onChange={(e) => poner('ingresoMes', e.target.value)}><option value="">Mes</option>{MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}</select>
              <select aria-label="Año de ingreso" value={persona.ingresoAnio || ''} onChange={(e) => poner('ingresoAnio', e.target.value)}><option value="">Año</option>{ANIOS_INGRESO.map((a) => <option key={a}>{a}</option>)}</select>
            </div>
          </Campo>
        )}
        {!PIDE_SECCION_NO[tramite] && <Campo etiqueta="Sección" ayuda="Donde trabaja: cajas, carnes, panadería, bodega…" error={f.idCcosto}><Buscador opciones={SECCIONES} valor={persona.idCcosto} onCambio={(v) => poner('idCcosto', v)} placeholder="Escribe la sección" /></Campo>}
      </section>
    </>
  );
}

/* ---------- 4. Prendas ---------- */

/**
 * Las prendas que puede pedir: las de su cargo, sede, sección y género (reglas del catálogo).
 * SST/SGA puede pedir cualquier prenda activa (buscador). Si el cargo no tiene reglas, también.
 */
function prendasPara(tramite, persona) {
  // COMPRA y CAMBIO: solo lo del uniforme del cargo, sin sección (ver uniformeDelCargo).
  // Compra nunca abre el buscador de todas las prendas; Cambio solo si el cargo no tiene reglas.
  if (PIDE_SECCION_NO[tramite]) {
    const leToca = uniformeDelCargo(persona);
    return { leToca, todas: tramite === 'cambio' && !leToca.length, porTipo: true };
  }
  const leToca = prendasDelColaborador(CAT, persona);
  return { leToca, todas: tramite === 'sst_sga' || !leToca.length, porTipo: false };
}

/** Los tipos de prenda, en el orden en que se muestran (los mismos de los Forms anteriores). */
const TIPOS_PRENDA = [
  ['CAMISA', 'Superior', 'camisa, camibuso, blusa, overol…'],
  ['JEAN', 'Inferior', 'jean, pantalón'],
  ['BOTAS', 'Calzado', 'botas, zapatos'],
  ['UNICA', 'Accesorios', 'talla única'],
];

/**
 * Uniforme del cargo SIN saber la sección: todas las prendas que el cargo usa en cualquier
 * sede o sección (para su género), una por nombre simple ("Camibuso", "Overol"...).
 * Si el cargo tiene reglas de su sede o generales, se usan esas primero (son las más exactas).
 * El panel, con el maestro, cambia cada prenda por la exacta de su uniforme (misma talla).
 * Devuelve [{ prenda, regla, tallas }] (tallas = todas las de ese nombre en el cargo).
 */
function uniformeDelCargo(persona) {
  const exactas = prendasDelColaborador(CAT, { ...persona, idCcosto: '' });
  const reglas = (idx.reglasPorCargo.get(idNorm(persona.idCargo)) || []).filter((r) => !r.genero || !persona.genero || r.genero === persona.genero);
  const porNombre = new Map();
  // Primero las exactas (sede o generales), luego las de cualquier sección
  [...exactas.map((x) => x.regla), ...reglas].forEach((r) => {
    const p = idx.porCod.get(r.cod);
    if (!p || !p.activa) return;
    if (!porNombre.has(p.nombre)) porNombre.set(p.nombre, { prenda: p, regla: r, tallas: new Set() });
    tallasDe(r.cod, r.color).forEach((t) => porNombre.get(p.nombre).tallas.add(t));
  });
  return [...porNombre.values()].map((x) => ({ ...x, tallas: [...x.tallas].sort(compararTallas) }));
}

/** Tallas de una prenda (en el color de su regla, si la tiene). */
function tallasDe(cod, color) {
  return [...new Set((idx.tallasPorCod.get(cod) || []).filter((t) => !color || t.color === color).map((t) => t.talla))].sort(compararTallas);
}

/** Qué falta en las prendas elegidas. */
function faltaPrendas(tramite, items, extra) {
  if (!items.length) return 'Elige al menos una prenda.';
  for (const it of items) {
    if (!it.talla) return `Elige la talla de ${it.nombre}.`;
    if (tramite === 'cambio' && extra.subtipo === 'Cambio de talla' && !it.tallaActual) return `Elige la talla que tiene ahora de ${it.nombre}.`;
    if (tramite === 'cambio' && extra.subtipo === 'Cambio de talla' && it.tallaActual === it.talla) return `${it.nombre}: la talla nueva es igual a la que tiene.`;
  }
  if (tramite === 'cambio' && !extra.subtipo) return 'Elige si es cambio de talla o deterioro.';
  if (tramite === 'sst_sga' && !extra.recibioAntes) return 'Responde si ya recibió dotación antes.';
  return '';
}

function PasoPrendas({ tramite, persona, items, setItems, extra, setExtra }) {
  const { leToca, todas, porTipo } = prendasPara(tramite, persona);
  const [buscar, setBuscar] = useState('');
  const elegido = (cod) => items.find((x) => x.cod === cod);
  const tope = (p) => (tramite === 'compra' ? CF.maxCompra : tramite === 'cambio' ? (esCalzado(p) ? CF.topesCambio.botas : CF.topesCambio.porPrenda) : 3);
  function alternar(p, color, tallasUniforme) {
    if (elegido(p.cod)) setItems(items.filter((x) => x.cod !== p.cod));
    else {
      // Las de talla única quedan con "U" de una vez (no hay talla que escoger)
      const tallas = tallasUniforme || tallasDe(p.cod, color);
      const unica = p.tipoTalla === 'UNICA' || (tallas.length === 1 && tallas[0] === 'U');
      // Si la prenda llega sin color (las que se buscan, como en SST/SGA) y en el catálogo
      // tiene un solo color, se le pone ese: el plano del ERP necesita el color.
      const colores = [...new Set((idx.tallasPorCod.get(p.cod) || []).map((t) => t.color))];
      const colorFinal = color || (colores.length === 1 ? colores[0] : '');
      setItems([...items, { cod: p.cod, prenda: p.nombreErp, nombre: p.nombre, color: colorFinal, talla: unica ? 'U' : '', cant: 1, tallaActual: '' }]);
    }
  }
  const cambiar = (cod, k, v) => setItems(items.map((x) => (x.cod === cod ? { ...x, [k]: v } : x)));

  // Lista que se muestra: las que le tocan y, si aplica, el buscador de todas las activas
  const base = leToca.map(({ prenda, regla, tallas }) => ({ prenda, color: regla.color, tallas }));
  const q = paraBuscar(buscar).split(/\s+/).filter(Boolean);
  const otras = todas && q.length ? CAT.prendas.filter((p) => p.activa && !base.some((b) => b.prenda.cod === p.cod) && q.every((w) => paraBuscar(`${p.nombre} ${p.nombreErp} ${p.cod}`).includes(w))).slice(0, 15).map((p) => ({ prenda: p, color: '' })) : [];
  const mostrar = [...base, ...otras, ...items.filter((it) => ![...base, ...otras].some((b) => b.prenda.cod === it.cod)).map((it) => ({ prenda: idx.porCod.get(it.cod), color: it.color }))].filter((x) => x.prenda);

  return (
    <>
      {tramite === 'cambio' && (
        <section className="f-tarjeta">
          <h3>¿Qué necesita?</h3>
          <Opciones columnas={2} valor={extra.subtipo} onCambio={(v) => setExtra({ ...extra, subtipo: v })}
                    opciones={[['Cambio de talla', 'Cambio de talla', 'No le queda bien'], ['Deterioro', 'Deterioro', 'Está dañada o gastada']]} />
          <p className="f-ayuda">Máximo {CF.topesCambio.porPrenda} por prenda y {CF.topesCambio.botas} par de botas.</p>
        </section>
      )}
      {tramite === 'sst_sga' && (
        <section className="f-tarjeta">
          <h3>¿El colaborador ya recibió dotación antes?</h3>
          <Opciones columnas={2} valor={extra.recibioAntes} onCambio={(v) => setExtra({ ...extra, recibioAntes: v })} opciones={[['SI', 'Sí'], ['NO', 'No']]} />
          {extra.recibioAntes === 'SI' && <p className="f-ayuda">En el siguiente paso sube una foto de cómo está la dotación que tiene.</p>}
        </section>
      )}
      <section className="f-tarjeta">
        <h3>{tramite === 'compra' ? '¿Qué quiere comprar?' : tramite === 'cambio' ? '¿Qué prendas?' : '¿Qué solicita para el colaborador?'}</h3>
        {!leToca.length && tramite === 'compra' && <p className="f-aviso">Su cargo no tiene uniforme definido. Escribe a Gestión Humana.</p>}
        {!leToca.length && tramite === 'cambio' && <p className="f-aviso">Su cargo no tiene dotación definida. Búscala abajo; Gestión Humana la revisa.</p>}
        {leToca.length > 0 && <p className="f-ayuda" style={{ marginTop: -6 }}>Estas son las prendas de su cargo. Toca las que necesita.{porTipo ? ' Gestión Humana confirma la prenda exacta de su uniforme.' : ''}</p>}
        {todas && <input type="search" className="f-busca-prenda" placeholder="Buscar otra prenda (ej. bota, batola, cofia)" value={buscar} onChange={(e) => setBuscar(e.target.value)} />}
        <div className="f-prendas">
          {(porTipo ? TIPOS_PRENDA.map(([tipo, titulo, ejemplo]) => [titulo, ejemplo, mostrar.filter((m) => m.prenda.tipoTalla === tipo)]).filter((g) => g[2].length)
            : [[null, null, mostrar]]).map(([titulo, ejemplo, lista]) => [
            titulo && <h4 key={`t-${titulo}`} className="f-tipo">{titulo} <small>{ejemplo}</small></h4>,
            ...lista.map(({ prenda, color, tallas: tallasUniforme }) => {
            const it = elegido(prenda.cod);
            const tallas = tallasUniforme || tallasDe(prenda.cod, color);
            const unica = prenda.tipoTalla === 'UNICA' || (tallas.length === 1 && tallas[0] === 'U');
            return (
              <div key={prenda.cod} className={`f-prenda ${it ? 'elegida' : ''}`}>
                <button type="button" className="f-prenda-cabeza" onClick={() => alternar(prenda, color, tallasUniforme)} aria-pressed={!!it}>
                  <FotoDePrenda prenda={prenda} />
                  <span className="f-prenda-nombre"><strong>{prenda.nombre}</strong><small>{color && !tallasUniforme ? nombreColor(color) : ''}</small></span>
                  <span className="f-check" aria-hidden="true">{it ? '✓' : '+'}</span>
                </button>
                {it && (
                  <div className="f-prenda-detalle">
                    {tramite === 'cambio' && extra.subtipo === 'Cambio de talla' && !unica && (
                      <Campo etiqueta="Talla que tiene ahora"><div className="f-tallas">{tallas.map((t) => <button key={t} type="button" className={it.tallaActual === t ? 'elegida' : ''} onClick={() => cambiar(prenda.cod, 'tallaActual', t)}>{t}</button>)}</div></Campo>
                    )}
                    {!unica && (
                      <Campo etiqueta={tramite === 'cambio' && extra.subtipo === 'Cambio de talla' ? 'Talla que necesita' : 'Talla'}>
                        <div className="f-tallas">{tallas.map((t) => <button key={t} type="button" className={it.talla === t ? 'elegida' : ''} onClick={() => cambiar(prenda.cod, 'talla', t)}>{t}</button>)}</div>
                      </Campo>
                    )}
                    {unica && <p className="f-ayuda">Talla única.</p>}
                    <Campo etiqueta="Cantidad">
                      <div className="f-cantidad">
                        <button type="button" disabled={it.cant <= 1} onClick={() => cambiar(prenda.cod, 'cant', it.cant - 1)} aria-label="Menos">−</button>
                        <strong>{it.cant}</strong>
                        <button type="button" disabled={it.cant >= tope(prenda)} onClick={() => cambiar(prenda.cod, 'cant', it.cant + 1)} aria-label="Más">+</button>
                        <small>máx. {tope(prenda)}</small>
                      </div>
                    </Campo>
                  </div>
                )}
              </div>
            );
          })])}
          {!mostrar.length && todas && <p className="f-ayuda">Escribe arriba para buscar la prenda.</p>}
        </div>
      </section>
      <section className="f-tarjeta">
        <Campo etiqueta="Observación (opcional)"><textarea rows={3} value={extra.observacion || ''} maxLength={400} onChange={(e) => setExtra({ ...extra, observacion: e.target.value })} /></Campo>
      </section>
    </>
  );
}

/* ---------- 5. Fotos ---------- */

/**
 * Agregar fotos (o PDF): toma la cámara del celular o la galería y las achica.
 * lista: [{ id, nombre, blob, url }]
 */
function Fotos({ titulo, ayuda, lista, setLista, prefijo, aceptaPdf, max = CF.maxFotos, obligatorio }) {
  async function agregar(archivos) {
    const nuevas = [];
    for (const a of [...archivos].slice(0, max - lista.length)) {
      const blob = await achicar(a);
      const ext = blob.type === 'application/pdf' || /\.pdf$/i.test(a.name) ? 'pdf' : 'jpg';
      nuevas.push({ id: Math.random().toString(36).slice(2), nombre: `${prefijo}_${lista.length + nuevas.length + 1}.${ext}`, blob, url: ext === 'jpg' ? URL.createObjectURL(blob) : null });
    }
    setLista([...lista, ...nuevas]);
  }
  return (
    <section className="f-tarjeta">
      <h3>{titulo}{obligatorio && <span className="f-obligatorio"> · obligatorio</span>}</h3>
      {ayuda && <p className="f-ayuda" style={{ marginTop: -6 }}>{ayuda}</p>}
      <div className="f-fotos">
        {lista.map((f) => (
          <div key={f.id} className="f-miniatura">
            {f.url ? <img src={f.url} alt="Foto adjunta" /> : <span className="f-pdf">PDF</span>}
            <button type="button" aria-label="Quitar" onClick={() => setLista(lista.filter((x) => x.id !== f.id).map((x, i) => ({ ...x, nombre: x.nombre.replace(/_\d+\./, `_${i + 1}.`) })))}>×</button>
          </div>
        ))}
        {lista.length < max && (
          <label className="f-agregar-foto">
            <span>📷</span><small>Agregar</small>
            <input type="file" accept={aceptaPdf ? 'image/*,application/pdf' : 'image/*'} multiple onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} />
          </label>
        )}
      </div>
    </section>
  );
}

/* ---------- 6. Autorización de descuento por nómina (FOR-025) ---------- */

/** Panel de firma con el dedo (o el mouse). Devuelve la firma como PNG con fondo transparente. */
function Firma({ onCambio }) {
  const lienzo = useRef(null);
  const dibujando = useRef(false);
  const [vacia, setVacia] = useState(true);
  useEffect(() => {
    const c = lienzo.current; const r = c.getBoundingClientRect();
    c.width = r.width * 2; c.height = r.height * 2;
    const g = c.getContext('2d'); g.scale(2, 2); g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0F2173';
  }, []);
  const punto = (e) => { const r = lienzo.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function abajo(e) { e.preventDefault(); lienzo.current.setPointerCapture(e.pointerId); dibujando.current = true; const g = lienzo.current.getContext('2d'); g.beginPath(); g.moveTo(...punto(e)); }
  function mueve(e) { if (!dibujando.current) return; const g = lienzo.current.getContext('2d'); g.lineTo(...punto(e)); g.stroke(); }
  function arriba() { if (!dibujando.current) return; dibujando.current = false; setVacia(false); lienzo.current.toBlob((b) => onCambio(b), 'image/png'); }
  function borrar() { const c = lienzo.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); setVacia(true); onCambio(null); }
  return (
    <div className="f-firma">
      <canvas ref={lienzo} onPointerDown={abajo} onPointerMove={mueve} onPointerUp={arriba} onPointerCancel={arriba} aria-label="Firma aquí con el dedo" />
      {vacia && <span className="f-firma-guia">Firma aquí con el dedo</span>}
      <button type="button" className="f-boton-texto" onClick={borrar}>Borrar firma</button>
    </div>
  );
}

/** Texto de lo que compra, para el formato: "2 Camibuso talla M, 1 Jean talla 10". */
const conceptoCompra = (items) => items.map((it) => `${it.cant} ${it.nombre}${it.talla && it.talla !== 'U' ? ` talla ${it.talla}` : ''}`).join(', ');

/**
 * Copia del formato real SC-ERP-GHU-FOR-025 Versión 01 (mismo encabezado, mismo texto y mismos
 * espacios), llena con los datos del colaborador en azul. El texto se acomoda al
 * ancho del celular para que se lea sin hacer zoom. Lo que pone Gestión Humana
 * (valor y cuotas) queda en blanco, igual que en el papel.
 */
function HojaFor025({ persona, cargo, items, aut }) {
  // La firma llega como imagen (Blob); se muestra en la hoja apenas firma
  const [urlFirma, setUrlFirma] = useState(null);
  useEffect(() => {
    if (!aut.firma) { setUrlFirma(null); return undefined; }
    const u = URL.createObjectURL(aut.firma); setUrlFirma(u);
    return () => URL.revokeObjectURL(u);
  }, [aut.firma]);
  const hoy = new Date();
  const mes = hoy.toLocaleDateString('es-CO', { month: 'long' });
  // Un espacio lleno (azul y subrayado) o vacío (solo la raya), como en el papel
  const L = ({ v, ancho = 6 }) => <span className={`f25-lleno ${v ? '' : 'vacio'}`} style={{ minWidth: `${ancho}em` }}>{v || '\u00a0'}</span>;
  const nombre = persona.nombre.trim().toUpperCase();
  return (
    <div className="f25-hoja" aria-label="Formato de autorización de descuento por nómina">
      {/* Encabezado como el original: a la izquierda logo y, debajo, código y versión;
          a la derecha razón social y, debajo, el título del formato */}
      <div className="f25-cabeza">
        <div className="f25-logo">{window.LOGO_FORMATO ? <img src={window.LOGO_FORMATO} alt="Supertiendas Cañaveral" /> : 'Cañaveral'}</div>
        <div className="f25-titulo">SUPERTIENDAS CAÑAVERAL S.A.S</div>
        <div className="f25-codigo">SC-ERP-GHU-FOR-025<br />Versión 01</div>
        <div className="f25-titulo">FORMATO AUTORIZACIÓN DE DESCUENTO POR NÓMINA</div>
      </div>
      {/* Caja de datos */}
      <div className="f25-datos">
        <div><span>Nombre del trabajador</span><b>:</b> <L v={nombre} ancho={8} /></div>
        <div><span>Valor del descuento</span><b>: $</b> <L ancho={6} /></div>
        <div><span>Número de cuotas</span><b>:</b> <L ancho={4} /></div>
      </div>
      <p>
        <L v={nombre} ancho={10} />, mayor de edad, identificado con la cédula de ciudadanía No. <L v={persona.cedula} ancho={6} /> expedida
        en <L v={aut.expedida && aut.expedida.trim()} ancho={6} />, obrando en propio nombre y en calidad de empleado de SUPERTIENDAS CAÑAVERAL S.A.S,
        identificada con el NIT No.805.028.041-4, con el cargo de <L v={cargo.toUpperCase()} ancho={8} />, por medio de la presente autorizo expresamente
        a mi empleador SUPERTIENDAS CAÑAVERAL S.A.S para que descuente el valor de <L ancho={10} /> ($ <L ancho={5} />), en <L ancho={2} /> cuotas <L ancho={6} />,
        cada una por la suma de <L ancho={10} /> ($ <L ancho={5} />).
      </p>
      <p>
        Esta autorización, se hace conforme a lo estipulado en el artículo 149 y 151 del Código Sustantivo de Trabajo y teniendo en cuenta
        que <L v={conceptoCompra(items)} ancho={12} />
      </p>
      <p className="f25-chico">
        <b>PARÁGRAFO:</b> En caso de que mi contrato de trabajo termine por cualquier causa o motivo (despido o renuncia), autorizo de manera libre y expresa a
        SUPERTIENDAS CAÑAVERAL S.A.S, para que descuente de mi salario, de las prestaciones sociales legales y extralegales, de las vacaciones,
        bonificaciones e indemnizaciones de cualquier naturaleza y/o de cualquier remuneración adicional que se llegare a incluir en mi liquidación
        definitiva, aquellas sumas insolutas a favor de la misma que me encuentre adeudando para el momento de la finalización del contrato de trabajo.
      </p>
      <p>
        En constancia de lo anterior y en señal de plena conformidad y aceptación, se firma en la ciudad de <L v={aut.ciudad && aut.ciudad.trim()} ancho={5} /> el
        día <L v={String(hoy.getDate())} ancho={2} /> del mes <L v={mes} ancho={5} /> del año <L v={String(hoy.getFullYear())} ancho={3} /> por parte del trabajador.
      </p>
      {/* Firma del trabajador */}
      <div className="f25-firma">
        <div>TRABAJADOR,</div>
        <div className="f25-raya">{urlFirma ? <img src={urlFirma} alt="Tu firma" /> : <span className="f25-falta">Aquí va tu firma</span>}</div>
        <div>Nombre Completo: <L v={nombre} ancho={8} /></div>
        <div>C.C. No. <L v={persona.cedula} ancho={6} /></div>
      </div>
      {/* Pie como el original, con el sello de aprobación junto a la fecha de actualización */}
      <div className="f25-pie"><span>Fecha de Elaboración: 22/07/2021</span><span>Fecha de Actualización: N/A{window.SELLO_FOR025 && <img className="f25-sello" src={window.SELLO_FOR025} alt="" />}</span></div>
    </div>
  );
}

function PasoAutorizacion({ persona, items, aut, setAut }) {
  const poner = (k, v) => setAut({ ...aut, [k]: v });
  const cargo = bonito(CAT.cargos[persona.idCargo] || '');
  // ¿Lo abrieron en computador? (el puntero principal es un mouse, no un dedo)
  const enComputador = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches && !window.matchMedia('(any-pointer: coarse)').matches);
  return (
    <>
      <section className="f-tarjeta">
        <h3>Autorización de descuento por nómina</h3>
        <p className="f-ayuda" style={{ marginTop: -6 }}>Para comprar dotación hay que firmar el formato SC-ERP-GHU-FOR-025. El valor lo pone Gestión Humana con la factura.</p>
        <Opciones valor={aut.modo} onCambio={(v) => poner('modo', v)} opciones={[['app', 'Llenarlo y firmarlo aquí', 'Se llena solo con tus datos'], ['subido', 'Ya lo tengo firmado', 'Subir foto o PDF del formato']]} />
      </section>
      {aut.modo === 'app' && (
        <>
          <section className="f-tarjeta">
            <h3>Tu autorización (FOR-025)</h3>
            <p className="f-ayuda" style={{ marginTop: -6 }}>Es el mismo formato en papel, ya lleno con tus datos. Léelo completo antes de firmar.</p>
            <HojaFor025 persona={persona} cargo={cargo} items={items} aut={aut} />
          </section>
          {/* Todo lo que escribe en el formato va en MAYÚSCULAS, como el resto de sus datos */}
          <section className="f-tarjeta">
            <Campo etiqueta="Cédula expedida en (opcional)"><input value={aut.expedida || ''} maxLength={40} onChange={(e) => poner('expedida', e.target.value.toUpperCase())} placeholder="Ej. CALI" /></Campo>
            <Campo etiqueta="Ciudad donde firmas"><input value={aut.ciudad || ''} maxLength={40} onChange={(e) => poner('ciudad', e.target.value.toUpperCase())} placeholder="Ej. CALI" /></Campo>
            {/* En computador (mouse, sin pantalla táctil) la firma queda fea: se recomienda el celular */}
            {enComputador && <p className="f-aviso">Desde el computador es difícil firmar con el mouse. Mejor abre este mismo link en tu celular y firma con el dedo, o elige arriba “Ya lo tengo firmado”.</p>}
            <Campo etiqueta="Tu firma" ayuda="Al firmar aceptas la autorización de descuento de arriba."><Firma onCambio={(b) => poner('firma', b)} /></Campo>
          </section>
        </>
      )}
      {aut.modo === 'subido' && (
        <Fotos titulo="Formato firmado (FOR-025)" ayuda="Foto clara de toda la hoja, o el PDF." lista={aut.archivos || []} setLista={(l) => poner('archivos', l)} prefijo="autorizacion" aceptaPdf max={2} obligatorio />
      )}
    </>
  );
}

const faltaAutorizacion = (aut) => (!aut.modo ? 'Elige cómo vas a mandar la autorización.'
  : aut.modo === 'app' ? (!String(aut.ciudad || '').trim() ? 'Escribe la ciudad donde firmas.' : !aut.firma ? 'Falta tu firma.' : '')
  : !(aut.archivos || []).length ? 'Sube la foto o el PDF del formato firmado.' : '');

/* ---------- 7. Novedad de un paquete (lo llena la sede) ---------- */

/* ---------- 6b. Actualizar mis tallas (reemplaza la encuesta DOTACIÓN de Forms) ----------
   El colaborador dice su talla de cada tipo de prenda de su uniforme. El panel las guarda
   en Personas/<cédula>.json igual que las de la encuesta, y con eso arma el pedido de la ronda. */

/** Los 5 tipos de talla que guarda el panel (los mismos de la encuesta de Forms). */
const TIPOS_TALLA_PERSONA = [
  ['superior', 'Superior', 'camisa, camibuso, blusa'],
  ['inferior', 'Inferior', 'jean, pantalón'],
  ['calzado', 'Calzado', 'botas, zapatos'],
  ['overol', 'Overol', ''],
  ['saco', 'Saco', ''],
];

/** A qué tipo de talla va una prenda (la misma regla del panel al armar la ronda). '' = talla única. */
function tipoTallaPersona(prenda) {
  if (prenda.tipoTalla === 'UNICA') return '';
  if (prenda.tipoTalla === 'JEAN') return 'inferior';
  if (prenda.tipoTalla === 'BOTAS') return 'calzado';
  if (/OVEROL/i.test(prenda.nombreErp)) return 'overol';
  if (/SACO/i.test(prenda.nombreErp)) return 'saco';
  return 'superior';
}

/**
 * Los tipos de talla que se le preguntan y sus opciones: los de su uniforme (cargo y género).
 * Si el cargo no tiene uniforme definido, se preguntan superior, inferior y calzado con todas las tallas.
 */
function tallasAPreguntar(persona) {
  const porTipo = new Map();
  const sumar = (tipo, lista) => { if (!porTipo.has(tipo)) porTipo.set(tipo, new Set()); lista.forEach((t) => porTipo.get(tipo).add(t)); };
  uniformeDelCargo(persona).forEach(({ prenda, tallas }) => { const tipo = tipoTallaPersona(prenda); if (tipo) sumar(tipo, tallas); });
  const sinUniforme = !porTipo.size;
  if (sinUniforme) {
    (CAT.prendas || []).filter((p) => p.activa).forEach((p) => {
      const tipo = tipoTallaPersona(p);
      if (['superior', 'inferior', 'calzado'].includes(tipo)) sumar(tipo, tallasDe(p.cod));
    });
  }
  // Obligatorios: los tipos que llevan TODAS las variantes del uniforme del cargo (cada sección o sede
  // con reglas propias es una variante). Los que solo llevan algunas secciones (ej. overol en carnes)
  // quedan opcionales, porque el link no pregunta la sección.
  const variantes = new Map();
  (idx.reglasPorCargo.get(idNorm(persona.idCargo)) || []).filter((r) => !r.genero || !persona.genero || r.genero === persona.genero).forEach((r) => {
    const pr = idx.porCod.get(r.cod);
    const tipo = pr && pr.activa ? tipoTallaPersona(pr) : '';
    const clave = `${r.ambito}|${r.idAmbito || ''}`;
    if (!variantes.has(clave)) variantes.set(clave, new Set());
    if (tipo) variantes.get(clave).add(tipo);
  });
  const fijos = new Set([...porTipo.keys()].filter((k) => [...variantes.values()].every((v) => v.has(k))));
  return { sinUniforme, tipos: TIPOS_TALLA_PERSONA.filter(([k]) => porTipo.has(k)).map(([k, titulo, ayuda]) => ({ k, titulo, ayuda, opcional: !sinUniforme && !fijos.has(k), tallas: [...porTipo.get(k)].sort(compararTallas) })) };
}

/** Qué falta en las tallas. */
function faltaTallas(persona, t) {
  const { tipos } = tallasAPreguntar(persona);
  for (const { k, titulo, opcional } of tipos) if (!opcional && !(t.tallas || {})[k]) return `Elige tu talla de ${titulo.toLowerCase()}.`;
  if (!tipos.some(({ k }) => (t.tallas || {})[k])) return 'Elige al menos una talla.';
  if (persona.genero === 'F' && !t.embarazo) return 'Responde si estás en embarazo.';
  return '';
}

function PasoTallas({ persona, t, setT }) {
  const { sinUniforme, tipos } = tallasAPreguntar(persona);
  // Tocar la talla elegida otra vez la quita (sirve para las opcionales)
  const ponerTalla = (k, v) => setT({ ...t, tallas: { ...(t.tallas || {}), [k]: (t.tallas || {})[k] === v ? '' : v } });
  return (
    <>
      <section className="f-tarjeta">
        <h3>Tus tallas</h3>
        <p className="f-ayuda" style={{ marginTop: -6 }}>Elige la talla que usas de cada prenda de tu uniforme. Con esto se pide tu dotación.</p>
        {sinUniforme && <p className="f-aviso">Tu cargo todavía no tiene uniforme definido. Igual deja tus tallas: Gestión Humana las guarda.</p>}
        {tipos.map(({ k, titulo, ayuda, tallas, opcional }) => (
          <Campo key={k} etiqueta={opcional ? `${titulo} (solo si tu uniforme lo lleva)` : titulo} ayuda={ayuda}>
            <div className="f-tallas">{tallas.map((x) => <button key={x} type="button" className={(t.tallas || {})[k] === x ? 'elegida' : ''} onClick={() => ponerTalla(k, x)}>{x}</button>)}</div>
          </Campo>
        ))}
      </section>
      {persona.genero === 'F' && (
        <section className="f-tarjeta">
          <h3>¿Estás en embarazo?</h3>
          <p className="f-ayuda" style={{ marginTop: -6 }}>Si es así, se pide dotación de maternidad.</p>
          <Opciones columnas={2} valor={t.embarazo} onCambio={(v) => setT({ ...t, embarazo: v })} opciones={[['SI', 'Sí'], ['NO', 'No']]} />
        </section>
      )}
      <section className="f-tarjeta"><Campo etiqueta="Observación (opcional)"><textarea rows={3} maxLength={400} value={t.observacion || ''} onChange={(e) => setT({ ...t, observacion: e.target.value })} /></Campo></section>
    </>
  );
}

const TIPOS_NOVEDAD = [
  ['sobrante', 'Sobrante', 'Llegó una prenda de más'],
  ['faltante', 'Faltante en un paquete', 'A una persona le faltó una prenda (formato vs. físico)'],
  ['rotulo', 'El rótulo no coincide', 'Llegó otra talla, otro color o con defecto'],
  ['cargo', 'Cargo o sección incorrecta', 'Llegó la dotación de otro cargo'],
];
const PRENDAS_ACTIVAS = (CAT.prendas || []).filter((p) => p.activa).map((p) => [p.cod, `${p.nombre} · ${p.cod} · ${p.nombreErp}`]).sort((a, b) => a[1].localeCompare(b[1], 'es'));

function faltaNovedad(n) {
  if (!n.sede) return 'Elige la sede.';
  if (String(n.reporta || '').trim().length < 3) return 'Escribe quién reporta.';
  if (!n.tipo) return 'Elige qué pasó.';
  if (n.tipo !== 'cargo' && !n.cod) return 'Elige la prenda.';   // en error de cargo no se pide la prenda
  if (n.tipo !== 'cargo' && !n.talla) return 'Elige la talla.';
  if (n.tipo !== 'sobrante' && (soloDigitos(n.cedula).length < 5 || String(n.nombre || '').trim().length < 5)) return 'Escribe la cédula y el nombre del colaborador.';
  if (n.tipo === 'rotulo' && !n.error) return 'Elige el tipo de error.';
  if (n.tipo === 'rotulo' && n.error === 'Error de talla' && (!n.tallaLlego || !n.tallaReq)) return 'Elige la talla que llegó y la que se pedía.';
  if (n.tipo === 'rotulo' && n.error === 'Error de color' && (!n.colorLlego || !n.colorReq)) return 'Escribe el color que llegó y el que se pedía.';
  if (n.tipo === 'cargo' && (!n.cargoActual || !n.cargoVino)) return 'Escribe el cargo actual y el que vino en la dotación.';
  if (n.tipo === 'faltante' && !(n.fotos || []).length) return 'Sube la foto del formato de entrega firmado, con la prenda faltante marcada.';
  if (n.tipo === 'cargo' && !(n.fotos || []).length) return 'Sube la foto del formato.';
  if (n.tipo !== 'faltante' && !(n.fotos || []).length) return 'Sube al menos una foto.';
  return '';
}

function PasoNovedad({ nov, setNov }) {
  const poner = (k, v) => setNov({ ...nov, [k]: v });
  const prenda = nov.cod && idx.porCod.get(nov.cod);
  const tallas = prenda ? tallasDe(prenda.cod) : [];
  const colores = prenda ? [...new Set((idx.tallasPorCod.get(prenda.cod) || []).map((t) => t.color))] : [];
  const fotoTitulo = { sobrante: 'Foto del sobrante', faltante: 'Foto del formato de entrega firmado', rotulo: 'Fotos del rótulo y de la prenda', cargo: 'Foto del formato' }[nov.tipo];
  return (
    <>
      <section className="f-tarjeta">
        <h3>Sede que reporta</h3>
        <Campo etiqueta="Sede"><Buscador opciones={SEDES} valor={nov.sede} onCambio={(v) => poner('sede', v)} placeholder="Escribe la sede" /></Campo>
        <Campo etiqueta="Quién reporta"><input value={nov.reporta || ''} onChange={(e) => poner('reporta', e.target.value)} /></Campo>
      </section>
      <section className="f-tarjeta">
        <h3>¿Qué pasó?</h3>
        <Opciones valor={nov.tipo} onCambio={(v) => poner('tipo', v)} opciones={TIPOS_NOVEDAD} />
      </section>
      {/* La prenda no aplica en error de cargo (pedido de la gestora) */}
      {nov.tipo && nov.tipo !== 'cargo' && (
        <section className="f-tarjeta">
          <h3>La prenda</h3>
          <Campo etiqueta="Prenda (código o nombre)"><Buscador opciones={PRENDAS_ACTIVAS} valor={nov.cod} onCambio={(v) => setNov({ ...nov, cod: v, talla: '', color: '' })} placeholder="Ej. 29045 o camibuso" /></Campo>
          {prenda && colores.length > 1 && <Campo etiqueta={nov.tipo === 'rotulo' ? 'Color del rótulo' : 'Color'}><div className="f-tallas">{colores.map((c) => <button key={c} type="button" className={nov.color === c ? 'elegida' : ''} onClick={() => poner('color', c)}>{nombreColor(c)}</button>)}</div></Campo>}
          {prenda && <Campo etiqueta={nov.tipo === 'rotulo' ? 'Talla del rótulo' : 'Talla'}><div className="f-tallas">{tallas.map((t) => <button key={t} type="button" className={nov.talla === t ? 'elegida' : ''} onClick={() => poner('talla', t)}>{t}</button>)}</div></Campo>}
          {nov.tipo === 'sobrante' && <Campo etiqueta="Cantidad"><div className="f-cantidad"><button type="button" disabled={(nov.cantidad || 1) <= 1} onClick={() => poner('cantidad', (nov.cantidad || 1) - 1)}>−</button><strong>{nov.cantidad || 1}</strong><button type="button" onClick={() => poner('cantidad', (nov.cantidad || 1) + 1)}>+</button></div></Campo>}
        </section>
      )}
      {/* En rótulo, el error va justo después de la prenda: qué no coincide en el rótulo */}
      {nov.tipo === 'rotulo' && (
        <section className="f-tarjeta">
          <h3>¿Qué no coincide en el rótulo?</h3>
          <Opciones columnas={3} valor={nov.error} onCambio={(v) => poner('error', v)} opciones={[['Error de talla', 'Talla'], ['Error de color', 'Color'], ['Calidad', 'Calidad']]} />
          {nov.error === 'Error de talla' && <div className="f-dos">
            <Campo etiqueta="Talla que llegó"><select value={nov.tallaLlego || ''} onChange={(e) => poner('tallaLlego', e.target.value)}><option value="">—</option>{tallas.map((t) => <option key={t}>{t}</option>)}</select></Campo>
            <Campo etiqueta="Talla que se pedía"><select value={nov.tallaReq || ''} onChange={(e) => poner('tallaReq', e.target.value)}><option value="">—</option>{tallas.map((t) => <option key={t}>{t}</option>)}</select></Campo>
          </div>}
          {nov.error === 'Error de color' && <div className="f-dos">
            <Campo etiqueta="Color que llegó"><input value={nov.colorLlego || ''} onChange={(e) => poner('colorLlego', e.target.value)} placeholder="Ej. Gris" /></Campo>
            <Campo etiqueta="Color que se pedía"><input value={nov.colorReq || ''} onChange={(e) => poner('colorReq', e.target.value)} placeholder="Ej. Blanco" /></Campo>
          </div>}
        </section>
      )}
      {nov.tipo && nov.tipo !== 'sobrante' && (
        <section className="f-tarjeta">
          <h3>El colaborador</h3>
          <Campo etiqueta="Cédula"><input inputMode="numeric" value={nov.cedula || ''} onChange={(e) => poner('cedula', soloDigitos(e.target.value))} maxLength={12} /></Campo>
          <Campo etiqueta="Nombre completo"><input value={nov.nombre || ''} onChange={(e) => poner('nombre', e.target.value.toUpperCase())} /></Campo>
        </section>
      )}
      {nov.tipo === 'cargo' && (
        <section className="f-tarjeta">
          <h3>Los cargos</h3>
          <Campo etiqueta="Cargo actual del colaborador"><input value={nov.cargoActual || ''} onChange={(e) => poner('cargoActual', e.target.value.toUpperCase())} /></Campo>
          <Campo etiqueta="Cargo que vino en la dotación"><input value={nov.cargoVino || ''} onChange={(e) => poner('cargoVino', e.target.value.toUpperCase())} /></Campo>
        </section>
      )}
      {nov.tipo && <Fotos titulo={fotoTitulo} obligatorio aceptaPdf={nov.tipo === 'faltante' || nov.tipo === 'cargo'} prefijo={nov.tipo === 'faltante' || nov.tipo === 'cargo' ? 'formato_entrega' : 'foto'}
                          ayuda={nov.tipo === 'faltante' ? 'El formato de entrega firmado por el colaborador, con la prenda que faltó marcada o resaltada.' : nov.tipo === 'cargo' ? 'El formato de entrega donde se vea el cargo que vino en la dotación.' : 'Que se vea bien el rótulo y la prenda.'}
                          lista={nov.fotos || []} setLista={(l) => poner('fotos', l)} />}
      {nov.tipo && <section className="f-tarjeta"><Campo etiqueta="Observación (opcional)"><textarea rows={3} maxLength={400} value={nov.observacion || ''} onChange={(e) => poner('observacion', e.target.value)} /></Campo></section>}
    </>
  );
}

/* ---------- 8. Envío: arma el .zip ---------- */

/**
 * Arma el .json con el formato que espera el panel y el .zip con los archivos.
 * Devuelve { zip: Blob, nombre }.
 */
async function armarEnvio(tramite, s) {
  const zip = new JSZip();
  const adjuntos = [];
  const meter = (lista) => (lista || []).forEach((f) => { zip.file(f.nombre, f.blob); adjuntos.push(f.nombre); });
  const enviado = new Date().toISOString();
  const marca = enviado.slice(0, 16).replace(/[-:T]/g, '');
  let j; let nombre;
  if (tramite === 'novedad') {
    // En error de cargo no va prenda (si alcanzó a elegir una antes de cambiar el tipo, no se manda)
    const n = s.novedad.tipo === 'cargo' ? { ...s.novedad, cod: '', color: '', talla: '' } : s.novedad;
    const p = idx.porCod.get(n.cod);
    meter(n.fotos);
    j = {
      version: 1, tipo: 'novedad', novedad: n.tipo, enviado, sede: CAT.sedes[n.sede], reporta: n.reporta.trim(),
      prenda: { codigo: n.cod, nombre: p ? p.nombreErp : '' }, color: n.color ? nombreColor(n.color) : '', talla: n.talla || '', cantidad: n.cantidad || 1,
      colaborador: n.tipo === 'sobrante' ? null : { cedula: soloDigitos(n.cedula), nombre: n.nombre.trim() },
      detalle: { error: n.error || (n.tipo === 'faltante' ? 'Faltante en paquete personal' : ''), tallaLlego: n.tallaLlego || '', tallaReq: n.tallaReq || '', colorLlego: n.colorLlego || '', colorReq: n.colorReq || '',
        cargoActual: n.cargoActual || '', cargoVino: n.cargoVino || '', observacion: (n.observacion || '').trim() },
      adjuntos,
    };
    nombre = `NOVEDAD_${(CAT.sedes[n.sede] || 'SEDE').replace(/\W+/g, '_')}_${marca}.zip`;
  } else if (tramite === 'tallas') {
    // Solo el .json: no lleva fotos. Se mandan solo los tipos que se le preguntaron.
    const p = s.persona;
    const tipos = tallasAPreguntar(p).tipos.map((x) => x.k);
    j = {
      version: 1, tipo: 'tallas', enviado,
      persona: { cedula: soloDigitos(p.cedula), nombre: p.nombre.trim(), genero: p.genero, ingreso: ingresoDe(p),
        idCargo: p.idCargo, cargo: CAT.cargos[p.idCargo], idSede: p.idSede, sede: CAT.sedes[p.idSede] },
      tallas: Object.fromEntries(tipos.filter((k) => s.tallas.tallas[k]).map((k) => [k, s.tallas.tallas[k]])),
      requiereMaterna: p.genero === 'F' && s.tallas.embarazo === 'SI',
      observacion: (s.tallas.observacion || '').trim(),
      adjuntos,
    };
    nombre = `TALLAS_${soloDigitos(p.cedula)}_${marca}.zip`;
  } else {
    const p = s.persona;
    meter(s.fotos);
    const datos = { observacion: (s.extra.observacion || '').trim() };
    if (tramite === 'sst_sga') { datos.area = p.area; datos.solicita = p.solicita.trim(); datos.recibioAntes = s.extra.recibioAntes; }
    if (tramite === 'compra') {
      if (s.aut.modo === 'app') {
        zip.file('firma_for025.png', s.aut.firma); adjuntos.push('firma_for025.png');
        datos.for025 = { modo: 'app', nombre: p.nombre.trim(), cedula: soloDigitos(p.cedula), expedida: (s.aut.expedida || '').trim(), cargo: CAT.cargos[p.idCargo],
          concepto: conceptoCompra(s.items), ciudad: s.aut.ciudad.trim(), fecha: hoyISO(), firma: 'firma_for025.png', aceptado: enviado };
      } else { meter(s.aut.archivos); datos.for025 = { modo: 'subido' }; }
    }
    j = {
      version: 1, tipo: 'solicitud', proceso: tramite, enviado,
      subtipo: tramite === 'compra' ? 'Compra' : tramite === 'cambio' ? s.extra.subtipo : p.area,
      persona: { cedula: soloDigitos(p.cedula), nombre: p.nombre.trim(), correo: p.correo.trim(), genero: p.genero, ...(ingresoDe(p) ? { ingreso: ingresoDe(p) } : {}),
        idCargo: p.idCargo, cargo: CAT.cargos[p.idCargo], idSede: p.idSede, sede: CAT.sedes[p.idSede], idCcosto: p.idCcosto, ccosto: CAT.ccostos[p.idCcosto] },
      items: s.items.map((it) => ({ prenda: it.prenda, cod: it.cod, color: it.color, talla: it.talla, cant: it.cant, ...(it.tallaActual ? { tallaActual: it.tallaActual } : {}) })),
      datos, adjuntos,
    };
    nombre = `${tramite.toUpperCase()}_${soloDigitos(p.cedula)}_${marca}.zip`;
  }
  zip.file('solicitud.json', JSON.stringify(j, null, 2));
  return { zip: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), nombre, json: j };
}

/** Descarga un archivo en el celular o el PC. */
function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function Resumen({ tramite, s }) {
  if (tramite === 'novedad') {
    // En error de cargo no va prenda (si alcanzó a elegir una antes de cambiar el tipo, no se manda)
    const n = s.novedad.tipo === 'cargo' ? { ...s.novedad, cod: '', color: '', talla: '' } : s.novedad;
    const p = idx.porCod.get(n.cod);
    return (
      <section className="f-tarjeta">
        <h3>Revisa antes de enviar</h3>
        <dl className="f-resumen">
          <dt>Sede</dt><dd>{CAT.sedes[n.sede]} · {n.reporta}</dd>
          <dt>Qué pasó</dt><dd>{TIPOS_NOVEDAD.find((t) => t[0] === n.tipo)[1]}{n.error ? ` · ${n.error}` : ''}</dd>
          {n.tipo === 'cargo' ? <><dt>Cargos</dt><dd>Actual: {n.cargoActual} · Vino: {n.cargoVino}</dd></> : <><dt>Prenda</dt><dd>{p ? `${p.nombre} (${p.cod})` : ''}{n.talla ? ` · talla ${n.talla}` : ''}{n.color ? ` · ${nombreColor(n.color)}` : ''}</dd></>}
          {n.tipo !== 'sobrante' && <><dt>Colaborador</dt><dd>{n.nombre} · C.C. {n.cedula}</dd></>}
          <dt>Adjuntos</dt><dd>{(n.fotos || []).length}</dd>
        </dl>
      </section>
    );
  }
  const p = s.persona;
  if (tramite === 'tallas') {
    const tipos = tallasAPreguntar(p).tipos;
    return (
      <section className="f-tarjeta">
        <h3>Revisa antes de enviar</h3>
        <dl className="f-resumen">
          <dt>Colaborador</dt><dd>{p.nombre} · C.C. {p.cedula}</dd>
          <dt>Cargo y sede</dt><dd>{bonito(CAT.cargos[p.idCargo])} · {CAT.sedes[p.idSede]}</dd>
          <dt>Ingreso</dt><dd>{ingresoTexto(p)}</dd>
          <dt>Tallas</dt><dd>{tipos.filter(({ k }) => s.tallas.tallas[k]).map(({ k, titulo }) => `${titulo} ${s.tallas.tallas[k]}`).join(' · ')}</dd>
          {p.genero === 'F' && <><dt>Embarazo</dt><dd>{s.tallas.embarazo === 'SI' ? 'Sí' : 'No'}</dd></>}
        </dl>
      </section>
    );
  }
  return (
    <section className="f-tarjeta">
      <h3>Revisa antes de enviar</h3>
      <dl className="f-resumen">
        <dt>Trámite</dt><dd>{CF.tramites[tramite].titulo}{s.extra.subtipo ? ` · ${s.extra.subtipo}` : ''}{p.area ? ` · ${p.area}` : ''}</dd>
        <dt>Colaborador</dt><dd>{p.nombre} · C.C. {p.cedula}</dd>
        <dt>Cargo y sede</dt><dd>{bonito(CAT.cargos[p.idCargo])} · {CAT.sedes[p.idSede]}</dd>
        {PIDE_INGRESO[tramite] && <><dt>Ingreso</dt><dd>{ingresoTexto(p)}</dd></>}
        <dt>Correo</dt><dd>{p.correo}</dd>
        <dt>Prendas</dt><dd>{s.items.map((it) => `${it.cant} ${it.nombre}${it.talla !== 'U' ? ` talla ${it.talla}` : ''}${it.tallaActual ? ` (tiene ${it.tallaActual})` : ''}`).join(', ')}</dd>
        {tramite === 'compra' && <><dt>Autorización</dt><dd>{s.aut.modo === 'app' ? 'Firmada aquí' : 'Subida firmada'}</dd></>}
        <dt>Fotos</dt><dd>{(s.fotos || []).length}</dd>
      </dl>
    </section>
  );
}

/* ---------- 9. App principal ---------- */

const NUEVO = () => ({ persona: {}, items: [], extra: {}, fotos: [], aut: {}, novedad: {}, tallas: {} });

/** Los pasos de cada trámite, en orden. Cada uno dice qué le falta para seguir. */
function pasosDe(tramite, s) {
  if (tramite === 'novedad') return [
    { id: 'novedad', titulo: 'La novedad', falta: () => faltaNovedad(s.novedad) },
    { id: 'enviar', titulo: 'Enviar' },
  ];
  if (tramite === 'tallas') return [
    { id: 'persona', titulo: 'Tus datos', falta: () => Object.values(faltaPersona(s.persona, tramite))[0] || '' },
    { id: 'tallas', titulo: 'Tus tallas', falta: () => faltaTallas(s.persona, s.tallas) },
    { id: 'enviar', titulo: 'Enviar' },
  ];
  const lista = [
    { id: 'persona', titulo: 'El colaborador', falta: () => Object.values(faltaPersona(s.persona, tramite))[0] || '' },
    { id: 'prendas', titulo: 'Las prendas', falta: () => faltaPrendas(tramite, s.items, s.extra) },
  ];
  if (tramite === 'cambio' || (tramite === 'sst_sga' && s.extra.recibioAntes === 'SI')) {
    lista.push({ id: 'fotos', titulo: 'Fotos', falta: () => (!s.fotos.length ? 'Sube al menos una foto.' : '') });
  }
  if (tramite === 'compra') lista.push({ id: 'autorizacion', titulo: 'Autorización', falta: () => faltaAutorizacion(s.aut) });
  lista.push({ id: 'enviar', titulo: 'Enviar' });
  return lista;
}

function App() {
  const [tramite, setTramite] = useState(null);
  const [paso, setPaso] = useState(0);
  const [s, setS] = useState(NUEVO());
  const [errores, setErrores] = useState(false);
  const [envio, setEnvio] = useState(null);       // { nombre, zip } cuando ya se armó
  const [armando, setArmando] = useState(false);
  const pasos = tramite ? pasosDe(tramite, s) : [];
  const actual = pasos[paso];
  const poner = (k) => (v) => setS((x) => ({ ...x, [k]: v }));
  useEffect(() => { window.scrollTo(0, 0); }, [paso, tramite]);
  // Avisa antes de cerrar la página si hay algo llenado y no se ha enviado
  useEffect(() => {
    const aviso = (e) => { if (tramite && !envio) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', aviso); return () => window.removeEventListener('beforeunload', aviso);
  }, [tramite, envio]);

  function siguiente() {
    const falta = actual.falta && actual.falta();
    if (falta) { setErrores(true); return; }
    setErrores(false); setPaso(paso + 1);
  }
  async function enviar() {
    setArmando(true);
    try { const e = await armarEnvio(tramite, s); setEnvio(e); descargar(e.zip, e.nombre); }
    finally { setArmando(false); }
  }
  function otra() { setTramite(null); setPaso(0); setS(NUEVO()); setEnvio(null); setErrores(false); }

  if (!tramite) {
    return (
      <main className="f-app">
        {/* Encabezado: logo con fondo transparente (LOGO_CANAVERAL); el de LOGO_FORMATO trae fondo blanco y en modo oscuro salía como un bloque blanco */}
        <header className="f-cabeza"><img src={window.LOGO_CANAVERAL || window.LOGO_FORMATO} alt="Supertiendas Cañaveral" /><h1>Solicitudes de dotación</h1><p>¿Qué necesitas hacer?</p></header>
        <div className="f-tramites">
          {Object.entries(CF.tramites).filter(([, t]) => t.visible).map(([id, t]) => (
            <button key={id} type="button" className="f-tramite" onClick={() => setTramite(id)}>
              <strong>{t.titulo}</strong><span>{t.texto}</span><small>{t.quien}</small>
            </button>
          ))}
        </div>
        <p className="f-pie">Gestión Humana · Supertiendas Cañaveral S.A.S.</p>
      </main>
    );
  }

  const falta = errores && actual.falta ? actual.falta() : '';
  return (
    <main className="f-app">
      <header className="f-barra">
        <button type="button" className="f-boton-texto" onClick={() => (paso === 0 || envio ? otra() : (setPaso(paso - 1), setErrores(false)))}>← {paso === 0 || envio ? 'Inicio' : 'Atrás'}</button>
        <span>{CF.tramites[tramite].titulo}</span>
      </header>
      <ol className="f-pasos" aria-label="Pasos">{pasos.map((p, i) => <li key={p.id} className={i === paso ? 'actual' : i < paso ? 'hecho' : ''}>{p.titulo}</li>)}</ol>

      {actual.id === 'persona' && <PasoPersona tramite={tramite} persona={s.persona} setPersona={poner('persona')} mostrarErrores={errores} />}
      {actual.id === 'prendas' && <PasoPrendas tramite={tramite} persona={s.persona} items={s.items} setItems={poner('items')} extra={s.extra} setExtra={poner('extra')} />}
      {actual.id === 'fotos' && <Fotos titulo={tramite === 'cambio' ? (s.extra.subtipo === 'Deterioro' ? 'Foto de la prenda dañada' : 'Foto de la etiqueta de la talla') : 'Foto de la dotación que tiene'} obligatorio
                                       ayuda="Tómala con buena luz." lista={s.fotos} setLista={poner('fotos')} prefijo="foto" />}
      {actual.id === 'autorizacion' && <PasoAutorizacion persona={s.persona} items={s.items} aut={s.aut} setAut={poner('aut')} />}
      {actual.id === 'tallas' && <PasoTallas persona={s.persona} t={s.tallas} setT={poner('tallas')} />}
      {actual.id === 'novedad' && <PasoNovedad nov={s.novedad} setNov={poner('novedad')} />}
      {actual.id === 'enviar' && !envio && (
        <>
          <Resumen tramite={tramite} s={s} />
          <section className="f-tarjeta">
            <h3>Cómo se envía</h3>
            <ol className="f-instrucciones"><li>Toca <strong>“Descargar archivo”</strong>: se guarda un .zip en tu celular.</li><li>Toca <strong>“Subir a Gestión Humana”</strong> y elige ese archivo.</li></ol>
          </section>
        </>
      )}
      {envio && (
        <section className="f-tarjeta f-listo">
          <h3>1. Archivo descargado ✓</h3>
          <p>Quedó en tus descargas como <strong>{envio.nombre}</strong>.</p>
          <h3>2. Súbelo a Gestión Humana</h3>
          {CF.enlaceSubida
            ? <a className="f-boton f-principal" href={CF.enlaceSubida} target="_blank" rel="noopener noreferrer">Subir a Gestión Humana</a>
            : <p className="f-aviso">Falta configurar el link de subida (CONFIG_FORMULARIO.enlaceSubida). Por ahora envía el archivo a Gestión Humana.</p>}
          <p className="f-ayuda">En esa página toca “Seleccionar archivos”, busca {envio.nombre} en Descargas y espera a que diga que se subió. Si no se descargó, <button type="button" className="f-boton-texto" onClick={() => descargar(envio.zip, envio.nombre)}>descárgalo otra vez</button>.</p>
          <button type="button" className="f-boton" onClick={otra}>Hacer otra solicitud</button>
        </section>
      )}

      {falta && <p className="f-falta" role="alert">{falta}</p>}
      {!envio && (
        <div className="f-acciones">
          {actual.id === 'enviar'
            ? <button type="button" className="f-boton f-principal" disabled={armando} onClick={enviar}>{armando ? 'Preparando…' : 'Descargar archivo'}</button>
            : <button type="button" className="f-boton f-principal" onClick={siguiente}>Siguiente</button>}
        </div>
      )}
    </main>
  );
}

ReactDOM.createRoot(document.getElementById('raiz')).render(<App />);
