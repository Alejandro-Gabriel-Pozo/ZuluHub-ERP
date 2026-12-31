import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos del selector de cobros de «Comprobantes de venta cargados» (CVC-3): los filtros de lectura, la marca de cada cobro y el motivo de desvincular.
 */
const SELECTOR_DE_COBROS = "apps/web/ui/plantillas/ventas-cargadas/SelectorDeCobros.cliente.tsx";
const COBROS_DEL_DETALLE = "apps/web/ui/plantillas/ventas-cargadas/CobrosDelDetalle.cliente.tsx";
const FUENTE_DEL_SELECTOR =
  "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-4a-UI-elegir-y-vincular-cobros.md` §1 (maqueta v14, DEC-CVC-012); quién: los tres roles (ventas_cargadas.vincular_cobros), cada uno en su sucursal";
const VINCULAR = ["ventas_cargadas.vincular_cobros"] as const;
const REQUIERE = { modulo: "venta_sin_emision", estadoDeEmpresa: ["ACTIVE"] } as const;
const filtroDelSelector = (para: string) => ({
  ficha: "src/primitivas/tiempo/fecha-civil.ts",
  propositos: [{ para, fuente: FUENTE_DEL_SELECTOR }] as const,
  consumidores: [SELECTOR_DE_COBROS] as const,
  ponerPor: VINCULAR,
  requiere: REQUIERE,
});

export const DATOS_DE_COBROS_DE_VENTA_CARGADA = {
  "tipo-de-cobro-del-selector": filtroDelSelector(
    "Ver solo los cobros de tickets o solo los ingresos de dinero al elegir qué vincular (filtro de lectura).",
  ),
  "desde-del-selector-de-cobros": filtroDelSelector(
    "Primer día de caja de los cobros que se ofrecen (filtro de lectura).",
  ),
  "hasta-del-selector-de-cobros": filtroDelSelector(
    "Último día de caja de los cobros que se ofrecen (filtro de lectura).",
  ),
  "busqueda-del-selector-de-cobros": filtroDelSelector(
    "Número de ticket o importe del cobro que se busca (filtro de lectura).",
  ),
  "cobro-para-vincular": filtroDelSelector(
    "Marcar el cobro de caja que corresponde a la factura: dice de qué plata es la factura, no crea ni mueve ningún cobro.",
  ),
  "motivo-de-la-desvinculacion-de-un-cobro": {
    ficha: "src/primitivas/texto/texto-de-una-linea.ts",
    propositos: [
      {
        para: "Por qué se desvincula un cobro de una factura (de 1 a 500 caracteres, una línea, con al menos una letra): queda en el vínculo y en la auditoría junto con quién y cuándo.",
        fuente:
          "Pedernal-docs, `11-especificaciones/briefs/ventas/FICHA-CVC-4a-UI-elegir-y-vincular-cobros.md` §3; DEC-CVC-019; quién: gerente y administrador (ventas_cargadas.corregir)",
      },
    ],
    consumidores: [COBROS_DEL_DETALLE],
    ponerPor: ["ventas_cargadas.corregir"],
    requiere: REQUIERE,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
