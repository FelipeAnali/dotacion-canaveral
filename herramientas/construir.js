/**
 * Arma panel-dotacion.html (un solo archivo) a partir de las piezas de src/:
 *   src/estilo_base.css   estilo iPhone del panel de Gestión Humana (sin cambios)
 *   src/estilo_extra.css  lo propio de dotación (etiquetas de proceso, tablas, formato)
 *   src/config.js         CONFIGURACIÓN (carpetas, estados, motivos, correos)
 *   src/logo.html         logo de Cañaveral en base64
 *   src/panel.jsx         el código del panel (React con JSX) → se compila aquí
 *
 * React va DENTRO del archivo (no desde internet): así abre igual en la vista
 * previa, sin conexión y en GitHub Pages.
 *
 * Uso:   npm install        (solo la primera vez)
 *        npm run construir
 */
const fs = require('fs');
const path = require('path');
const Babel = require('@babel/standalone');

const raiz = path.join(__dirname, '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');

// 1. Compilar el JSX a JavaScript normal (mismos navegadores mínimos que la app de hojas de vida)
// El código del catálogo vive aparte (src/catalogo.jsx) y se inserta en su marcador
const fuente = leer('src/panel.jsx')
  .replace('/* @@CATALOGO@@ (aquí se inserta src/catalogo.jsx al construir) */', () => `${leer('src/comun.js')}\n${leer('src/catalogo.jsx')}`)
  .replace('/* @@PERSONAS@@ (aquí se inserta src/personas.jsx al construir) */', () => leer('src/personas.jsx'))
  .replace('/* @@ENTREGA@@ (aquí se inserta src/entrega.jsx al construir) */', () => leer('src/entrega.jsx'))
  .replace('/* @@AJUSTES@@ (aquí se inserta src/ajustes.jsx al construir) */', () => leer('src/ajustes.jsx'))
  .replace('/* @@DOCUMENTOS@@ (aquí se inserta src/documentos.jsx al construir) */', () => leer('src/documentos.jsx'))
  .replace('/* @@NOVEDADES@@ (aquí se inserta src/novedades.jsx al construir) */', () => leer('src/novedades.jsx'))
  .replace('/* @@FACTURAS@@ (aquí se inserta src/facturas.jsx al construir) */', () => leer('src/facturas.jsx'));
const { code } = Babel.transform(fuente, {
  filename: 'panel.jsx',
  presets: [['react', { runtime: 'classic' }], ['env', { targets: { chrome: '86', edge: '86' }, modules: false }]],
  comments: true,
});

// 2. React y ReactDOM de producción, desde node_modules
const react = fs.readFileSync(path.join(raiz, 'node_modules/react/umd/react.production.min.js'), 'utf8');
const reactDom = fs.readFileSync(path.join(raiz, 'node_modules/react-dom/umd/react-dom.production.min.js'), 'utf8');

// SheetJS (solo lectura de Excel en el navegador: cargar catálogo y reporte del ERP)
const sheetjs = fs.readFileSync(path.join(raiz, 'node_modules/xlsx/dist/xlsx.mini.min.js'), 'utf8');
// Catálogo real para la carpeta de ejemplo (prendas, tallas y reglas: sin datos de personas)
const catalogoEjemplo = leer('src/datos/catalogo_ejemplo.json');
const existenciasEjemplo = leer('src/datos/existencias_ejemplo.json');

// Letras incluidas en el archivo (no dependen de internet ni de lo que tenga instalado el PC):
//   Nunito → títulos y números (marca Cañaveral) · Inter → texto en Windows (en Mac/iPhone se usa la del sistema)
const fuente64 = (r) => fs.readFileSync(path.join(raiz, 'node_modules', r)).toString('base64');
const letras = `
  @font-face { font-family: 'Nunito'; font-style: normal; font-weight: 200 1000; font-display: swap;
    src: url(data:font/woff2;base64,${fuente64('@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2')}) format('woff2'); }
  @font-face { font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap;
    src: url(data:font/woff2;base64,${fuente64('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')}) format('woff2'); }`;

// 3. Estilo: el base trae sus propias etiquetas <style>; se quitan para unir los dos
const estiloBase = leer('src/estilo_base.css').replace(/^\s*<style>\s*/, '').replace(/\s*<\/style>\s*$/, '');
const sinCierre = (t) => t.replace(/<\/script/gi, '<\\/script');

/** Lee un archivo de node_modules (librerías que van dentro del HTML). */
const leerModulo = (r) => fs.readFileSync(path.join(raiz, 'node_modules', r), 'utf8');

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<!--
  PANEL DE DOTACIÓN — Supertiendas Cañaveral S.A.S.
  Archivo GENERADO con "npm run construir". No se edita aquí: el código fuente
  documentado está en src/panel.jsx y la configuración en src/config.js.
-->
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#F3F6EF" />
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#08200F" />
<title>Panel de dotación · Cañaveral</title>
<!-- Nunito: tipografía corporativa (Manual de Marca) para los títulos; si no hay internet usa la del sistema -->
<style>
${letras}
${estiloBase}
${leer('src/estilo_extra.css')}
</style>
</head>
<body>
<div id="raiz"></div>

<!-- ===== CONFIGURACIÓN (src/config.js) ===== -->
<script>
${sinCierre(leer('src/config.js'))}
</script>

<!-- LOGO de Cañaveral (imagen en texto base64, para no depender de internet) -->
${leer('src/logo.html').trim()}

<!-- Catálogo real para la carpeta de ejemplo -->
<script>window.CATALOGO_EJEMPLO = ${sinCierre(catalogoEjemplo)};
window.EXISTENCIAS_EJEMPLO = ${sinCierre(existenciasEjemplo)};
// Logo verde de Cañaveral para el formato SC-ERP-GHU-FOR-020 (src/datos/logo_canaveral.png)
window.LOGO_FORMATO = 'data:image/png;base64,${fs.readFileSync(path.join(raiz, 'src/datos/logo_canaveral.png')).toString('base64')}';
// Sello "PROCESOS · APROBADO" del formato FOR-025 original (src/datos/sello_for025.png), va abajo a la derecha
window.SELLO_FOR025 = 'data:image/png;base64,${fs.readFileSync(path.join(raiz, 'src/datos/sello_for025.png')).toString('base64')}';</script>

<!-- SheetJS: lee los Excel del ERP y escribe los que salen del panel (proveedores, plano SDO) -->
<script>${sinCierre(sheetjs)}</script>

<!-- PDF: pdf-lib escribe el monto en la autorización firmada (FOR-025);
     pdf.js lee el texto de la cuenta (número, cédula y total). El "worker" de pdf.js va como texto
     y se arranca desde ahí, para que todo siga en un solo archivo sin internet. -->
<script>${sinCierre(leerModulo('pdf-lib/dist/pdf-lib.min.js'))}</script>
<!-- JSZip: abre los .zip que manda el formulario de solicitud (datos + fotos en un solo archivo) -->
<script>${sinCierre(leerModulo('jszip/dist/jszip.min.js'))}</script>
<script>${sinCierre(leerModulo('pdfjs-dist/legacy/build/pdf.min.js'))}</script>
<script type="text/plain" id="pdfjs-worker">${sinCierre(leerModulo('pdfjs-dist/legacy/build/pdf.worker.min.js'))}</script>

<!-- React 18 (producción), incluido en el archivo -->
<script>${sinCierre(react)}</script>
<script>${sinCierre(reactDom)}</script>

<!-- ===== CÓDIGO DEL PANEL (generado desde src/panel.jsx: NO EDITAR AQUÍ) ===== -->
<script>
${sinCierre(code)}
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(raiz, 'panel-dotacion.html'), html);
console.log(`Listo: panel-dotacion.html (${(html.length / 1024).toFixed(0)} KB)`);


/* ==========================================================================
   FORMULARIO DE SOLICITUD (formulario/index.html, para GitHub Pages)
   Lleva: configuración, catálogo (también en catalogo_formulario.js, que se
   puede reemplazar sin construir de nuevo), logo, letras, React, JSZip y el
   código de src/comun.js + src/app.jsx.
   ========================================================================== */
const carpetaFormulario = path.join(raiz, 'formulario');
fs.mkdirSync(carpetaFormulario, { recursive: true });
// Del catálogo solo lo que necesita el formulario (sin existencias ni bitácora)
const catCompleto = JSON.parse(leer('src/datos/catalogo_ejemplo.json'));
const catFormulario = { version: 1, generado: new Date().toISOString(), prendas: catCompleto.prendas, tallas: catCompleto.tallas, reglas: catCompleto.reglas,
  cargos: catCompleto.cargos, sedes: catCompleto.sedes, ccostos: catCompleto.ccostos, colores: catCompleto.colores, fotos: {} };
// catalogo_formulario.js: si el que está fue EXPORTADO DESDE EL PANEL (catálogo real de la gestora,
// Catálogo → "Para el formulario"), NO se pisa con el de ejemplo. Solo se escribe si no existe o si lo
// generó este mismo construir.js. El exportado se reconoce por su primera línea ("Exportado desde el panel").
const rutaCatFormulario = path.join(carpetaFormulario, 'catalogo_formulario.js');
const catExistente = fs.existsSync(rutaCatFormulario) ? fs.readFileSync(rutaCatFormulario, 'utf8').split('\n')[0] : '';
if (catExistente.includes('Exportado desde el panel')) {
  console.log('Aviso: formulario/catalogo_formulario.js fue exportado desde el panel; se deja como está (no se usa el de ejemplo).');
} else {
  fs.writeFileSync(rutaCatFormulario,
    `// Catálogo para el formulario de solicitud. Se exporta desde el panel (Catálogo → "Para el formulario").\nwindow.CATALOGO_FORMULARIO = ${JSON.stringify(catFormulario)};\n`);
}
const { code: codigoApp } = Babel.transform(`${leer('src/comun.js')}\n${leer('src/app.jsx')}`, { filename: 'app.jsx', presets: [['react', { runtime: 'classic' }], ['env', { targets: { safari: '13', chrome: '76' }, modules: false }]] });
const htmlFormulario = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<!-- FORMULARIO DE SOLICITUD DE DOTACIÓN — Supertiendas Cañaveral S.A.S.
     Archivo GENERADO con "npm run construir" desde src/app.jsx. No se edita aquí. -->
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<meta name="theme-color" content="#1C5A2A" />
<title>Solicitudes de dotación · Cañaveral</title>
<style>
${letras}
${leer('src/estilo_formulario.css')}
</style>
</head>
<body>
<div id="raiz"></div>
<!-- Logo de Cañaveral con fondo transparente (el mismo del panel), para el encabezado del formulario -->
${leer('src/logo.html').trim()}
<script>${sinCierre(leer('src/config_formulario.js'))}</script>
<script>window.CATALOGO_EMBEBIDO = ${sinCierre(JSON.stringify(catFormulario))};
window.LOGO_FORMATO = 'data:image/png;base64,${fs.readFileSync(path.join(raiz, 'src/datos/logo_canaveral.png')).toString('base64')}';
// Sello "PROCESOS · APROBADO" del formato FOR-025 original (src/datos/sello_for025.png), va abajo a la derecha
window.SELLO_FOR025 = 'data:image/png;base64,${fs.readFileSync(path.join(raiz, 'src/datos/sello_for025.png')).toString('base64')}';</script>
<!-- Catálogo actualizado (si existe al lado de este archivo, manda sobre el que viene adentro) -->
<script src="catalogo_formulario.js" onerror="void 0"></script>
<script>${sinCierre(leerModulo('jszip/dist/jszip.min.js'))}</script>
<script>${sinCierre(react)}</script>
<script>${sinCierre(reactDom)}</script>
<script>
${sinCierre(codigoApp)}
</script>
</body>
</html>`;
fs.writeFileSync(path.join(carpetaFormulario, 'index.html'), htmlFormulario);
console.log(`Listo: formulario/index.html (${Math.round(htmlFormulario.length / 1024)} KB)`);
