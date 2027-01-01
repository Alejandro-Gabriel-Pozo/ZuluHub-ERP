import type { ContextoOperativo } from "../../../contexto/contexto";
import { faltaCobrarDirecto } from "../dominio/falta-cobrar-directo";
import { todosLosCobrosDeLaEstadiaEnTx } from "../consultas/cobros-en-tx";
import type { Cuenta } from "../persistencia/repositorio-de-cuenta";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { TxDeReservas } from "./contrato";
import { saldoDeLaEstadiaEnTx } from "./cuenta-en-tx";

/**
 * FALTA COBRAR DIRECTO: lo que todavía se le puede cobrar al huésped (`faltaCobrarDirecto`: el saldo de la estadía menos lo que quedó como deuda en una cuenta corriente). Es la ÚNICA cuenta: la usan
 * el aviso de la salida y el tope del cobro, así lo que paga la empresa no se cobra dos veces. Leído DENTRO de la transacción de quien llama, con la cuenta y la estadía tomadas. Sin guard; sí el
 * filtro por empresa y sucursal. `saldo`: el de la estadía; `directo`: «0.00» si no queda nada.
 */
export async function faltaCobrarDirectoEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  cuenta: Cuenta | null,
): Promise<Readonly<{ saldo: string; directo: string }>> {
  const saldo = await saldoDeLaEstadiaEnTx(tx, contexto, estadia, cuenta);
  if (saldo === "0.00" || saldo.startsWith("-")) return { saldo, directo: "0.00" };
  const facturas = await tx.facturasEnCuenta.queSumanDeuda(
    contexto,
    await tx.facturacionDeEstadia.comprobantesVigentes(contexto.empresaId, estadia.id),
  );
  if (facturas.length === 0) return { saldo, directo: saldo };
  const cobros = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, {
    estadiaId: estadia.id,
    sucursalId: estadia.sucursalId,
  });
  const conFacturaDeSena = new Set(
    (await tx.senasFacturadas.deLaEstadia(contexto.empresaId, estadia.id))
      .filter((s) => s.factura !== null)
      .map((s) => s.cobroId),
  );
  const directo = faltaCobrarDirecto(
    saldo,
    facturas,
    (cobros ?? []).map((c) => ({
      cobroId: c.cobroId,
      clienteId: c.clienteId,
      total: c.total.monto,
      devuelto: c.devuelto.monto,
      anulado: c.anulado,
      creadoEn: c.creadoEn,
    })),
    conFacturaDeSena,
    await tx.facturasEnCuenta.cubiertoPorLosCobros(
      contexto,
      facturas.map((f) => f.comprobanteId),
      cobros ?? [],
    ),
  );
  return { saldo, directo };
}
