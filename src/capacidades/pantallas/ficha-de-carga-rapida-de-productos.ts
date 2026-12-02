import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «CARGA RÁPIDA» DE PRODUCTOS (DEC-PRO-013; DDD:174: toda pantalla nueva nace con ficha). Declara lo que la pantalla ofrece: ruta y archivos, el acceso, los botones con la acción de permiso
 * que cada uno envía, los estados y cada texto con SU uso y SU fuente. Misma forma que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba `ficha-de-carga-rapida-de-productos.test.ts`
 * contra el catálogo de textos y el de permisos, para que no se desfase. No crea acciones ni permisos: declara los que ya existen (módulo `catalogo`; para dejar controlando stock, además `articulos.controlar` del
 * módulo `stock`, que decide el servidor por fila).
 * «Agregar» y «Quitar» solo suman o sacan una fila de la pantalla (no envían nada), por eso no figuran entre los botones con acción y sí entre los textos. Sin el permiso de crear la página no se ofrece y el botón
 * «Carga rápida» de Productos no se dibuja (nace cerrado); el servidor vuelve a decidir fila por fila al guardar. Una fila con error queda con el mensaje del alta (el genérico si no tiene texto propio); la que
 * se guardó sin poder controlar el stock queda con «Se creó sin controlar el stock» (supuesto a aprobar, DEC-PRO-012).
 * Previene: un botón o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 */

const DEL_DUENO = {
  decidio:
    "el dueño («Sí a las tres, aprobado», vía el orquestador; DEC-PRO-013): la carga rápida con una fila por producto, «Nombre», «Unidad» y «¿Qué es?»; el texto «Carga rápida» lo aprobó el dueño en el mismo mensaje",
  donde:
    "Pedernal-docs 10-ux-ui/prototipos-gastronomia, maqueta hoja-de-ingredientes.html (carga rápida) y 11-especificaciones/decisiones-del-dueno-2026-11.md",
} as const;
const YA_APROBADO = {
  decidio:
    "el dueño, 12/11/2026 (aprobó la maqueta `productos.html` y su tabla «Textos nuevos», con la regla «manda la maqueta»), 15/11/2026 (fila 171) y 09/11/2026 (maqueta de compras)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta productos.html (tabla «Textos nuevos»: «¿Qué es?», «Nombre», «Unidad», «Quitar», «Guardar») y compras.html («Agregar»)",
} as const;
const SIN_CONTROL = {
  decidio:
    "la sesión de Producción, como SUPUESTO a aprobar: el dueño pidió un aviso cuando no se controla el stock y no dio la frase (DEC-PRO-012); el dueño ya aprobó el aviso, no su texto",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md («Sí a las tres, aprobado»); pendiente de confirmar el texto",
} as const;
const USO_DE_LA_PANTALLA = "CargaRapidaDeProductos.cliente.tsx";
const USO_DE_LOS_CAMPOS = "CamposDeAltaRapida.cliente.tsx";
const USO_DEL_MODELO = "modelo-de-carga-rapida.ts";

export const FICHA_DE_CARGA_RAPIDA_DE_PRODUCTOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/productos/carga-rapida/page.tsx",
    "apps/web/app/s/app/acciones-de-alta-rapida.ts",
    "apps/web/servidor/alta-rapida-de-producto.ts",
    "apps/web/ui/plantillas/catalogo/CargaRapidaDeProductos.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/CamposDeAltaRapida.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-carga-rapida.ts",
    "apps/web/ui/plantillas/catalogo/modelo-de-alta-rapida.ts",
  ],
  rutas: ["/catalogo/productos/carga-rapida"],
  titulo: "catalogo.lista.carga_rapida",
  acceso: "productos.crear",
  botones: [
    {
      id: "carga-rapida",
      texto: "catalogo.lista.carga_rapida",
      hace: { navega: "/catalogo/productos/carga-rapida" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.crear" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.lista.carga_rapida": {
      usos: [USO_DEL_MODELO + " (título de la pantalla y botón de Productos)"],
      fuente: DEL_DUENO,
    },
    "catalogo.lista.que_es": { usos: [USO_DE_LOS_CAMPOS], fuente: YA_APROBADO },
    "catalogo.dato.nombre": { usos: [USO_DE_LOS_CAMPOS], fuente: YA_APROBADO },
    "catalogo.dato.unidad": { usos: [USO_DE_LOS_CAMPOS], fuente: YA_APROBADO },
    "compras.ficha.agregar": { usos: [USO_DE_LA_PANTALLA], fuente: YA_APROBADO },
    "catalogo.accion.quitar": { usos: [USO_DE_LA_PANTALLA], fuente: YA_APROBADO },
    "catalogo.accion.guardar": { usos: [USO_DE_LA_PANTALLA], fuente: YA_APROBADO },
    "receta.edicion.sin_control_de_stock": {
      usos: [USO_DE_LA_PANTALLA + " (fila guardada sin controlar el stock)"],
      fuente: SIN_CONTROL,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
