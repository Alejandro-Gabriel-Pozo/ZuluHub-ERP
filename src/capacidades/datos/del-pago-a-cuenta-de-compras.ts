import type { Proposito } from "./tipos-de-datos";

/**
 * Lo que comparten los datos de la cuenta del proveedor (Compras CP-2c-1: «Pagar a cuenta», «Registrar anticipo» y anular un pago o una retención) con los del pago de una factura que ya existen (fecha, medio, importe del medio,
 * caja, motivo del egreso y motivo de anulación): los archivos del panel y de la hoja, las acciones que los ponen y el propósito. No es un fragmento del registro (lo importan varios): el ensamblador solo importa
 * fragmentos (`registro-de-compras-*.ts`).
 */

export const PANEL_DE_CUENTA = "apps/web/ui/plantillas/compras/cuenta/PanelDeCuenta.cliente.tsx";
export const FACTURAS_A_ELEGIR =
  "apps/web/ui/plantillas/compras/cuenta/FacturasAElegir.cliente.tsx";
export const FILA_DE_RETENCION =
  "apps/web/ui/plantillas/compras/cuenta/FilaDeRetencionDelPanel.cliente.tsx";
export const HOJA_DE_APLICAR_ANTICIPO =
  "apps/web/ui/plantillas/compras/cuenta/HojaDeAplicarAnticipo.cliente.tsx";
export const HOJA_DE_COMPLETAR_DATOS =
  "apps/web/ui/plantillas/compras/cuenta/HojaDeCompletarDatos.cliente.tsx";
export const FILTROS_DE_RETENCIONES =
  "apps/web/ui/plantillas/compras/cuenta/FormularioDeFiltrosDeRetenciones.cliente.tsx";
export const HOJA_DE_ANULAR_EN_LA_CUENTA =
  "apps/web/ui/plantillas/compras/cuenta/HojaDeAnularEnLaCuenta.cliente.tsx";
/** Pagar a cuenta, registrar un anticipo y declarar retenciones piden el mismo permiso que pagar una factura. */
export const PAGAR_A_CUENTA = ["comprobantes_de_proveedor.pagar"] as const;
export const ANULAR_EN_LA_CUENTA = ["comprobantes_de_proveedor.anular_pago"] as const;
export const DE_LA_CUENTA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, ficha de pantalla `FICHA-CP-2c.md` (Diseño) y maqueta `pago-a-cuenta-y-retenciones.html` (aprobadas por el dueño, relayadas por el orquestador, 04/12/2026, DEC-COM-057); quién: gerente y administrador (comprobantes_de_proveedor.pagar y anular_pago)",
});
