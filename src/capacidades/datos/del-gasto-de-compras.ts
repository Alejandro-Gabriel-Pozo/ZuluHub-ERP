import type { Proposito } from "./tipos-de-datos";

/**
 * Lo que comparten los datos de «Nuevo gasto» (Compras GS-2) con los de la factura que ya existen (tipo, punto de venta, número, fecha, vencimiento, percepciones, total según la factura, CUIT, alícuota y proveedor): los
 * archivos del bloque y de la pantalla del gasto, la acción que lo pone y el propósito. No es un fragmento del registro (lo importan varios): el ensamblador solo importa fragmentos (`registro-de-compras-*.ts`).
 */

/** El bloque del gasto (comprobante, renglones por rubro y reparto) y la pantalla que lo contiene. */
export const NUEVO_GASTO = "apps/web/ui/plantillas/compras/gastos/BloqueDeGasto.cliente.tsx";
/** Cómo se reparte el gasto entre rubros: el selector y, por porcentaje, el neto y su alícuota. */
export const FORMA_DEL_REPARTO = "apps/web/ui/plantillas/compras/gastos/FormaDelReparto.tsx";
export const PANTALLA_DE_NUEVO_GASTO =
  "apps/web/ui/plantillas/compras/gastos/PantallaDeNuevoGasto.cliente.tsx";
export const REGISTRAR_UN_GASTO = ["gastos.registrar"] as const;
/** Anular un gasto (GS-3): la hoja con el motivo, dentro de la ficha. */
export const ANULAR_UN_GASTO = "apps/web/ui/plantillas/compras/gastos/AnularGasto.cliente.tsx";
export const ANULAR_EL_GASTO = ["gastos.anular"] as const;
/** Ajustar la imputación de un gasto (GS-3): la pantalla del ajuste y su permiso. */
export const PANTALLA_DE_AJUSTAR_IMPUTACION =
  "apps/web/ui/plantillas/compras/gastos/PantallaDeAjustarImputacion.cliente.tsx";
export const AJUSTAR_UNA_IMPUTACION = ["gastos.ajustar_imputacion"] as const;
export const DEL_GASTO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, `11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md` §2.2 y §6 y brief `PR-GS-2-registrar-un-gasto.md` (decisiones del dueño del 03/12/2026, relayadas por el orquestador); quién: gerente y administrador (gastos.registrar, DEC-COM-032)",
});

/** El propósito de los datos de anular un gasto y de ajustar su imputación (GS-3). */
export const DEL_AJUSTE_O_LA_ANULACION_DEL_GASTO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, brief `PR-GS-3-ajuste-de-imputacion-anulacion-y-alcance.md` §2.1, §2.2 y §2.4 y diseño de Gastos §5.4 (decisión del dueño del 04/12/2026, DEC-COM-035); quién: gerente y administrador (gastos.anular y gastos.ajustar_imputacion)",
});

/** «Esa salida ya tiene factura» (GS-MARCA): la hoja con el motivo de marcar y la de anular la marca, dentro de la ficha del gasto; y los permisos que las ponen. */
export const SALIDAS_DEL_GASTO =
  "apps/web/ui/plantillas/compras/gastos/SalidasDelGasto.cliente.tsx";
export const MARCAR_UNA_SALIDA = ["gastos.registrar"] as const;
export const ANULAR_UNA_MARCA = ["gastos.anular"] as const;
export const DE_LA_MARCA_DE_UNA_SALIDA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, `11-especificaciones/decisiones-del-dueno-2026-11.md` y el brief GS-MARCA («Esa salida ya tiene factura») §3 y §5 (decisión del dueño del 04/12/2026, DEC-COM-065 y DEC-COM-066); quién: gerente y administrador (gastos.registrar para marcar, gastos.anular para anular la marca)",
});
