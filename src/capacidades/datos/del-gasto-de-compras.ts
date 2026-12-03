import type { Proposito } from "./tipos-de-datos";

/**
 * Lo que comparten los datos de «Nuevo gasto» (Compras GS-2) con los de la factura que ya existen (tipo, punto de venta, número, fecha, vencimiento, percepciones, total según la factura, CUIT, alícuota y proveedor): los
 * archivos del bloque y de la pantalla del gasto, la acción que lo pone y el propósito. No es un fragmento del registro (lo importan varios): el ensamblador solo importa fragmentos (`registro-de-compras-*.ts`).
 */

/** El bloque del gasto (comprobante, renglones por rubro y reparto) y la pantalla que lo contiene. */
export const NUEVO_GASTO = "apps/web/ui/plantillas/compras/gastos/BloqueDeGasto.cliente.tsx";
export const PANTALLA_DE_NUEVO_GASTO =
  "apps/web/ui/plantillas/compras/gastos/PantallaDeNuevoGasto.cliente.tsx";
export const REGISTRAR_UN_GASTO = ["gastos.registrar"] as const;
export const DEL_GASTO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, `11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md` §2.2 y §6 y brief `PR-GS-2-registrar-un-gasto.md` (decisiones del dueño del 03/12/2026, relayadas por el orquestador); quién: gerente y administrador (gastos.registrar, DEC-COM-032)",
});
