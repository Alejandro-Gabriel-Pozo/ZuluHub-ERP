import type { ReglasDeEmpresa } from "../../capacidades/permisos/empresa";
import { ok } from "../../primitivas/resultado/resultado";
import type { GanchoDeSucursal, TxDeEmpresas } from "../empresas/publico";
import {
  asegurarDepositoDeVentaEnTx,
  type TxParaDepositoDeVenta,
} from "./casos-de-uso/deposito-de-venta";
import { estadoDelModuloDeStock } from "./casos-de-uso/lectura-de-venta";

/**
 * El gancho de stock para `crearSucursal`: el depósito «De venta» nace en la MISMA transacción que la sucursal, solo con el módulo `stock` activo
 * (apagado, no nace nada). Un fallo de la base se lanza y revierte la sucursal entera.
 */
export function crearGanchoDeSucursalDeStock(
  reglas: ReglasDeEmpresa,
): GanchoDeSucursal<TxDeEmpresas & TxParaDepositoDeVenta> {
  return {
    async alCrearSucursalEnTx(tx, contexto, sucursal) {
      if ((await estadoDelModuloDeStock(tx, contexto, reglas)) === "ACTIVO") {
        await asegurarDepositoDeVentaEnTx(tx, contexto, sucursal.sucursalId);
      }
      return ok(null);
    },
  };
}
