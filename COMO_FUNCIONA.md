# Cómo funciona por dentro

Para programadores o para Claude Code. La configuración que cambia seguido está en `src/config.js`.

## Antes y después

| Hoy | Con el panel |
|---|---|
| 5 formularios de Forms (DOTACIÓN, Compra, SST/SGA, Cambio de talla, Novedades) | 1 link de solicitud (`formulario/`) que arma un `.zip` y el colaborador lo sube a `Recibidos` |
| 5 Excels que no se hablan | 1 carpeta `Dotacion` con un `.json` por registro |
| Ella escribe `SI` / `NO`, fecha y tipo de entrega en cada Excel | Botones en la ficha: Aprobar, Rechazar, Citar, Ya se entregó |
| 7 flujos de Power Automate | 1 flujo de correos (lee `Correos/Pendientes`) |
| "Generador PDF" con copias temporales (fallaba si el Excel estaba abierto) | El formato SC-ERP-GHU-FOR-020 se arma en el navegador → Imprimir / Guardar PDF |
| El historial se busca en el ERP | Ficha y vista Personas con tallas e historial |

## Carpetas (dentro de "Dotacion", OneDrive)

```
Dotacion/
  Recibidos/            lo que sube la app de solicitud (link "Solicitar archivos")
    Procesados/         lo ya procesado (no se borra nada)
  Solicitudes/          <ID>.json   (CO-0001 compra, SS-0001 SST/SGA, CT-0001 cambio de talla)
  Novedades/            NV-0001.json
  Personas/             <cédula>.json  (tallas guardadas, entregas, historial de tallas)
  Fuentes/              tallas_validas.json, pedido.json
  Correos/
    Pendientes/         los deja el panel
    Enviados/           los mueve Power Automate cuando salen
    Errores/            los mueve Power Automate si fallan
```

## Formatos

### Lo que manda la app (Recibidos/*.json)

```json
{ "version": 1, "tipo": "solicitud", "proceso": "cambio", "subtipo": "Cambio de talla",
  "enviado": "2026-12-02T08:15:00-05:00",
  "persona": { "cedula": "1144001122", "nombre": "GOMEZ RUIZ LAURA", "cargo": "ASESOR DE EXPERIENCIA",
               "sede": "SC PASOANCHO", "ccosto": "CAJAS", "correo": "laura@ejemplo.com", "ingreso": "2019-03" },
  "items": [ { "prenda": "DOTA.JEAN DAMA CLASICO CANAVERAL CLARO", "talla": "12", "cant": 2, "tallaActual": "10" } ],
  "datos": { "observacion": "", "recibioAntes": "SI" },
  "adjuntos": ["etiqueta_jean.jpg"] }
```
`proceso`: `compra` | `sst_sga` | `cambio`. `persona.ingreso` (mes y año de ingreso, "AAAA-MM") lo piden compra, cambio y
"Actualizar mis tallas": el panel lo compara con la fecha de ingreso del maestro, y el nombre con el del maestro, y avisa si no coinciden (no bloquea). Una novedad: `"tipo": "novedad"`, `"novedad": "sobrante" | "faltante" | "rotulo" | "cargo"`,
con `sede`, `reporta`, `prenda: { codigo, nombre }`, `color`, `talla`, `cantidad`, `colaborador` y `detalle`.

### Solicitud procesada (Solicitudes/<ID>.json)

Lo mismo de arriba más: `id`, `estado` (`recibida` → `aprobada` → `citada` → `entregada`, o `rechazada`),
`fechas` (una por estado), `cita: { tipo, fecha }`, `rechazo: { motivo, detalle }`, `correos[]`, `bitacora[]`,
y `rev` / `modificado` / `modificadoPor` para el control de choques: si al guardar el archivo en disco tiene
un `rev` mayor, otra persona lo cambió y el panel avisa en vez de pisarlo.

### Persona (Personas/<cédula>.json)

`{ cedula, nombre, cargo, sede, ccosto, genero, usuarioCliente, tallas: { superior, inferior, calzado, overol, saco },
historialTallas: [{ fecha, tipo, antes, despues, origen }], entregas: [{ fecha, origen, prendas }] }`

## Conexiones (lo que hoy se cruza a mano)

- **Aprobar un cambio de talla** actualiza `tallas` de la persona y lo anota en `historialTallas`.
  El tipo de talla sale del nombre de la prenda (`tipoDeTalla`, igual que `Tipo_Talla` de CAT_Item).
- **Ya se entregó** agrega la entrega a `entregas` de la persona.
- **Revisión automática** en la ficha: talla que no existe (`Fuentes/tallas_validas.json`, sale de CAT_ItemTalla),
  topes del cambio de talla (2 por prenda, botas 1), cédula que no está en Personas, compra sin
  usuario de cliente o sin formato de descuento, SST/SGA que dice "ya recibió".
- **Reclamar al proveedor** en una novedad la lleva a Pedidos → Reclamos al proveedor (CSV).

## Contrato con Power Automate (correos)

Mismo contrato que los correos de Carnets del panel de Gestión Humana.

1. Al **citar** o **rechazar**, el panel deja `Correos/Pendientes/<id>_<tipo>_<n>.json`:
   `{ version, id, solicitud, tipo, para, asunto, cuerpoHtml, creado, creadoPor }`
   con `tipo` = `citacion_presencial` | `envio_sede` | `rechazo`.
2. Un **solo flujo** (reemplaza los 3 "Correo de Entrega"):
   - Desencadenador: *Cuando se crea un archivo* en `Dotacion/Correos/Pendientes` (OneDrive para la Empresa).
   - *Obtener contenido del archivo* → *Analizar JSON*.
   - *Enviar un correo (V2)*: Para = `para`, Asunto = `asunto`, Cuerpo = `cuerpoHtml`.
   - Si salió bien: crear el mismo JSON en `Correos/Enviados` agregando `"enviado": utcNow()` y borrar el de Pendientes.
   - Si falló (configurar "se ejecuta después de: con error"): crear en `Correos/Errores` agregando `"error"` y borrar el de Pendientes.
3. El panel muestra el estado por la carpeta: Pendientes = "Esperando a Power Automate",
   Enviados = "Enviado", Errores = "No se pudo enviar" con botón **Reintentar**.

No copia archivos ni corre scripts, así que no le afecta que alguien tenga un Excel abierto.

## Catálogo (Fuentes/catalogo.json)

Es la base de todo: el formulario, las solicitudes, el pedido, los paquetes y las novedades leen de aquí.
El formato está documentado al inicio de `src/catalogo.jsx`. Cada prenda tiene **dos caras**:

- `nombreErp` + `cod` (ej. `0049419 · DOTA.CAMISA AC CABALLERO BLANCA CANAVERA`): lo que usamos nosotros.
- `nombre` (ej. `Camisa`): lo que ve el colaborador. El panel propone uno (`nombreSimplePropuesto`) y la gestora lo corrige.

**Lo que le toca a cada colaborador** (`prendasDelColaborador`): reglas de su cargo filtradas por género; si tiene
reglas de SEDE para su sede usa solo esas, si no las de su CENTRO DE COSTO, si no las GLOBALES (igual que Reporte_Dotacion).
Solo prendas activas y solo las tallas válidas del color de la regla.

**Primera carga:** si no hay `catalogo.json`, la pantalla Catálogo pide EXCEL_DE_DOTACION y lee CAT_Item, CAT_ItemTalla,
REL_CargoItem, CAT_Cargo, CAT_Sede, CAT_CentroCosto, CAT_Color y EXISTENCIAS (solo lectura, con SheetJS).

**Actualizar desde el ERP:** se sube el reporte de inventario (formato dota_3_dic). Las filas `9xxxx` sin descripción
marcan cada bodega; se propone la de más unidades. El panel compara y la gestora elige: prendas nuevas, tallas nuevas,
proveedor distinto (por defecto se aplican) y prendas que el ERP ya no trae (por defecto NO se descontinúan).
Al aplicar: se guarda `catalogo.json`, se reemplaza `existencias.json` y el reporte original queda en `Fuentes/ERP/`.
Los códigos siempre van con 7 dígitos (`codigoItem`: 29129 → 0029129).

## Rondas de entrega masiva (Rondas/RD-xxxx.json)
{ version, id, estado: "preparacion" | "enviada", creada, creadaPor, parametros: { nombre, fechaEntrega, mesesMinimo, smmlv, numSmmlv,
  cantidades: { CAMISA, JEAN, BOTAS, UNICA, OTROS }, cantidadGeneral, entregas: 1|2, ingresoDesde }, cifras, resultado: { personas, fuera, totales }, rev, bitacora }
Mientras está en preparación se recalcula con las personas y el catálogo de hoy; al marcarla enviada queda como se pidió.

## Adjuntos (fotos, formatos y facturas) — 9 dic
- La app de solicitud deja el .json en Recibidos/ y sus fotos o PDF en Recibidos/Adjuntos/ (los nombres van en "adjuntos" del .json).
- Al procesar, el panel los pasa a Adjuntos/<número>/ (CT-0012/, NV-0004/…) y los muestra en la ficha (se abren grandes en otra pestaña).
- Compras: al marcar "Ya se entregó" se sube la factura en PDF → Adjuntos/CO-xxxx/Factura_CO-xxxx.pdf.

## Correo con adjunto (factura de compra)
El .json de Correos/Pendientes trae además:
  "tipo": "factura_compra", "para": "correo1;correo2", "adjuntos": ["Adjuntos/CO-0007/Factura_CO-0007.pdf"]
En el flujo de Power Automate: si "adjuntos" trae rutas, por cada una "Obtener contenido de archivo usando la ruta"
(carpeta Dotacion + la ruta) y agregarlo en "Datos adjuntos" del correo. Los demás correos no traen "adjuntos".

## Plano SDO (Cambio de talla y deterioro, SST/SGA)
Botón "Plano para el ERP" en la lista del proceso: entregadas entre dos fechas → Excel con las 15 columnas de PLANO_SDO
(Compañía 001, C.O. 901, SDO, consecutivo, n.º de registro, ítem, talla, color, bodega y motivo vacíos, C.O./UN/C.costo
del maestro, "un", cantidad). Cada solicitud queda con "plano": { consecutivo, fecha, usuario, archivo } para no repetirla.

## Formato SC-ERP-GHU-FOR-020
Copia de la hoja FORMATO de los Excel (A1:I31, A4, logo verde). T.REINT solo en cambio de talla y deterioro.

## Novedades: movimientos y reclamo (9 dic)
NV-xxxx.json trae además:
  "movimientos": [{ id, tipo: "reintegro"|"salida", cod, prenda, color, talla, cant, nota, via: "plano"|"manual", registrado, plano? }],
  "reclamo": { estado: "pendiente"|"cerrado", desde, cerrado }
## Fotos de prendas
Fuentes/Fotos/<código>.jpg (máx. 800 px). En catalogo.json cada prenda con foto trae "foto": { archivo, fecha }.
La app del colaborador debe mostrarla al pedir.
## Compras
"valorFactura" en la solicitud (va en el FOR-025).

## Compras: los dos PDF al entregar (9 dic)
- La cuenta (factura): Adjuntos/CO-xxxx/<cédula>-<factura>.pdf   (ej. 31998877-FVC-981.pdf)
- La autorización de descuento firmada (FOR-025): Adjuntos/CO-xxxx/<cédula>-<factura>-R.pdf
  (si no se sube al entregar, se usa el PDF que mandó el colaborador con la solicitud).
- "factura": { numero, archivo, autorizacion, valor, subida, por }. El correo a facturación lleva los dos en "adjuntos".

## Compras: la cuenta se lee sola y el monto se escribe en la autorización (9 dic)
1. La cuenta (PDF) se deja en Dotacion/Facturas o se sube en Compra → "Facturas" (o en la ficha).
   El panel lee el nombre (<cédula>-<FVC>-<número>.pdf) y el texto (pdf.js): cédula, número y total
   (el valor más alto en pesos = TOTAL A PAGAR). La pega a la compra abierta de esa cédula y la mueve a
   Adjuntos/CO-xxxx/<cédula>-<número>.pdf.
2. "Completar con el monto": sobre la autorización firmada que mandó el colaborador (FOR-025) el panel
   escribe el total en "Valor del descuento" y en "($ ___)", y el número arriba a la derecha (pdf-lib).
   Posiciones en src/facturas.jsx (POSICIONES_FOR025); si un escaneo queda corrido se mueve con flechas.
   Queda como <cédula>-<número>-R.pdf.
3. "Ya se entregó" solo se habilita con las dos; el correo a facturación lleva los dos PDF.
El HTML pesa ~3 MB porque incluye los lectores de PDF (para funcionar sin internet).

## Pedidos editable (10 dic)
Fuentes/pedido.json guarda "usarBodega": { "cod|color|talla": cantidad }. A pedir = necesita - usar (máx. lo que hay en bodega).

## Formulario de solicitud — el link único (10 dic)
Carpeta `formulario/` (se genera con `npm run construir`):
- `index.html`: el formulario (4 trámites: Comprar, Cambio de talla o deterioro, SST/SGA, Novedad de un paquete).
- `catalogo_formulario.js`: el catálogo que ve el colaborador (prendas, tallas, reglas, cargos, sedes, secciones,
  colores y fotos). Se actualiza desde el panel: Catálogo → "Para el formulario", y se reemplaza en GitHub.
- `src/config_formulario.js`: enlace de subida, topes (cambio: 2 por prenda y 1 par de botas; compra: 5),
  textos de cada trámite y si se muestra o no.

Cómo llega: el formulario arma un `.zip` (solicitud.json + fotos/PDF/firma) → el colaborador lo descarga →
lo sube con el enlace "Solicitar archivos" de OneDrive (`enlaceSubida`) que apunta a `Dotacion/Recibidos`.
El panel lo lee en Bandeja (también se puede meter a mano con "Agregar .zip").

Compra: el FOR-025 se llena solo con los datos; el colaborador firma en pantalla (firma_for025.png) o sube el
formato firmado (autorizacion_1.jpg/pdf). Con firma en pantalla, "Completar con el monto" arma el FOR-025
completo (logo, datos, firma y monto) en PDF.

Publicar en GitHub Pages: subir `index.html` y `catalogo_formulario.js` a un repositorio (Settings → Pages).
