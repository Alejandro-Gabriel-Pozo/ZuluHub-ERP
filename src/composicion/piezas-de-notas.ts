import type { ConfiguracionDeTransacciones } from "../adaptadores/postgres/transacciones";
import {
  crearRepositorioDeDevolucionesSinNota,
  type CajaDb,
  type FacturacionDeLaCobranza,
  type RepositorioDeDevolucionesSinNota,
} from "../modulos/caja/publico";
import {
  crearLecturasDeFacturasParaCargar,
  crearLecturasDeNotasDeCredito,
  type FiscalDb,
  type LecturasDeFacturasParaCargar,
  type LecturasDeNotasDeCredito,
} from "../modulos/fiscal/publico";
import { crearRepositoriosDeVentaSinEmision } from "../modulos/venta_sin_emision/publico";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { armarFacturacionDeLaCobranza } from "./facturacion-de-la-cobranza";

/**
 * Lo que la `TxDeApp` suma para las notas de crédito de venta (C1 y C2, dueño, 17/12/2026): las devoluciones hechas sin la nota (solo inserción), si el ticket de una cobranza está facturado y cuánto tiene acreditado en
 * firme (ventas + fiscal + cuenta corriente) y las notas de crédito para aplicarlas a la cuenta del cliente (solo `select`). Vive en su archivo, como `tx-de-caja.ts`, para que `conexiones.ts` no pase el tope de líneas.
 */
export type PiezasDeNotasEnTx = Readonly<{
  devolucionesSinNota: RepositorioDeDevolucionesSinNota;
  facturacionDeLaCobranza: (
    empresa: EmpresaId,
    cobranzaId: string,
  ) => Promise<FacturacionDeLaCobranza | null>;
  lecturasDeNotasDeCredito: LecturasDeNotasDeCredito;
  /** A (0209): las facturas emitidas a mano para cargarlas a la cuenta del cliente (solo `select`). */
  lecturasDeFacturasParaCargar: LecturasDeFacturasParaCargar;
  /** Si la venta de un ticket ya figura en una factura cargada a mano (un cobro suyo vinculado). */
  cobrosEnFacturaCargada: Pick<
    ReturnType<typeof crearRepositoriosDeVentaSinEmision>["vinculosDeCobros"],
    "tieneCobroVinculado"
  >;
}>;

export function armarPiezasDeNotasEnTx(
  db: Parameters<ConfiguracionDeTransacciones<unknown>["armar"]>[0],
): PiezasDeNotasEnTx {
  return {
    devolucionesSinNota: crearRepositorioDeDevolucionesSinNota(db.withTables<CajaDb>()),
    facturacionDeLaCobranza: armarFacturacionDeLaCobranza(db),
    lecturasDeNotasDeCredito: crearLecturasDeNotasDeCredito(db.withTables<FiscalDb>()),
    lecturasDeFacturasParaCargar: crearLecturasDeFacturasParaCargar(db.withTables<FiscalDb>()),
    cobrosEnFacturaCargada: crearRepositoriosDeVentaSinEmision(db).vinculosDeCobros,
  };
}
