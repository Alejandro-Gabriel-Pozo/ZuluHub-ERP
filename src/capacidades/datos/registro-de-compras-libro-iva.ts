import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos del Libro IVA Compras (PR-LIVA-1) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): las dos fechas del período. Son datos propios y no los de la lista de compras:
 * acá el servidor las lleva a MESES COMPLETOS (el libro no recorta por día) y las pide quien exporta compras y ve costos (gerente y administrador), no los tres roles.
 */

const FORMULARIO_DEL_LIBRO_IVA =
  "apps/web/ui/plantillas/compras/libro-iva/FormularioDelLibroIva.cliente.tsx";
const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
const VER_EL_LIBRO_IVA = ["compras.exportar", "costos.ver"] as const;

const DEL_LIBRO_IVA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/compras/PR-LIVA-1-libro-iva-compras.md §3 (el libro de un período, hasta 12 meses; «Desde» y «Hasta» son las claves genéricas de listados) y §1; dueño, 04/12/2026 («sí, con dos agregados»), relayado por el orquestador; quién: compras.exportar y costos.ver (gerente y administrador)",
});

export const DATOS_DE_COMPRAS_LIBRO_IVA = {
  "fecha-desde-del-libro-iva": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DEL_LIBRO_IVA(
        "Primer mes del Libro IVA Compras: el libro cubre los meses completos desde el de esta fecha (inclusive).",
      ),
    ],
    consumidores: [FORMULARIO_DEL_LIBRO_IVA],
    ponerPor: VER_EL_LIBRO_IVA,
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-hasta-del-libro-iva": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DEL_LIBRO_IVA(
        "Último mes del Libro IVA Compras: el libro cubre los meses completos hasta el de esta fecha (inclusive), hasta 12 meses en total.",
      ),
    ],
    consumidores: [FORMULARIO_DEL_LIBRO_IVA],
    ponerPor: VER_EL_LIBRO_IVA,
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
