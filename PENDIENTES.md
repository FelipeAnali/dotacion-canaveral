# Pendientes (en orden)

## Parte 1 — este prototipo
- [x] Molde del panel de Gestión Humana: estilo iPhone, carpeta de OneDrive, carpeta de ejemplo.
- [x] Bandeja (Recibidos → Solicitudes / Novedades).
- [x] Solicitudes de los 3 procesos en una sola lista, con ficha: aprobar, rechazar, citar, formato PDF, entregada.
- [x] Conexiones: cambio de talla actualiza tallas; entrega va al historial; revisión automática.
- [x] Novedades con decisión (resolver aquí / reclamar / resuelta).
- [x] Pedidos (a pedir + reclamos, CSV) y Personas (tallas + historial).
- [ ] Probarlo con la gestora y ajustar.

## Trabajar más rápido (hecho)
- [x] Pantalla Hoy (por decidir, entregas de hoy y mañana, atrasadas, correos con error, alertas del catálogo).
- [x] Stock en bodega en la ficha de cada solicitud.
- [x] Aprobar / Rechazar y siguiente, y Saltar.
- [x] Citar varias con la misma fecha (muestra cuántas citas hay ese día), formatos en un solo PDF y marcar varias entregadas.
- [ ] Calendario de entregas, buscador general, deshacer.

## Catálogo (hecho)
- [x] Módulo Catálogo: prendas con nombre simple, tallas, proveedor, reglas por cargo, vista del colaborador.
- [x] Carga inicial desde EXCEL_DE_DOTACION y actualización desde el reporte del ERP.
- [ ] Que la gestora revise los nombres simples propuestos.
- [ ] Reglas para las camisas y blusas Arturo Calle (hoy ningún cargo las recibe) y el Delantal Santiago.

## Formulario (link único)
- [x] Formulario con los 4 trámites, fotos, firma en pantalla y FOR-025 lleno solo.
- [x] Panel recibe los .zip; Catálogo → "Para el formulario".
- [x] Enlace "Solicitar archivos" de OneDrive (Dotacionapp/Recibidos) puesto en config_formulario.js (10 dic).
- [x] Publicado en GitHub Pages: https://felipeanali.github.io/dotacion-canaveral/ (10 dic).
- [ ] Probarlo con 1–2 sedes en paralelo con Forms.

## Parte 2 — datos reales
- [ ] Cargar el maestro (NomProConContratosGrid) a `Personas/` sin borrar tallas ni historial.
- [ ] Cargar las tallas de la encuesta DOTACIÓN (8 tallajes) a cada persona.
- [ ] Pasar los catálogos (CAT_Item, REL_CargoItem, CAT_ItemTalla) a `Fuentes/`.
- [ ] Pasar las solicitudes abiertas de los 3 Excels actuales.
- [ ] Listado de quién tiene usuario de cliente (de dónde sale: pendiente confirmar).

## Parte 3 — la app de solicitud (un solo link)
- [x] Link único con los trámites: compra, cambio de talla/deterioro, SST/SGA, actualizar mis tallas y novedades.
- [ ] Trae nombre, cargo y sede del maestro con la cédula; tallas y prendas solo de las que existen.
- [ ] Novedades con buscador de prenda por nombre (hoy 22 de 417 códigos no existen) y amarradas al pedido.
- [x] Sube el `.zip` (json + fotos) con el link "Solicitar archivos" de OneDrive a `Recibidos`.

## Parte 4 — lo pesado
- [x] Entrega masiva (lo que hoy hace EXCEL_DE_DOTACION + macro): listado del día y formatos dobles.
- [x] Pedido calculado aquí con las tallas guardadas (necesidad vs existencias), sin el Excel grande (ronda de dotación).
- [x] Plano SDO para el ERP.
- [ ] Ajustes del equipo (`ajustes.json`) y varias personas a la vez (`en_uso.json`), como en el panel de GH.

## Dudas abiertas
- Cómo hace hoy el pedido al proveedor: directo o por Compras, quién aprueba, cada cuánto.
- Si el paquete llega con número de pedido o remisión (para amarrar las novedades).
- Documento diligenciado del tallaje por cargo o sección.

## Entrega masiva — paso 1: Personas (hecho, 4 dic)
- Botón "Actualizar personas": se sube el maestro y la encuesta de tallas; muestra qué cambia antes de guardar.
- Filtros Activas / Activas sin tallas / Retiradas / Todas; buscador por palabras sueltas.
- Ficha: datos del maestro, tallas (con historial), lo que le toca según cargo/sede/centro de costo/género y si la talla existe, movimientos.
- Siguiente: paso 2, la ronda de dotación (tope, cantidades, mes de entrega, compra vs existencias).

## Entrega masiva — paso 2: Ronda de dotación (hecho, 4 dic)
- Menú "Entrega masiva" activo. Cada ronda se guarda en Rondas/RD-xxxx.json.
- Parámetros de la hoja FILTRO: fecha de entrega, meses mínimos, SMMLV y tope, cantidades por tipo/grupo/GENERAL, doble dotación, solo ingresos nuevos desde.
- Misma lógica del Power Query del Excel (antigüedad por año*12+mes, cantidad grupo → tipo → GENERAL, talla superior → saco → overol).
  Con los datos de prueba da 1.826 personas que reciben, igual que Reporte_Dotacion.
- Pestañas: Quiénes reciben (con motivos de quienes no), Qué comprar (vs bodega), Por proveedor.
- "Archivo para proveedores": Excel con una hoja por proveedor (con Cod_Item), "Comprar" y "Faltan tallas".
- "Marcar enviada al proveedor" congela la ronda.
- Diferencia con el Excel: si alguien no tiene salario en el maestro, el panel lo incluye (el Excel lo dejaba por fuera).
- Siguiente: paso 3/4, la entrega (listado del día por sede, formatos con doble fecha, marcar entregado → historial, plano SDO).

## Ajustes (hecho, 4 dic)
- Se guardan en Fuentes/ajustes.json y mandan sobre config.js para todos los que abran el panel.
- Correos (citación, envío a la sede, rechazo) con vista previa; días de alerta; topes de cambio; motivos de rechazo;
  valores de arranque de las rondas (SMMLV cada enero, tope, meses, cantidades); revisar carpetas; copia de seguridad (.json).

## Ajustes de la gestora (9 dic) — hecho
- Fotos visibles en solicitudes y novedades; novedad "Error de color" (y el chip muestra talla/color/calidad).
- Formato PDF igual al del Excel, con el logo; antes al imprimir salía la hoja en blanco (corregido).
- Plano SDO por fechas para Cambio de talla y SST/SGA.
- Compras: factura PDF al entregar + correo a facturación (correos en Ajustes → Solicitudes).
## Falta de ella
- Formato de descuento por responsabilidad (para deterioro por culpa del colaborador): enviar el formato.
- Correos de las personas de facturación.
- Ajustar el flujo de Power Automate para adjuntar la factura.

## Entrega masiva — paso 4: la entrega (hecho, 9 dic)
- Pestaña "Entrega" en la ronda enviada: avance por sede, formatos de la sede (uno por persona; doble dotación = uno por entrega),
  "Recibieron" (queda en el historial de la persona), "No se entregó" con motivo, volver a pendiente, plano SDO de lo entregado.
- Carpeta de ejemplo: ~160 personas inventadas con cargos/sedes reales y la ronda RD-0001 a medio entregar.

## Mejoras de la gestora (9 dic, documento "preguntas") — hecho
- FOR-025 (autorización de descuento por nómina) solo en Compra: solo se llena el valor de la factura; cuotas en blanco.
- Plano: bodega 90104, motivo vacío, C.O. con 3 dígitos y UN con 2 ("03").
- Reagendar (correo nuevo) y "Ver" el correo enviado; formatos de entrega de un día (los 3 procesos o uno).
- Novedades: reintegros y salidas (manual o por plano), reclamo al proveedor aparte de "Resuelta",
  faltante sin formato de entrega no se puede resolver; "Plano de novedades" (SDO + reintegro).
- Pedido: se compra todo lo que se necesita; bodega informativa; "Usar de bodega" por ítem.
- Excel: faltan tallas (Personas), qué comprar, detalle por proveedor (ítem, talla y color).
- Fotos de prenda en el catálogo (Fuentes/Fotos/<código>.jpg), también en "Así lo ve el colaborador".
## Falta
- Tipo de documento del ERP para el reintegro (Ajustes → Solicitudes).
- Formato de deterioro (es otro, distinto al FOR-025).

## Formulario publicado y pedido por tipo (10 dic) — hecho
- [x] Formulario publicado en GitHub Pages: https://felipeanali.github.io/dotacion-canaveral/ (con segundo intento automático si GitHub falla al publicar).
- [x] FOR-025 igual al original SC-ERP-GHU-FOR-025 Versión 01 (encabezado, pie, sello) en formulario, PDF del panel y formato para imprimir.
- [x] Compra y Cambio de talla/deterioro ya no preguntan la sección: el colaborador elige entre las prendas que su cargo usa
      (Superior, Inferior, Calzado, Accesorios) y el panel, al procesar, la cambia por la exacta de su uniforme con el maestro
      (misma talla). La ficha avisa qué se ajustó y marca en rojo lo que no es de su uniforme.
- [x] Códigos con ceros a la izquierda ("010" = "10"): Analista de Gestión Humana sí tenía reglas y no se unían.
- [x] Analista de Gestión Humana: agregadas las reglas de mujer (RCI0638 camibuso dama tipo polo blanco 0029050,
      RCI0639 jean dama clásico oscuro 0029095). La gestora debe tenerlas también en su catálogo del panel antes de exportar.
- [ ] Con la gestora: sin reglas Mercadeo Cuatrillo, Frigorífico, Auxiliar de Aseo y Servicios Generales (hoy 3 personas activas).
- [x] Los 87 cargos del maestro que faltaban ya están en el catálogo (solo id y nombre); 191 y 61 con el nombre del maestro.
      La gestora debe cargar el catálogo nuevo en su carpeta (`Fuentes/catalogo.json`).
- [x] Reglas de uniforme de los cargos que no tenían (Excel "Catalogo_dotacion_que_falta" de la gestora, 23 dic):
      138 reglas nuevas (RCI0640 a RCI0777) en 56 cargos, por cargo y género (GLOBAL); color = el único de la prenda.
      Incluye Aprendiz SENA. El chef Momentum del Asesor de experiencia hombre va solo al centro de costo 200216.
      36 grupos quedaron "no aplica" (jefes, directores, aseo, servicios generales): siguen sin uniforme a propósito.
      Se juntó el cargo 61 que estaba dos veces ("061" y "61"). La gestora debe cargar el catálogo nuevo en Fuentes.
- [x] Link: nueva opción "Actualizar mis tallas" (reemplaza la encuesta DOTACIÓN de Forms). Pregunta las tallas de su
      uniforme (lo que solo llevan algunas secciones, como overol o saco, es opcional) y si está en embarazo (mujeres).
      En el panel se procesa en la Bandeja y queda en Personas/<cédula>.json (historial "link de tallas"); si la persona
      aún no está, se crea y se completa al cargar el maestro. Una encuesta de Forms más vieja no pisa estas tallas.
- [ ] Con la gestora: decidir cuándo se deja de usar el Forms de la encuesta DOTACIÓN y avisar a las sedes del link.
- [x] Novedades (ajustes de la gestora): faltante "formato vs. físico"; en rótulo el error va justo después de la prenda
      y dice "Color del rótulo"; en error de cargo no se pide la prenda y la foto es "Foto del formato" (acepta PDF).
- [ ] Revisar `POSICIONES_FOR025` con un escaneo del formato nuevo (para autorizaciones que llegan en papel).


## Revisión (23 dic) — hecho
- [x] SST/SGA: chaqueta antifluido 0029065 solo en blanco (tallas S a 4XL); el link pone el color si la prenda tiene uno solo.
- [x] `construir.js` ya no pisa `formulario/catalogo_formulario.js` si fue exportado desde el panel (primera línea
      "Exportado desde el panel"); en ese caso avisa y lo deja. Si se quiere volver al de ejemplo, se borra el archivo y se construye.
- [x] Repetidos: si el mismo .zip llega dos veces, la Bandeja lo marca "Repetida" y al procesar solo lo mueve a Procesados
      (misma cédula + trámite + fecha "enviado"; en novedades: tipo + cédula o sede + "enviado").
- [x] Bandeja: las de tallas van con ícono normal; la novedad de cargo muestra "cargo actual → cargo que vino".
- [x] Se borraron de la raíz los archivos de prueba (tallas_paso.png, tallas_prueba.zip, compra_aprendiz.png).

## Seguridad del link y choques (23 dic) — hecho
- [x] ~~Opción A: el link pedía el mes y año de ingreso~~ — se quitó el 23 dic (la gestora: que no digiten tanto).
      Queda: cédula + nombre comparados con el maestro (al menos 2 palabras en común). Si no coincide: aviso en la Bandeja antes de procesar y en la ficha
      de la solicitud; en tallas queda anotado en la bitácora de la persona. No bloquea: decide la gestora.
- [x] Choque maestro vs. link: "Actualizar personas" vuelve a leer cada ficha justo antes de guardarla; la encuesta de Forms
      más vieja no pisa las tallas, el embarazo ni la fecha que llegaron por el link.
- [x] Choque de números: antes de guardar una solicitud o novedad nueva, si ese número ya existe en la carpeta se toma el siguiente.
- [ ] Acordado: solo la gestora procesa la Bandeja (OneDrive tarda en sincronizar entre computadores).

## Compras: cuenta sin total (23 dic) — hecho
- [x] Si a una cuenta no se le puede leer el total (escaneo, foto u otro formato), la ficha muestra una casilla para escribirlo
      mirando el PDF ("escrito a mano" en la ficha y en la bitácora); así se puede completar la autorización y entregar.
- [x] Carpeta de ejemplo: cuenta también para CO-0001 (FVC-982), para probar el flujo completo con las dos compras.
- [ ] Prueba real corta: una compra real con su cuenta del ERP y su autorización firmada (ubicación del monto en el papel
      y correo a facturación por Power Automate).

## Correos y datos del link (23 dic)
- [x] El link ya no pregunta el mes y año de ingreso (género sí se queda: filtra prendas, tallas y embarazo).
- [x] Citación, envío a la sede y rechazo van al correo escrito en el link Y al correo del maestro (sin repetir).
      Revisar que el flujo de Power Automate acepte varios correos en "Para" separados por ";".
- [ ] Correo "recibimos tu solicitud" con Power Automate apenas cae el .zip en Recibidos (el correo va dentro del .zip:
      el flujo debe extraerlo a una carpeta temporal y leer solicitud.json). Falta armar el flujo.

## Entrega masiva (23 dic)
- [x] "A comprar" se puede cambiar a mano en Qué comprar (queda marcado con el cálculo y botón volver; va al Excel y a Por proveedor).
- [x] Formatos FOR-020 en PDF uno por persona (nombre = cédula), en un .zip con una carpeta por sede (botón "PDF por persona" en la pestaña Entrega).

## Panel con link (23 dic) — hecho
- [x] El panel se publica en https://felipeanali.github.io/dotacion-canaveral/panel/ (el .html en GitHub queda de respaldo).
