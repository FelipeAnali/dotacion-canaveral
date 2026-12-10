# Panel de dotación — Supertiendas Cañaveral S.A.S.

Panel de Gestión Humana para manejar **toda la dotación en un solo lugar**: solicitudes de compra,
SST/SGA y cambio de talla y deterioro, las novedades que reportan las sedes al recibir los paquetes,
el pedido al proveedor y el historial de cada colaborador.

Sigue el **mismo molde** que el panel de hojas de vida (`panel-gh.html`) y el de incapacidades:
estilo iPhone, sin servidor, trabajando sobre una carpeta de OneDrive sincronizada.

> **Estado: prototipo (parte 1).** Se prueba con **"Abrir carpeta de ejemplo"** (datos inventados).

## Contenido

| Archivo | Qué es |
|---|---|
| [`panel-dotacion.html`](panel-dotacion.html) | **El panel** (un solo archivo, GENERADO). Se abre en Chrome o Edge de computador. |
| [`src/panel.jsx`](src/panel.jsx) | Código fuente del panel (React con JSX), documentado por secciones. **Se edita aquí.** |
| [`src/catalogo.jsx`](src/catalogo.jsx) | Módulo **Catálogo** (prendas, tallas, reglas por cargo, actualización desde el ERP). Se inserta en el panel al construir. |
| `src/datos/` | Catálogo real para la carpeta de ejemplo (prendas, tallas y reglas; sin datos de personas). |
| [`src/config.js`](src/config.js) | **CONFIGURACIÓN**: carpetas, estados, motivos de rechazo, topes y plantillas de correo. |
| `src/estilo_base.css` | Estilo iPhone del panel de Gestión Humana (copiado sin cambios). |
| `src/estilo_extra.css` | Lo propio de dotación: etiquetas de proceso, tablas, formato de entrega. |
| `src/logo.html` | Logo de Cañaveral en base64. |
| [`herramientas/construir.js`](herramientas/construir.js) | Une todo en `panel-dotacion.html` (`npm run construir`). |
| [`COMO_FUNCIONA.md`](COMO_FUNCIONA.md) | Carpetas, formato de los `.json` y contrato con Power Automate. |
| [`PENDIENTES.md`](PENDIENTES.md) | Lo que falta, en orden. |

## Cómo cambiarlo

1. Edita `src/panel.jsx` o `src/config.js`.
2. `npm install` (solo la primera vez) y `npm run construir`.
3. Abre `panel-dotacion.html` en Chrome → **Abrir carpeta de ejemplo** y pruébalo con Normal, Peor caso, Vacío y Uno.
4. Sube a GitHub. Si publicas un cambio, sube `VERSION_PANEL` en `src/panel.jsx`.

## Privacidad

Sin servidor ni base de datos. El panel lee y escribe solo en la carpeta **Dotacion** que se elige
en el computador (OneDrive la sincroniza). El navegador recuerda solo cuál carpeta abrir y el nombre
de quien usa el panel.
