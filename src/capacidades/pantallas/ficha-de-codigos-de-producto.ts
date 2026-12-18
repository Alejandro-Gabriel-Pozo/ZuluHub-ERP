import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PANTALLA «CÓDIGOS DE PRODUCTO» (DEC-PRO-115; DDD:174: toda pantalla nueva nace con ficha). Declara lo que la pantalla ofrece: ruta y archivos, el acceso, los botones con la acción de permiso
 * que cada uno envía, los estados y cada texto con SU uso y SU fuente. Misma forma que `ficha-de-mesas.ts` (el tipo se importa de ahí: una regla, un lugar) y la comprueba `ficha-de-codigos-de-producto.test.ts`
 * contra el catálogo de textos y el de permisos, para que no se desfase. No crea acciones ni permisos: declara el que ya existe (`productos.editar`, módulo `catalogo`).
 * La pantalla lista los productos activos sin código con un campo «Código interno» por fila y un solo «Guardar»; sin el permiso de editar la página no se ofrece y el enlace de Productos no se dibuja (nace
 * cerrado); el servidor vuelve a decidir al guardar. Una fila que no se guardó queda con su motivo: «Ya tenía código» (otro código cargado antes), «Ya existe un producto con ese código» (repetido, también
 * con otras mayúsculas) o el genérico (formato inválido o producto que ya no está). La fila guardada sale de la lista, sin texto propio. Sin productos sin código la pantalla dice «Sin resultados».
 * Previene: un botón o un texto que nadie aprobó, y una ruta que se mueve sin que la ficha lo note.
 */

const DEL_DUENO = {
  decidio:
    "el dueño, según E2 de las decisiones del 17/12/2026, respondida sí (DEC-PRO-115): código manual opcional más asignación masiva; los textos «Códigos de producto» y «Ya tenía código» los aceptó el orquestador por delegación (fila 173)",
  donde:
    "Decisiones del dueño del 17/12/2026 («Decisiones para confirmar: respondidas», E2) y arquitectura/decisiones/registro/DEC-PRO-115.json del repositorio de código",
} as const;
const YA_APROBADO = {
  decidio:
    "el dueño, 12/11/2026 (aprobó la maqueta `productos.html` y su tabla «Textos nuevos», con la regla «manda la maqueta») y 30/10/2026 (el genérico «Esta acción no está permitida»: interfaz sobria)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta productos.html (tabla «Textos nuevos»: «Código interno», «Guardar», «Sin resultados», «Ya existe un producto con ese código») y CLAUDE.md «Interfaz sobria»",
} as const;
const USO_DE_LA_PANTALLA = "CodigosDeProductos.cliente.tsx";
const USO_DEL_MODELO = "modelo-de-codigos-de-producto.ts";

export const FICHA_DE_CODIGOS_DE_PRODUCTO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/catalogo/productos/codigos/page.tsx",
    "apps/web/app/s/app/acciones-de-codigos-de-producto.ts",
    "apps/web/servidor/codigos-de-producto.ts",
    "apps/web/ui/plantillas/catalogo/CodigosDeProductos.cliente.tsx",
    "apps/web/ui/plantillas/catalogo/modelo-de-codigos-de-producto.ts",
  ],
  rutas: ["/catalogo/productos/codigos"],
  titulo: "catalogo.codigos.titulo",
  acceso: "productos.editar",
  botones: [
    {
      id: "codigos",
      texto: "catalogo.codigos.titulo",
      hace: { navega: "/catalogo/productos/codigos" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "productos.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "catalogo.codigos.titulo": {
      usos: [USO_DEL_MODELO + " (título de la pantalla y enlace de Productos)"],
      fuente: DEL_DUENO,
    },
    "catalogo.codigos.ya_tenia": {
      usos: [USO_DE_LA_PANTALLA + " (fila con otro código cargado antes)"],
      fuente: DEL_DUENO,
    },
    "catalogo.dato.codigo_interno": {
      usos: [USO_DEL_MODELO + " (campo de cada fila)"],
      fuente: YA_APROBADO,
    },
    "catalogo.accion.guardar": { usos: [USO_DE_LA_PANTALLA], fuente: YA_APROBADO },
    "catalogo.lista.sin_resultados": {
      usos: [USO_DE_LA_PANTALLA + " (ningún producto sin código)"],
      fuente: YA_APROBADO,
    },
    "catalogo.error.codigo_repetido": {
      usos: [USO_DEL_MODELO + " (fila con un código que ya usa otro producto)"],
      fuente: YA_APROBADO,
    },
    "catalogo.error.accion_no_permitida": {
      usos: [USO_DEL_MODELO + " (formato inválido o producto que ya no está)"],
      fuente: YA_APROBADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
