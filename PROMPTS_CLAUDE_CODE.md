# Prompts para Claude Code — Dotación Cañaveral

Antes de usarlos: descomprime `panel-dotacion.zip`, abre una terminal **dentro de la carpeta `dotacion`** y ejecuta `claude`.

---

## Prompt 1 — Darle contexto

```
Hola. Este proyecto es el sistema de dotación de Supertiendas Cañaveral S.A.S. (uniformes y EPP):
un panel para la gestora (panel-dotacion.html) y un link único de solicitud para colaboradores y
sedes (formulario/index.html). Reemplaza 5 Microsoft Forms + Excels; Power Automate queda solo para correos.

Antes de hacer cualquier cosa:
1. Lee CLAUDE.md, README.md, COMO_FUNCIONA.md y PENDIENTES.md completos.
2. Revisa la estructura de src/ y herramientas/construir.js para entender cómo se arma todo.
3. Ejecuta "npm install" y "npm run construir" y confirma que se generan panel-dotacion.html y
   formulario/index.html sin errores.

Luego respóndeme en español, corto:
- Qué entendiste del proyecto (en 5–8 líneas).
- Cómo está organizado el código (qué hace cada archivo de src/).
- Cuáles son los pendientes más próximos.
- Cualquier duda que tengas.

Reglas para trabajar conmigo (están en CLAUDE.md, respétalas siempre):
- Vamos por partes: un paso a la vez y me muestras el resultado.
- Cambios quirúrgicos: no refactorices ni "mejores" nada que no te pida. Si ves algo para mejorar,
  pregúntame primero.
- Archivos completos y código documentado con comentarios en español para que otra persona lo entienda.
- Se edita en src/ y se vuelve a construir; los .html son generados.
- Nunca subas ni escribas datos personales reales (cédulas, nombres, maestro) en el código.
- No propongas soluciones con Excel como puente.

No cambies nada todavía; solo lee, construye y cuéntame.
```

---

## Prompt 2 — Subirlo a un repositorio y publicar el formulario

```
Ahora vamos a subir el proyecto a GitHub y dejar el formulario publicado en GitHub Pages.
Ve paso por paso y pregúntame antes de cada acción que no se pueda deshacer.

1. Revisión de privacidad (antes de todo):
   - Busca en todo el proyecto cédulas, nombres o correos reales, archivos del maestro
     (NomProConContratosGrid), Excels o PDFs reales. Solo debe haber datos inventados del ejemplo.
   - Revisa .gitignore: que ignore node_modules/ y cualquier .xlsx, .xlsm, .csv o .pdf suelto
     que no sea del ejemplo. Muéstrame lo que encontraste y espera mi OK.

2. Repositorio:
   - Pregúntame en cuál cuenta lo creo (fumaratoo o felipeanali) y el nombre
     (propuesta: dotacion-canaveral).
   - Inicia git, haz el primer commit en español ("Primera versión: panel y formulario de dotación")
     y súbelo con gh. El repositorio debe ser público para usar GitHub Pages gratis; confirma conmigo
     antes de crearlo.

3. GitHub Pages para el formulario:
   - Crea un flujo de GitHub Actions (.github/workflows/formulario.yml) que publique SOLO la carpeta
     formulario/ (index.html y catalogo_formulario.js) en GitHub Pages cada vez que cambie.
     El panel NO se publica: se usa abriendo el archivo en el computador.
   - Actívalo y dame el link final del formulario. Ábrelo y confirma que carga.

4. Enlace de subida:
   - Cuando te pase el enlace "Solicitar archivos" de OneDrive (carpeta Dotacion/Recibidos),
     ponlo en src/config_formulario.js (enlaceSubida), construye, haz commit y sube.

5. Forma de trabajar desde ahora (anótalo en CLAUDE.md, sección "Flujo de trabajo"):
   - Cada cambio: editar en src/ → npm run construir → probar → commit corto en español → push.
   - Si cambia el panel, subir VERSION_PANEL en src/panel.jsx.
   - Si cambia el catálogo, el archivo catalogo_formulario.js se reemplaza con el que exporta el panel
     (Catálogo → "Para el formulario").
   - Marcar en PENDIENTES.md lo que se vaya terminando.

Al final, dame un resumen corto: link del repositorio, link del formulario y lo que quedó pendiente.
```
