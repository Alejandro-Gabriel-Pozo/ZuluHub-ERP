import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/** Los datos de la descarga del stock a Excel del registro de datos (ver `registro.ts`): las dos fechas del período de los movimientos. */
const FORMULARIO =
  "apps/web/ui/plantillas/stock/movimientos/FormularioDeExportarMovimientos.cliente.tsx";
const REQUIERE_STOCK = { modulo: "stock", estadoDeEmpresa: ["ACTIVE"] } as const;
const EXPORTAR_EL_STOCK = ["stock.exportar", "stock.ver"] as const;

const DE_LA_DESCARGA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/informes-de-caja-y-ventas-exportables.md §9 (rama diseno/informes-de-caja-y-ventas: períodos de hasta 12 meses, como Compras) y DEC-STK-045 (movimientos de stock); quién: stock.exportar (gerente y administrador, DEC-STK-044); «Desde» y «Hasta» son las claves genéricas de listados",
});

export const DATOS_DE_STOCK_EXPORTACION = {
  "fecha-desde-de-movimientos-de-stock": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_LA_DESCARGA("Primer día de negocio de los movimientos que se bajan a Excel (inclusive)."),
    ],
    consumidores: [FORMULARIO],
    ponerPor: EXPORTAR_EL_STOCK,
    requiere: REQUIERE_STOCK,
  },
  "fecha-hasta-de-movimientos-de-stock": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_LA_DESCARGA(
        "Último día de negocio de los movimientos que se bajan a Excel (inclusive), hasta 12 meses en total.",
      ),
    ],
    consumidores: [FORMULARIO],
    ponerPor: EXPORTAR_EL_STOCK,
    requiere: REQUIERE_STOCK,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
