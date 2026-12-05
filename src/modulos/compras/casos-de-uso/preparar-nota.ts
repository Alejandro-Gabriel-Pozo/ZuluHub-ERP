import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { calcularComprobante, type ComprobanteCalculado } from "../dominio/comprobante";
import type { NotaPedida } from "../dominio/nota-de-credito";
import { resolverLaCondicionDelCredito, type CondicionDelCredito } from "./condicion-del-credito";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { resolverElTopeDeLaDiferencia, type TopeDeLaDiferencia } from "./tope-de-la-diferencia";

type R<S> = Resultado<S, ErrorDeCompras>;

/**
 * Las cuentas de una nota ANTES de escribir nada (nota de crédito y de débito): la condición de IVA a la fecha de la nota y su control (COM-03b), el cálculo exacto de sus importes por alícuota y el tope de la diferencia con el total
 * del papel (COM-02). Los dos controles pueden rechazar sin dejar rastro. Un importe por alícuota es una línea de cantidad uno: el IVA lo calcula la misma cuenta exacta de la factura.
 */
export async function prepararLaNota(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: Pick<DependenciasDeCompras, "ivaDeLaEmpresa">,
  nota: NotaPedida,
): Promise<
  R<
    Readonly<{
      calculado: ComprobanteCalculado;
      credito: CondicionDelCredito;
      tope: TopeDeLaDiferencia;
    }>
  >
> {
  const credito = await resolverLaCondicionDelCredito(tx, contexto, dependencias, {
    tipo: nota.tipo,
    fecha: nota.fecha,
    periodo: nota.periodo ?? null,
    motivo: nota.motivoDeCondicionDistinta ?? null,
  });
  if (!credito.ok) return credito;
  const calculado = calcularComprobante({
    tipo: nota.tipo,
    lineas: nota.importes.map((i) => ({
      cantidadFacturada: "1",
      precioNeto: i.neto,
      alicuota: i.alicuota,
    })),
    totalSegunFactura: nota.totalSegunNota,
    condicionDeLaEmpresa: credito.valor.condicion,
  });
  if (!calculado.ok) return calculado;
  const tope = resolverElTopeDeLaDiferencia(calculado.valor, nota.motivoDeLaDiferencia ?? null);
  if (!tope.ok) return tope;
  return ok({ calculado: calculado.valor, credito: credito.valor, tope: tope.valor });
}
