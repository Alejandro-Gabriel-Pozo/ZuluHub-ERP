import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { facturacionDeComprobantes } from "../../fiscal/publico";
import { faltaAlSalir, type FacturaPasadaACuenta } from "../dominio/saldo-al-salir";
import { todosLosCobrosDeLaEstadiaEnTx } from "../consultas/cobros-en-tx";
import type { Cuenta } from "../persistencia/repositorio-de-cuenta";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import type { TxDeReservas } from "./contrato";
import { saldoDeLaEstadiaEnTx } from "./cuenta-en-tx";

/** Lo que falta cobrarle al huésped si se va ahora (`faltaAlSalir`), leído DENTRO de la transacción de quien llama. Sin guard; sí el filtro por empresa y sucursal. «0.00»: no falta nada. */
export async function faltaAlSalirEnTx(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  cuenta: Cuenta | null,
): Promise<string> {
  const saldo = await saldoDeLaEstadiaEnTx(tx, contexto, estadia, cuenta);
  if (saldo === "0.00" || saldo.startsWith("-")) return "0.00";
  const facturas: FacturaPasadaACuenta[] = [];
  for (const id of await tx.facturacionDeEstadia.comprobantesVigentes(
    contexto.empresaId,
    estadia.id,
  )) {
    const factura = await tx.lecturasDeFacturasParaCargar.deLaFactura(contexto.empresaId, id);
    if (factura === null || factura.aCuenta === null) continue;
    const { acreditadoFirme } = await facturacionDeComprobantes(
      tx.lecturas,
      contexto.empresaId,
      [id],
      ARS,
    );
    facturas.push({
      clienteId: factura.clienteId,
      creadoEn: factura.creadoEn,
      aCuenta: importeATexto(factura.aCuenta),
      aCuentaEsElTotal: factura.aCuentaEsElTotal,
      acreditado: importeATexto(acreditadoFirme),
    });
  }
  if (facturas.length === 0) return saldo;
  const cobros = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, {
    estadiaId: estadia.id,
    sucursalId: estadia.sucursalId,
  });
  const conFacturaDeSena = new Set(
    (await tx.senasFacturadas.deLaEstadia(contexto.empresaId, estadia.id))
      .filter((s) => s.factura !== null)
      .map((s) => s.cobroId),
  );
  return faltaAlSalir(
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
  );
}
