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
