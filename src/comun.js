/* ==========================================================================
   COMÚN: funciones del catálogo que usan el PANEL y el FORMULARIO de solicitud.
   Se insertan en los dos al construir (herramientas/construir.js), así las
   reglas de "qué le toca a cada quien" son exactamente las mismas en ambos.
   ========================================================================== */

/** Código de ítem siempre con 7 dígitos: 29129 → "0029129" (así cruza con el ERP). */
function codigoItem(c) {
  const s = String(c == null ? '' : c).trim().replace(/\.0$/, '');
  return /^\d+$/.test(s) ? s.padStart(7, '0') : s;
}

const txt = (v) => (v == null ? '' : String(v).trim());

/**
 * Código de cargo, sede o centro de costo para COMPARAR: sin ceros a la izquierda.
 * En los Excel el mismo cargo aparece como "010", "10" o 10 (número); así todos quedan "10".
 */
const idNorm = (v) => { const s = txt(v); return /^\d+$/.test(s) ? String(Number(s)) : s; };

/** Índices para buscar rápido: prenda por código, tallas por código, reglas por código y por cargo. */
function indexarCatalogo(cat) {
  const porCod = new Map((cat.prendas || []).map((p) => [p.cod, p]));
  const tallasPorCod = new Map();
  (cat.tallas || []).forEach((t) => { if (!tallasPorCod.has(t.cod)) tallasPorCod.set(t.cod, []); tallasPorCod.get(t.cod).push(t); });
  const reglasPorCod = new Map(); const reglasPorCargo = new Map();
  (cat.reglas || []).forEach((r) => {
    if (!reglasPorCod.has(r.cod)) reglasPorCod.set(r.cod, []); reglasPorCod.get(r.cod).push(r);
    const c = idNorm(r.idCargo); // "010" y "10" son el mismo cargo
    if (!reglasPorCargo.has(c)) reglasPorCargo.set(c, []); reglasPorCargo.get(c).push(r);
  });
  return { porCod, tallasPorCod, reglasPorCod, reglasPorCargo };
}

/** Orden natural de tallas: XS, S, M, L, XL, 2XL… y luego los números de menor a mayor. */
const ORDEN_LETRAS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', 'XXL', '3XL', '4XL', '5XL', '6XL', 'U'];

function compararTallas(a, b) {
  const ia = ORDEN_LETRAS.indexOf(a); const ib = ORDEN_LETRAS.indexOf(b);
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0) return -1; if (ib >= 0) return 1;
  return (parseFloat(a) || 0) - (parseFloat(b) || 0) || String(a).localeCompare(String(b));
}

/**
 * Lo que le toca a un colaborador (lo que verá en el formulario).
 * Prioridad igual que Reporte_Dotacion: si su cargo tiene reglas de SEDE para su sede,
 * usa solo esas; si no, las de su CENTRO DE COSTO; si no, las GLOBALES. Además filtra por género.
 */
function prendasDelColaborador(cat, { idCargo, idSede, idCcosto, genero }) {
  const idx = indexarCatalogo(cat);
  // Los códigos se comparan sin ceros a la izquierda (idNorm): "010" = "10"
  const delCargo = (idx.reglasPorCargo.get(idNorm(idCargo)) || []).filter((r) => !r.genero || !genero || r.genero === genero);
  const deSede = idSede ? delCargo.filter((r) => r.ambito === 'SEDE' && idNorm(r.idAmbito) === idNorm(idSede)) : [];
  const deCc = idCcosto ? delCargo.filter((r) => r.ambito === 'CENTRO COSTO' && idNorm(r.idAmbito) === idNorm(idCcosto)) : [];
  const reglas = deSede.length ? deSede : deCc.length ? deCc : delCargo.filter((r) => r.ambito === 'GLOBAL');
  return reglas
    .map((r) => ({ regla: r, prenda: idx.porCod.get(r.cod), tallas: (idx.tallasPorCod.get(r.cod) || []).filter((t) => !r.color || t.color === r.color).map((t) => t.talla).sort(compararTallas) }))
    .filter((x) => x.prenda && x.prenda.activa);
}
