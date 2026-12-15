import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de la ficha de una familia de productos (los interruptores «Agrupar en la carta» y «Agrupar en el POS»), en su propio archivo para que `registro-de-productos.ts` no pase el tope de líneas
 * por archivo: solo cambia la ubicación respecto de los demás datos del catálogo. `registro.ts` los junta con el resto.
 */

const REQUIERE_CATALOGO = { modulo: "catalogo", estadoDeEmpresa: ["ACTIVE"] } as const;
const INTERRUPTORES_DE_FAMILIA =
  "apps/web/ui/plantillas/catalogo/FormularioDeInterruptoresDeFamilia.cliente.tsx";
const FORMULARIO_DE_NOMBRE_DE_FAMILIA =
  "apps/web/ui/plantillas/catalogo/FormularioDeNombreDeFamilia.cliente.tsx";
const FORMULARIO_DE_NOMBRE_EN_LA_FAMILIA =
  "apps/web/ui/plantillas/catalogo/FormularioDeNombreEnLaFamilia.cliente.tsx";
const FAMILIA_PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/10-ux-ui familias.html (carpeta de prototipos; maqueta aprobada el 12/11/2026: «Sí, aprobado, integrá todo»; interruptores «Agrupar en la carta» y «Agrupar en el POS») y 11-especificaciones/decisiones-del-dueno-2026-11.md (filas del 12/11 y del 16/11/2026, familias de productos)",
});

export const DATOS_DE_FAMILIAS = {
  "nombre-de-familia": {
    // La regla del nombre es la MISMA que la del nombre de un producto (`nombreDeFamiliaDesdeTexto` la reusa): largo y conjunto permitido viven ahí, una sola vez; la pantalla no escribe ningún número.
    ficha: "src/primitivas/texto/nombre-de-producto.ts",
    propositos: [
      FAMILIA_PROPOSITO(
        "Nombre de una familia de productos, al crearla («Nueva familia») y al renombrarla: la regla del nombre de un producto, único por empresa sin distinguir mayúsculas.",
      ),
    ],
    consumidores: [FORMULARIO_DE_NOMBRE_DE_FAMILIA],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  "nombre-en-la-familia": {
    // FAM-1: el largo (55) y el conjunto permitido viven en la primitiva, una sola vez; la base repite el 55 en su CHECK y una prueba compara las dos cifras. La pantalla no escribe ningún número.
    ficha: "src/primitivas/texto/nombre-en-la-familia.ts",
    propositos: [
      {
        para: "Cómo se llama un producto DENTRO de su familia en la carta y en el POS («Zero» en vez de «Coca-Cola Zero 500 cc»): opcional, único dentro de la familia sin distinguir mayúsculas y solo para mostrar; ticket, comanda, factura, stock y la página del producto llevan el nombre completo.",
        fuente:
          "Pedernal-docs FICHA-FAM-familias-en-la-carta-publica-y-en-el-pos.md (dueño, 10/12/2026: «si»; DEC-CAT-028) y 11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173, textos; DEC-CAT-030)",
      },
    ],
    consumidores: [FORMULARIO_DE_NOMBRE_EN_LA_FAMILIA],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  "agrupar-familia-en-carta": {
    ficha: "src/modulos/catalogo/casos-de-uso/familias.ts",
    propositos: [
      FAMILIA_PROPOSITO(
        "Si los productos de la familia salen agrupados en la carta (una tabla o una línea) o sueltos: un sí o un no que se guarda con la familia (nace en no).",
      ),
    ],
    consumidores: [INTERRUPTORES_DE_FAMILIA],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  "forma-de-familia-en-la-carta": {
    // La lista de formas (`DESCRIPCION`, `TABLA`, `EN_FILA`) vive una sola vez en `formas-de-familia.ts`; la base repite la lista en su CHECK y una prueba compara las dos.
    ficha: "src/capacidades/experiencia/vidriera/formas-de-familia.ts",
    propositos: [
      FAMILIA_PROPOSITO(
        "Cómo se muestra la familia en la carta pública: Descripción (el precio una vez y los productos debajo), Tabla (tipos por medidas) o En fila (cada producto con su precio). Opcional: sin elegir rige la regla automática (DEC-CAT-034 y 035).",
      ),
    ],
    consumidores: [INTERRUPTORES_DE_FAMILIA],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  "mayor-precio-primero-de-la-familia": {
    ficha: "src/capacidades/experiencia/vidriera/orden-de-miembros-por-precio.ts",
    propositos: [
      FAMILIA_PROPOSITO(
        "Si los productos de la familia salen de mayor a menor precio en la carta y en el POS (con medidas, vale la más cara) o en el orden en que se agregaron: un sí o un no que se guarda con la familia (nace en no; DEC-CAT-039).",
      ),
    ],
    consumidores: [INTERRUPTORES_DE_FAMILIA],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
  "agrupar-familia-en-pos": {
    ficha: "src/modulos/catalogo/casos-de-uso/familias.ts",
    propositos: [
      FAMILIA_PROPOSITO(
        "Si los productos de la familia salen agrupados en el POS o sueltos: un sí o un no que se guarda con la familia (nace en no).",
      ),
    ],
    consumidores: [INTERRUPTORES_DE_FAMILIA],
    ponerPor: ["productos.editar"],
    requiere: REQUIERE_CATALOGO,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
