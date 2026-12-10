/* ==========================================================================
   CONFIGURACIÓN DEL FORMULARIO DE SOLICITUD DE DOTACIÓN
   Lo que se cambia sin tocar el código. Después de cambiar algo aquí:
   "npm run construir" y subir formulario/index.html a GitHub Pages.
   ========================================================================== */
window.CONFIG_FORMULARIO = {
  /* Link de OneDrive "Solicitar archivos" de la carpeta Dotacion/Recibidos.
     Ahí sube cada persona el .zip que arma el formulario. (Lo crea Gestión Humana en OneDrive:
     clic derecho en Recibidos → "Solicitar archivos" → copiar vínculo.) */
  enlaceSubida: 'https://stcanaveral-my.sharepoint.com/:f:/p/felipe_vanegas/IgBY7dT9_3IrSKGL_QyzfpczAURfH-Xv8o_ls9wvmgkSHBA',

  /* Topes del cambio de talla y deterioro (los mismos del panel) */
  topesCambio: { porPrenda: 2, botas: 1 },

  /* Máximo de unidades por prenda en una compra */
  maxCompra: 5,

  /* Cuántas fotos se pueden adjuntar en cada sitio, y su tamaño máximo (px del lado mayor) */
  maxFotos: 4,
  ladoFoto: 1600,

  /* Teléfono o correo de Gestión Humana para dudas (se muestra al final) */
  contacto: 'Gestión Humana · Supertiendas Cañaveral',

  /* Trámites que se muestran en el inicio (se puede ocultar uno poniendo visible: false) */
  tramites: {
    compra: { visible: true, titulo: 'Comprar dotación', texto: 'Para comprar prendas adicionales. Se descuenta por nómina.', quien: 'El colaborador o su sede' },
    cambio: { visible: true, titulo: 'Cambio de talla o deterioro', texto: 'Si una prenda no te queda o ya está dañada.', quien: 'El colaborador o su sede' },
    sst_sga: { visible: true, titulo: 'Dotación SST / SGA', texto: 'Elementos de seguridad (SST) o de gestión ambiental y calidad (SGA).', quien: 'Solo personal de SST y SGA' },
    tallas: { visible: true, titulo: 'Actualizar mis tallas', texto: 'Dinos tu talla de cada prenda de tu uniforme. Con esto se pide tu dotación.', quien: 'Todos los colaboradores' },
    novedad: { visible: true, titulo: 'Novedad de un paquete', texto: 'Sobrantes, faltantes o errores en lo que llegó del proveedor.', quien: 'Las sedes' },
  },
};
