import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de «Diferencias observadas» de stock (PR-STK-OBS) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): las dos fechas del período. Son datos
 * propios y no los del gasto por rubro: acá cuentan los períodos cuyo conteo de cierre cae entre las dos fechas, y los pide quien ve costos (gerente y administrador).
 */

const FORMULARIO_DE_DIFERENCIAS =
  "apps/web/ui/plantillas/stock/diferencias/FormularioDeDiferencias.cliente.tsx";
const REQUIERE_STOCK = { modulo: "stock", estadoDeEmpresa: ["ACTIVE"] } as const;
const VER_COSTOS = ["costos.ver"] as const;

const DE_DIFERENCIAS = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/briefs/stock/PR-STK-OBS-diferencia-observada-por-ingrediente-DISENO.md (el período por fechas del conteo de cierre); dueño, 08/12/2026, «solo para mirar» (DEC-STK-022), relayado por el orquestador; «Desde» y «Hasta» son las claves genéricas de listados (DEC-STK-023); quién: costos.ver (gerente y administrador)",
});

export const DATOS_DE_STOCK_DIFERENCIAS = {
  "fecha-desde-de-diferencias-observadas": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_DIFERENCIAS(
        "Primer día del período de las diferencias observadas: entran los períodos entre conteos cuyo conteo de cierre es de esta fecha en adelante (inclusive).",
      ),
    ],
    consumidores: [FORMULARIO_DE_DIFERENCIAS],
    ponerPor: VER_COSTOS,
    requiere: REQUIERE_STOCK,
  },
  "fecha-hasta-de-diferencias-observadas": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_DIFERENCIAS(
        "Último día del período de las diferencias observadas: entran los períodos entre conteos cuyo conteo de cierre es de esta fecha o anterior (inclusive).",
      ),
    ],
    consumidores: [FORMULARIO_DE_DIFERENCIAS],
    ponerPor: VER_COSTOS,
    requiere: REQUIERE_STOCK,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
