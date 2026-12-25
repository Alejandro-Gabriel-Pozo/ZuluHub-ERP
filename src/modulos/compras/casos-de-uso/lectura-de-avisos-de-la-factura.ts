import { exigirSucursal } from "../../../capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import {
  avisosDeLaFactura,
  type AvisosDeLaFactura,
  type LineaParaAvisar,
} from "../dominio/avisos-de-la-factura";
import { NIVELES_DE_RECEPCION_INMEDIATA } from "../persistencia/repositorio-de-recepciones";
import type { TxDeConsultasDeCompras } from "./contrato";

export type { AvisosDeLaFactura, LineaParaAvisar };

export type EntradaDeAvisosDeLaFactura = Readonly<{
  recepcionId: string;
  lineas: readonly LineaParaAvisar[];
}>;

/**
 * Los avisos de la factura que se carga sobre una compra ya recibida (DEC-COM-212): solo dos sí/no, ningún importe ni cantidad. SOLO LECTURA. `null` si la compra no existe, es de otra empresa, no es una compra recibida del atajo,
 * está anulada o la sucursal queda fuera del alcance (indistinguibles). Chequeo: `test/integracion/compras-factura-sobre-compra.test.ts`.
 */
export async function avisosAlCargarLaFacturaDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeAvisosDeLaFactura,
): Promise<AvisosDeLaFactura | null> {
  const recepcion = await tx.recepciones.obtener(contexto.empresaId, entrada.recepcionId);
  if (
    recepcion === null ||
    recepcion.estado === "ANULADA" ||
    !recepcion.esAtajo ||
    !(NIVELES_DE_RECEPCION_INMEDIATA as readonly string[]).includes(recepcion.nivel)
  ) {
    return null;
  }
  const alcance = exigirSucursal(
    await tx.autorizacion.sucursalesDelActor(contexto),
    sucursalId(recepcion.sucursalId),
  );
  if (!alcance.ok) return null;
  // El renglón es la posición en la compra, la misma numeración que usa el alta de la factura.
  const lineas = await tx.recepciones.lineasDe(contexto.empresaId, recepcion.id);
  return avisosDeLaFactura(entrada.lineas, new Map(lineas.map((l, i) => [i + 1, l])));
}
