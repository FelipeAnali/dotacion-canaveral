# CLAUDE.md — Dotación Cañaveral (contexto para Claude Code)

## Quién y para qué
- Felipe Vanegas, Analista de Gestión Humana de **Supertiendas Cañaveral S.A.S.** (cadena de supermercados en Colombia, ~35 sedes, ~2.000 colaboradores).
- Este proyecto reemplaza el proceso de **dotación** (uniformes y EPP), que hoy usa 5 Microsoft Forms + varios Excel + flujos de Power Automate, por:
  1. **Un panel** para la gestora de dotación (`panel-dotacion.html`).
  2. **Un solo link de solicitud** para colaboradores y sedes (`formulario/index.html`, en GitHub Pages).
- Power Automate se queda **solo para enviar correos**.

## Cómo trabaja Felipe (respetar siempre)
- Escribe en español informal, con errores de tipeo; responder en español claro y sencillo.
- **Vamos por partes**: un paso a la vez, mostrar el resultado y esperar.
- **Cambios quirúrgicos**: tocar solo lo pedido. Nada de refactorizar sin que lo pida.
- **Preguntar antes de mejorar** cuando algo no esté claro. Él corrige directo cuando una suposición está mal.
- Entregar **archivos completos**, nunca fragmentos.
- Código **bien documentado**: comentarios que expliquen qué hace cada parte, para que otra persona lo entienda.
- **No proponer soluciones con Excel como puente**: el catálogo y los datos viven en la app/carpeta.
- Los tres procesos van **separados**: Compra (CO-xxxx), SST/SGA (SS-xxxx), Cambio de talla y deterioro (CT-xxxx). Novedades: NV-xxxx.
- **Nunca subir datos personales reales** (maestro, cédulas, tallas reales) al repositorio. El ejemplo usa personas inventadas.
- Paleta de marca: `#05200b` (ink), `#1C5A2A` (forest), `#7dd105` (lime). Razón social: **S.A.S.** (no S.A.).

## Arquitectura
- Sin servidor. React 18 UMD + JSX compilado con `@babel/standalone` en `herramientas/construir.js`.
- `npm install` (una vez) → `npm run construir` genera:
  - `panel-dotacion.html` (~3,3 MB, un solo archivo; trae React, SheetJS, pdf-lib, pdf.js + worker, JSZip, letras y logo adentro).
  - `formulario/index.html` (~570 KB) y `formulario/catalogo_formulario.js`.
- **Los .html se GENERAN: se edita en `src/` y se vuelve a construir.** Si se publica un cambio del panel, subir `VERSION_PANEL` en `src/panel.jsx`.
- `construir.js` reemplaza marcadores con funciones (`.replace(m, () => ...)`) para que `$'` o `$$` del código no se dañen. No cambiar eso.

### Archivos de `src/`
| Archivo | Qué es |
|---|---|
| `panel.jsx` | Panel principal: Hoy, Bandeja, listas por proceso, ficha de solicitud, Novedades, Pedidos, Personas. Marcadores `@@CATALOGO@@ @@PERSONAS@@ @@ENTREGA@@ @@AJUSTES@@ @@DOCUMENTOS@@ @@NOVEDADES@@ @@FACTURAS@@`. |
| `comun.js` | Compartido panel + formulario: `codigoItem`, `indexarCatalogo`, `compararTallas`, `prendasDelColaborador` (prioridad SEDE > CENTRO COSTO > GLOBAL + género). |
| `catalogo.jsx` | Catálogo (prendas, tallas, reglas por cargo, fotos en `Fuentes/Fotos`, actualización desde el ERP, botón "Para el formulario"). |
| `personas.jsx` | Maestro de personal y tallas. |
| `entrega.jsx` | Entrega masiva (rondas), qué comprar, por proveedor, exportes Excel. |
| `documentos.jsx` | Formato oficial de entrega (FOR-020), adjuntos, plano SDO para el ERP, FOR-025 de descuento, formatos del día, correos. |
| `facturas.jsx` | Compras: lee la cuenta (PDF con pdf.js), escribe el monto en la autorización (pdf-lib, `POSICIONES_FOR025`), `generarFor025` desde la firma del formulario. |
| `novedades.jsx` | Movimientos de novedades (reintegro/salida), reclamos al proveedor, plano de novedades. |
| `ajustes.jsx` | Plantillas de correo, topes, días de alerta, correos de facturación, rondas. |
| `config.js` | Configuración del panel (carpetas, estados, motivos, plantillas). |
| `app.jsx`, `config_formulario.js`, `estilo_formulario.css` | **Formulario** (4 trámites: compra, cambio, SST/SGA, novedad; firma en pantalla; copia del FOR-025 real). |
| `datos/` | Catálogo y existencias de ejemplo (sin personas) y logo. |

### Carpeta de OneDrive "Dotacion" (el panel usa File System Access API, Chrome/Edge de PC)
`Recibidos` (+`Procesados`, `Adjuntos`) · `Solicitudes` · `Novedades` · `Personas` · `Fuentes` (catalogo.json, existencias.json, pedido.json, ajustes.json, Fotos/, ERP/) · `Correos` (Pendientes/Enviados/Errores) · `Rondas` · `Adjuntos/<ID>/` · `Facturas`.
- Un JSON por expediente; `guardarConRev` controla choques de edición.
- Contratos completos (solicitud, novedad, correos para Power Automate): ver **`COMO_FUNCIONA.md`**.

### Formulario → panel
El formulario arma un `.zip` (`solicitud.json` + fotos/PDF/`firma_for025.png`), el colaborador lo descarga y lo sube con un enlace "Solicitar archivos" de OneDrive (`CONFIG_FORMULARIO.enlaceSubida`, **pendiente de crear**) que cae en `Dotacion/Recibidos`. El panel lo procesa en Bandeja.
- Compra y Cambio NO preguntan la sección: el formulario muestra las prendas que el cargo usa en cualquier sección (por tipo) y el panel, al procesar, las ajusta a la prenda exacta del uniforme con el maestro (`ajustarAlUniforme` en `panel.jsx`). Compra nunca deja pedir prendas fuera del cargo.

## Reglas de negocio clave (de la gestora)
- FOR-025 solo para compra; el panel solo llena el **valor** (de la factura). Cuotas en blanco.
- Compra: la cuenta `<cédula>-FVC-<n>.pdf` + autorización firmada `-R.pdf`; "Ya se entregó" exige las dos; correo a facturación con ambos adjuntos.
- Plano SDO: Bodega `90104`, Motivo vacío, C.O. y UN con ceros a la izquierda.
- Pedido: se compra la necesidad completa; lo de bodega es informativo pero editable por ítem.
- Novedades: sobrante → reintegro; error de color/talla → reintegro + salida; error de cargo → devolución + enviar correcta; faltante → formato de entrega firmado con la prenda marcada (obligatorio).

## Cómo probar
- Abrir `panel-dotacion.html` en Chrome → **"Abrir carpeta de ejemplo"** (datos inventados, incluye entrega masiva y facturas de ejemplo).
- Abrir `formulario/index.html` (vista de celular) y hacer una solicitud de cada trámite; meter el `.zip` en el panel con Bandeja → "Agregar .zip".
- Antes de entregar algo: construir, abrir y revisar que no haya errores en la consola.

## Pendientes
Ver **`PENDIENTES.md`**. Lo más próximo: enlace de subida de OneDrive, publicar el formulario en GitHub Pages, piloto con 1–2 sedes en paralelo con Forms, y de la gestora: tipo de documento ERP del reintegro, formato de deterioro y correos de facturación (las personas de facturación).

## Repositorio y flujo de trabajo
- Repositorio: https://github.com/FelipeAnali/dotacion-canaveral (rama `main`, público para GitHub Pages; solo datos de ejemplo).
- `.github/workflows/formulario.yml` publica solo (cuando cambia `formulario/` o `panel-dotacion.html`): el formulario en la raíz y el panel en `/panel/` (https://felipeanali.github.io/dotacion-canaveral/panel/). El panel publicado es solo el programa: los datos siguen en la carpeta Dotacion de OneDrive del computador.
- Cada cambio: editar en `src/` → `npm run construir` → probar → commit corto en español → push.
- Si cambia el panel, subir `VERSION_PANEL` en `src/panel.jsx`.
- Si cambia el catálogo, reemplazar `formulario/catalogo_formulario.js` con el que exporta el panel (Catálogo → "Para el formulario").
- Marcar en `PENDIENTES.md` lo que se vaya terminando.
