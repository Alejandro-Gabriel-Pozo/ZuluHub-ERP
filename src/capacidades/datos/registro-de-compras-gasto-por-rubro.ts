import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos del informe «Gasto por rubro y sucursal» (GS-4) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): las dos fechas del período. Son datos propios y no los de la lista de
 * compras ni los del libro de IVA: acá el servidor las lleva a MESES COMPLETOS y las pide quien mira los gastos y ve costos (gerente y administrador), no los tres roles.
 */

const FORMULARIO_DEL_GASTO_POR_RUBRO =
  "apps/web/ui/plantillas/compras/gasto-por-rubro/FormularioDelGastoPorRubro.cliente.tsx";
const REQUIERE_COMPRAS = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
const VER_EL_GASTO_POR_RUBRO = ["gastos.ver", "costos.ver"] as const;

const DEL_GASTO_POR_RUBRO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/compras/PR-GS-4-gasto-por-rubro-sucursal-y-mes.md §3 (el informe de un período, hasta 12 meses; «Desde» y «Hasta» son las claves genéricas de listados); dueño, 04/12/2026 («sí a todos»), relayado por el orquestador; quién: gastos.ver y costos.ver (gerente y administrador)",
});

export const DATOS_DE_COMPRAS_GASTO_POR_RUBRO = {
  "fecha-desde-del-gasto-por-rubro": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DEL_GASTO_POR_RUBRO(
        "Primer mes del informe de gasto por rubro y sucursal: cubre los meses completos desde el de esta fecha (inclusive).",
      ),
    ],
    consumidores: [FORMULARIO_DEL_GASTO_POR_RUBRO],
    ponerPor: VER_EL_GASTO_POR_RUBRO,
    requiere: REQUIERE_COMPRAS,
  },
  "fecha-hasta-del-gasto-por-rubro": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DEL_GASTO_POR_RUBRO(
        "Último mes del informe de gasto por rubro y sucursal: cubre los meses completos hasta el de esta fecha (inclusive), hasta 12 meses en total.",
      ),
    ],
    consumidores: [FORMULARIO_DEL_GASTO_POR_RUBRO],
    ponerPor: VER_EL_GASTO_POR_RUBRO,
    requiere: REQUIERE_COMPRAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
