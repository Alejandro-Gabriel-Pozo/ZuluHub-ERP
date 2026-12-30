import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/** Los datos de lotes: el tilde de la ficha del producto y los formularios de escritura de «Lotes» (Corregir y Reasignar; STK-E1), en su propio archivo (uno por pantalla de stock). `registro.ts` los junta con el resto. */

const FICHA_DE_PRODUCTO = "apps/web/ui/plantillas/catalogo/FormularioDeFichaDeProducto.cliente.tsx";
const CORREGIR = "apps/web/ui/plantillas/stock/lotes/FormularioDeCorregirLote.cliente.tsx";
const ENTRADA = "apps/web/ui/plantillas/stock/movimientos/FormularioDeMovimiento.cliente.tsx";
const CARGA = "apps/web/ui/plantillas/stock/carga-inicial/FormularioDeCargaInicial.cliente.tsx";
const REASIGNAR = "apps/web/ui/plantillas/stock/lotes/FormularioDeReasignarLote.cliente.tsx";
const REQUIERE_STOCK = { modulo: "stock", estadoDeEmpresa: ["ACTIVE"] } as const;
const PROPOSITO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/dia-uno-stock-fichas-de-pantalla-2026-11-25.md (FP-STK-13 y FP-STK-16) y dia-uno-stock-inventario-de-textos-2026-11-25.md (L-05 a L-09, L-15)",
});

export const DATOS_DE_STOCK_LOTES = {
  "codigo-de-lote": {
    ficha: "src/primitivas/texto/codigo-de-lote.ts",
    propositos: [
      PROPOSITO(
        "Código del lote que entra con la mercadería: letras, dígitos, punto y guion (sin guion bajo: «SIN_ASIGNAR» es el reservado); el mismo código del mismo artículo es el mismo lote.",
      ),
    ],
    consumidores: ["apps/web/ui/componentes/Campo.test.tsx", ENTRADA, CARGA],
    ponerPor: ["stock.registrar_entrada"],
    requiere: REQUIERE_STOCK,
  },
  "vencimiento-de-lote": {
    ficha: "src/modulos/stock/casos-de-uso/corregir-lote.ts",
    propositos: [
      PROPOSITO(
        "Fecha de vencimiento de un lote (AAAA-MM-DD, entre 2000 y 2200): con control de vencimiento no se puede dejar sin fecha ni pasar de la de elaboración.",
      ),
    ],
    consumidores: [CORREGIR, ENTRADA, CARGA],
    ponerPor: ["lotes.corregir", "stock.registrar_entrada"],
    requiere: REQUIERE_STOCK,
  },
  "lote-de-destino-de-reasignacion": {
    ficha: "src/modulos/stock/casos-de-uso/reasignar-lote.ts",
    propositos: [
      PROPOSITO(
        "Lote que recibe la existencia que se reasigna: uno que ya existe del mismo artículo, distinto del de origen; nunca se crea un lote desde acá.",
      ),
    ],
    consumidores: [REASIGNAR],
    ponerPor: ["lotes.reasignar"],
    requiere: REQUIERE_STOCK,
  },
  "control-de-lote-de-producto": {
    // Es el control de lote activo del artículo de stock del producto (`control_de_lote`).
    ficha: "src/modulos/stock/casos-de-uso/lotes.ts",
    propositos: [
      {
        para: "Si el stock de este producto se lleva por lote, con vencimiento.",
        fuente:
          "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, fila del 17/11/2026 (STK-3: «el control de lote y vencimiento se marca con un tilde en la ficha del producto»); DEC-STK-005",
      },
    ],
    consumidores: [FICHA_DE_PRODUCTO],
    ponerPor: ["lotes.controlar", "lotes.dejar_de_controlar"],
    requiere: REQUIERE_STOCK,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
