import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { corteDeLaCarga, facturaSumaDeuda } from "../../cuenta_corriente/publico";
import { facturacionDeComprobantes } from "../../fiscal/publico";
import { faltaCobrarDirecto, type FacturaPasadaACuenta } from "../dominio/falta-cobrar-directo";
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
  const facturas: FacturaPasadaACuenta[] = [];
  const corte = corteDeLaCarga(await tx.derechos.deLaEmpresa(contexto));
  for (const id of await tx.facturacionDeEstadia.comprobantesVigentes(
    contexto.empresaId,
    estadia.id,
  )) {
    const factura = await tx.lecturasDeFacturasParaCargar.deLaFactura(contexto.empresaId, id);
    if (factura === null || factura.aCuenta === null) continue;
    // Solo descuenta lo que suma deuda en una cuenta: si no, no lo debería nadie.
    const marca = await tx.facturasCargadas.deLaFactura(contexto.empresaId, id);
    const ficha =
      factura.clienteId === null
        ? null
        : await tx.cuentasDeClientes.obtenerPorParte(contexto.empresaId, factura.clienteId);
    const suma = facturaSumaDeuda({
      marca: marca?.resultado ?? null,
      clienteId: factura.clienteId,
      aCuenta: true,
      creadoEn: factura.creadoEn,
      corte,
      cuentaHabilitada: ficha?.estado === "HABILITADA",
    });
    if (!suma) continue;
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
  );
  return { saldo, directo };
}
