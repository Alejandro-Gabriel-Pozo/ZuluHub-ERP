import {
  bloquearCuentaYEstadia,
  cobroDescuentaLaFactura,
  facturacionDeEstadiaEnTx,
  senasDeLaEstadiaEnTx,
  todosLosCobrosDeLaEstadiaEnTx,
} from "../modulos/reservas/publico";
import { imputarEnTx, type ErrorDelLibro } from "../modulos/saldos_de_partes/publico";
import type { ContextoOperativo } from "../contexto/contexto";
import { restar } from "../primitivas/dinero/importe";
import { uuidV5DeLista } from "../primitivas/identificadores/uuid-determinista";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { TxDeApp } from "./conexiones";

/**
 * Lo cobrado de una estadía que su factura a cuenta corriente descuenta (0276; dueño, 29/12/2026: «total menos cobrado» y «la seña se descuenta solo al mismo receptor»; DEC-CCL-025: se aplica una sola vez).
 * La factura carga su TOTAL y, en la MISMA transacción, cada cobro que corresponde se imputa a ese cargo: queda debiendo total − cobrado, con rastro. Se aplica solo lo cobrado ANTES de emitir, de quien recibe la
 * factura, sin anular, sin devoluciones y sin factura de seña (esa ya se descontó en sus renglones). Si la factura declaró un importe a cuenta, no se aplica nada: ya cuenta lo cobrado.
 */
const ESPACIO = "3d1c7a52-9f0b-4b8e-8a57-1a2d6c0e9b31";

export type FacturaDeEstadiaACuenta = Readonly<{
  comprobanteId: string;
  facturacionId: string;
  clienteId: string;
  creadoEn: Date;
}>;

/** ¿La estadía tiene algún cobro que sigue valiendo (de quien sea)? Con cobros no se declara un importe a cuenta: se descuentan solos. */
export async function hayCobrosDeLaEstadiaEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  estadia: Readonly<{ estadiaId: string; sucursalId: string }>,
): Promise<boolean> {
  const cobros = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, estadia);
  return (cobros ?? []).some((c) => !c.anulado && c.devuelto.monto !== c.total.monto);
}

/** Toma la cuenta y la estadía ANTES de cargar (el mismo orden que quien cobra, factura o devuelve una seña). `null`: esa facturación no existe. */
export async function tomarLaEstadiaDeLaFactura(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  facturacionId: string,
): Promise<Readonly<{ estadiaId: string; sucursalId: string }> | null> {
  const facturacion = await facturacionDeEstadiaEnTx(tx, contexto, facturacionId);
  if (facturacion === null) return null;
  const tomadas = await bloquearCuentaYEstadia(tx, contexto, facturacion.estadiaId);
  if (!tomadas.ok) return null;
  return { estadiaId: facturacion.estadiaId, sucursalId: tomadas.valor.estadia.sucursalId };
}

export async function aplicarLoCobradoEnTx(
  tx: TxDeApp,
  contexto: ContextoOperativo,
  factura: FacturaDeEstadiaACuenta,
  estadia: Readonly<{ estadiaId: string; sucursalId: string }>,
  cargoAsientoId: string,
): Promise<Resultado<null, ErrorDelLibro>> {
  const cobros = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, estadia);
  const facturadas = new Set(
    (await senasDeLaEstadiaEnTx(tx, contexto, estadia.estadiaId))
      .filter((s) => s.factura !== null)
      .map((s) => s.cobroId),
  );
  const corresponden = (cobros ?? [])
    .filter((c) =>
      cobroDescuentaLaFactura(
        {
          cobroId: c.cobroId,
          clienteId: c.clienteId,
          total: c.total.monto,
          devuelto: c.devuelto.monto,
          anulado: c.anulado,
          creadoEn: c.creadoEn,
        },
        factura,
        facturadas,
      ),
    )
    .sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime());
  for (const cobro of corresponden) {
    const cargo = await tx.saldos.estadoDeAsiento(contexto.empresaId, cargoAsientoId, "bloquear");
    const sena = await tx.saldos.estadoDeAsiento(contexto.empresaId, cobro.asientoId, "bloquear");
    if (cargo === null || sena === null || sena.anulado) continue;
    const falta = restar(cargo.tope, cargo.imputado);
    const libre = restar(sena.tope, sena.imputado);
    const importe = falta.unidades < libre.unidades ? falta : libre;
    if (importe.unidades <= 0n) continue;
    const imputada = await imputarEnTx(tx, contexto, {
      saldanteId: cobro.asientoId,
      repartos: [{ saldadoId: cargoAsientoId, importe }],
      clave: uuidV5DeLista(ESPACIO, [factura.comprobanteId, cobro.cobroId]),
    });
    if (!imputada.ok) return err(imputada.error);
  }
  return ok(null);
}
