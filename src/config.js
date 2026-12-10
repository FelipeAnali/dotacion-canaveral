/* ==========================================================================
   CONFIGURACIÓN DEL PANEL DE DOTACIÓN
   Aquí se cambian nombres de carpetas, estados, motivos y reglas SIN tocar
   el resto del código. (Igual que CONFIG_PANEL en el panel de Gestión Humana.)
   ========================================================================== */
window.CONFIG_DOTACION = {
  /* Carpetas dentro de "Dotacion" (OneDrive). El panel crea las que falten. */
  carpetas: {
    recibidos: 'Recibidos',        // lo que sube la app de solicitud (link "Solicitar archivos")
    procesados: 'Procesados',      // dentro de Recibidos: lo ya procesado (no se borra nada)
    solicitudes: 'Solicitudes',    // un .json por solicitud (compra, SST/SGA, cambio de talla)
    novedades: 'Novedades',        // un .json por novedad que reporta una sede
    personas: 'Personas',          // un .json por colaborador: tallas guardadas e historial
    fuentes: 'Fuentes',            // catálogos, tallas válidas y el cálculo del pedido
    correos: 'Correos',            // correos para Power Automate: Pendientes / Enviados / Errores
    rondas: 'Rondas',              // un .json por ronda de entrega masiva (RD-0001, RD-0002…)
    facturas: 'Facturas',          // aquí se dejan las cuentas (PDF) de las compras: el panel las lee y las pega
    adjuntos: 'Adjuntos',          // fotos y PDF de cada solicitud o novedad: Adjuntos/CT-0012/…, y la factura de las compras
  },

  /* Los 3 procesos de solicitud. CADA UNO TIENE SU PROPIO MENÚ Y SU PROPIA LISTA.
     prefijo: arma el número (CO-0003, SS-0007, CT-0012).
     subtipos: los filtros de arriba de la lista (vacío = sin filtro).
     descripcion: lo que se lee debajo del título de la lista. */
  procesos: {
    compra: {
      nombre: 'Compra', prefijo: 'CO', subtipos: [],
      descripcion: 'Dotación adicional que el colaborador paga con descuento por nómina. Necesita el formato de autorización firmado y el usuario de cliente creado.',
    },
    sst_sga: {
      nombre: 'SST / SGA', prefijo: 'SS', subtipos: ['SST', 'SGA'],
      descripcion: 'Elementos por normativa para personal que no tiene dotación por ley: botas (SST) y batola, overol, cofia o tapabocas (SGA). Primera vez o por deterioro.',
    },
    cambio: {
      nombre: 'Cambio de talla y deterioro', prefijo: 'CT', subtipos: ['Cambio de talla', 'Deterioro'],
      descripcion: 'Cambio de una prenda que no le quedó o reposición de una dañada. Máximo 2 por prenda y botas 1. Al aprobar un cambio de talla, su talla queda actualizada.',
    },
  },

  /* Estados de una solicitud, en orden. */
  estados: {
    recibida:  'Por decidir',
    aprobada:  'Por citar',
    citada:    'Citada',
    entregada: 'Entregada',
    rechazada: 'Rechazada',
  },

  /* Motivos rápidos de rechazo (ella puede escribir otro). */
  motivosRechazo: [
    'Falta el adjunto o no se lee bien',
    'La talla pedida no existe para la prenda',
    'No aplica según la matriz de dotación del cargo',
    'Ya recibió dotación en el periodo',
    'No aplica cambio: la talla quedó actualizada para la próxima entrega',
  ],

  /* Topes de cantidad del proceso de Cambio de talla y deterioro (confirmados). */
  topesCambio: { porPrenda: 2, botas: 1 },

  /* Días esperando para que el número salga en rojo. */
  diasAlerta: 3,

  /* Novedades que reportan las sedes al recibir los paquetes. */
  tiposNovedad: {
    sobrante: 'Sobrante',
    faltante: 'Faltante en paquete',
    rotulo:   'Rótulo vs. contenido',
    cargo:    'Cargo o sección incorrecta',
  },
  estadosNovedad: {
    sin_revisar: 'Sin revisar',
    aqui:        'Resolver aquí',
    proveedor:   'Reclamar al proveedor',
    resuelta:    'Resuelta',
  },

  /* Correos: los envía Power Automate desde Correos/Pendientes (el panel no envía correos). */
  usarPowerAutomate: true,
  /* A quién le llega la factura cuando se entrega una compra (las personas de facturación).
     Se cambia en Ajustes → Solicitudes, sin tocar el código. */
  correosFactura: [],

  /* Tipo de documento del ERP para los reintegros a bodega (novedades). Se pone en Ajustes. */
  tipoDocumentoReintegro: '',

  correos: {
    citacion_presencial: {
      asunto: 'Tu dotación está lista para recoger',
      cuerpo: 'Hola {nombre}:\n\nTu solicitud {id} de {proceso} fue aprobada. Te esperamos el {fecha} en la Sede Administrativa para entregarte:\n{prendas}\n\nGestión Humana · Supertiendas Cañaveral',
    },
    envio_sede: {
      asunto: 'Tu dotación va para tu sede',
      cuerpo: 'Hola {nombre}:\n\nTu solicitud {id} de {proceso} fue aprobada. La enviaremos a {sede} el {fecha}:\n{prendas}\n\nGestión Humana · Supertiendas Cañaveral',
    },
    rechazo: {
      asunto: 'Tu solicitud de dotación no fue aprobada',
      cuerpo: 'Hola {nombre}:\n\nTu solicitud {id} de {proceso} no fue aprobada.\nMotivo: {motivo}\n\nGestión Humana · Supertiendas Cañaveral',
    },
    // Va a facturación (no al colaborador) con la factura en PDF adjunta
    factura_compra: {
      asunto: 'Compra de dotación {factura} — {nombreCompleto} ({cedula})',
      cuerpo: 'Hola:\n\nSe entregó la compra de dotación {id} a {nombreCompleto} (C.C. {cedula}), {cargo} de {sede}:\n{prendas}\n\nFactura {factura} por {valor}. Adjunto la cuenta y la autorización de descuento por nómina firmada.\n\nGestión Humana · Supertiendas Cañaveral',
    },
  },
};
